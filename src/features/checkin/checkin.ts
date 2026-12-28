import type { Pool } from 'pg';
import { withTransaction, type Db } from '../../db.ts';
import { eventNotFound, lockEvent, type Event } from '../events/events.ts';
import type { TicketStatus } from '../tickets/tickets.ts';

/** Textos fixados pelo PRD. */
export const checkInMessages = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  admitted: 'Entrada liberada',
} as const;

export type CheckInResult = keyof typeof checkInMessages;

/** Aplica a primeira situação verdadeira e, se a entrada for liberada, grava o check-in. */
async function resolveCheckIn(client: Db, event: Event, code: string): Promise<CheckInResult> {
  // O PostgreSQL não aceita o caractere nulo em texto, e nenhum código o contém.
  if (code.includes('\0')) return 'invalid';
  const { rows } = await client.query<{ id: string; status: TicketStatus; checkedInAt: Date | null }>(
    `SELECT id, status, checked_in_at AS "checkedInAt" FROM tickets
     WHERE code = $1 AND event_id = $2
     FOR UPDATE`,
    [code, event.id],
  );
  const ticket = rows[0];
  if (!ticket) return 'invalid';
  if (event.status === 'cancelled') return 'event_cancelled';
  if (ticket.status !== 'confirmed') return 'not_confirmed';
  if (ticket.checkedInAt) return 'already_used';
  await client.query('UPDATE tickets SET checked_in_at = clock_timestamp() WHERE id = $1', [ticket.id]);
  return 'admitted';
}

/**
 * Valida o código na entrada do evento, sem diferenciar maiúsculas nem espaços nas pontas.
 * Trava o evento e depois o ingresso, e decide com o estado lido sob as travas.
 * `event` é esse estado do evento.
 */
export async function checkIn(
  pool: Pool,
  eventId: string,
  code: string,
): Promise<{ event: Event; result: CheckInResult }> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, eventId);
    if (!event) throw eventNotFound();
    return { event, result: await resolveCheckIn(client, event, code.trim().toUpperCase()) };
  });
}
