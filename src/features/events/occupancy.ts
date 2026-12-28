import type { Db } from '../../db.ts';

/** Texto fixado pelo PRD para evento sem vaga. */
export const soldOutMessage = 'Ingressos esgotados';

/** Status que ocupam vaga. */
const occupying = `('pending', 'confirmed')`;

/**
 * Vagas ocupadas do evento: ingressos pendentes e confirmados.
 * Para decidir com o resultado, chame sob a trava do evento (`lockEvent`), sempre como
 * comando separado: em READ COMMITTED, só um comando iniciado depois de obter a trava
 * enxerga o que a transação anterior gravou.
 */
export async function countOccupied(client: Db, eventId: string): Promise<number> {
  const { rows } = await client.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM tickets WHERE event_id = $1 AND status IN ${occupying}`,
    [eventId],
  );
  return rows[0]!.total;
}

/**
 * Vagas disponíveis de vários eventos, por id, em uma única consulta. Cancelado tem zero;
 * id inexistente fica fora do mapa. É para exibição: a venda decide em `purchaseTicket`.
 */
export async function availableSeatsByEvent(db: Db, eventIds: string[]): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map();
  const { rows } = await db.query<{ id: string; available: number }>(
    `SELECT e.id, CASE WHEN e.status = 'cancelled' THEN 0 ELSE e.capacity - count(t.id)::int END AS available
     FROM events e LEFT JOIN tickets t ON t.event_id = e.id AND t.status IN ${occupying}
     WHERE e.id = ANY($1)
     GROUP BY e.id`,
    [eventIds],
  );
  return new Map(rows.map((row) => [row.id, row.available]));
}

/** Vagas disponíveis de um evento. Cancelado ou inexistente tem zero. */
export async function availableSeats(db: Db, eventId: string): Promise<number> {
  return (await availableSeatsByEvent(db, [eventId])).get(eventId) ?? 0;
}
