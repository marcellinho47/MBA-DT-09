import type { Pool } from 'pg';
import { withTransaction } from '../../db.ts';
import { eventNotFound, lockEvent, type ChangeResult } from '../events/events.ts';

/**
 * Cancela um evento publicado e, na mesma transação, estorna os confirmados e cancela os
 * pendentes. Sem `failure`, `event` já volta cancelado. Não toca em `payments`: a resposta
 * tardia do gateway só alteraria ingresso `pending`.
 */
export async function cancelEvent(pool: Pool, eventId: string): Promise<ChangeResult> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, eventId);
    if (!event) throw eventNotFound();
    if (event.status !== 'published') {
      const error = event.status === 'cancelled'
        ? 'Este evento já está cancelado.'
        : 'Só um evento publicado pode ser cancelado.';
      return { event, failure: { status: 409, errors: [error] } };
    }
    await client.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);
    // Um só UPDATE para os dois casos: se o worker confirmar um ingresso enquanto este comando
    // espera a trava dele, o PostgreSQL reavalia WHERE e CASE com o status novo. Em dois
    // comandos, um por status, o ingresso recém-confirmado poderia escapar.
    await client.query(
      `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [eventId],
    );
    return { event: { ...event, status: 'cancelled' } };
  });
}
