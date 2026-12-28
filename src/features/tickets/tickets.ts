import { randomInt } from 'node:crypto';
import type { AppDeps } from '../../app.ts';
import { withTransaction, type Db } from '../../db.ts';
import { newId } from '../../ids.ts';
import { lockEvent } from '../events/events.ts';
import { countOccupied } from '../events/occupancy.ts';
import { isValidCardNumber, simulateGateway } from './gateway.ts';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type TicketChannel = 'web' | 'partner';
export type Ticket = {
  id: string;
  code: string;
  eventId: string;
  /** null nas vendas da API de parceiros. */
  userId: string | null;
  buyerEmail: string;
  channel: TicketChannel;
  /** Preço vigente no momento da compra. */
  priceCents: number;
  status: TicketStatus;
  checkedInAt: Date | null;
  createdAt: Date;
};

export const ticketStatusLabels: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

const columns = `id, code, event_id AS "eventId", user_id AS "userId", buyer_email AS "buyerEmail", channel,
  price_cents AS "priceCents", status, checked_in_at AS "checkedInAt", created_at AS "createdAt"`;

/** Sem I, L, O, 0 e 1, que se confundem na leitura. */
const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newTicketCode(): string {
  return Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
}

export async function findTicket(db: Db, id: string): Promise<Ticket | null> {
  const { rows } = await db.query<Ticket>(`SELECT ${columns} FROM tickets WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export type UserTicket = { code: string; status: TicketStatus; eventName: string; startsAt: Date };

/** Ingressos do participante, do mais recente ao mais antigo. */
export async function listUserTickets(db: Db, userId: string): Promise<UserTicket[]> {
  const { rows } = await db.query<UserTicket>(
    `SELECT t.code, t.status, e.name AS "eventName", e.starts_at AS "startsAt"
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC, t.id`,
    [userId],
  );
  return rows;
}

export type PurchaseInput = {
  eventId: string;
  /** `userId` null para comprador sem conta. */
  buyer: { userId: string | null; email: string };
  channel: TicketChannel;
  cardNumber: string;
};

export type PurchaseResult =
  | { result: 'ok'; ticket: Ticket }
  | { result: 'invalid_card' | 'event_not_available' | 'sold_out' };

/**
 * Vende um ingresso, que nasce pendente e já ocupa vaga. Não espera o gateway.
 * O número do cartão só define o resultado simulado: não é gravado nem registrado.
 */
export async function purchaseTicket(
  { pool, config }: Pick<AppDeps, 'pool' | 'config'>,
  { eventId, buyer, channel, cardNumber }: PurchaseInput,
): Promise<PurchaseResult> {
  if (!isValidCardNumber(cardNumber)) return { result: 'invalid_card' };
  const { outcome, delaySeconds } = simulateGateway(cardNumber);

  return withTransaction(pool, async (client): Promise<PurchaseResult> => {
    const event = await lockEvent(client, eventId);
    if (event?.status !== 'published') return { result: 'event_not_available' };
    if ((await countOccupied(client, eventId)) >= event.capacity) return { result: 'sold_out' };

    let ticket: Ticket | undefined;
    while (!ticket) {
      // Código repetido, quase impossível, só sorteia outro.
      const { rows } = await client.query<Ticket>(
        `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, price_cents)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (code) DO NOTHING
         RETURNING ${columns}`,
        [newId('tkt'), newTicketCode(), eventId, buyer.userId, buyer.email, channel, event.priceCents],
      );
      ticket = rows[0];
    }
    // clock_timestamp(): now() contaria também o tempo de espera pela trava.
    await client.query(
      `INSERT INTO payments (ticket_id, outcome, due_at)
       VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))`,
      [ticket.id, outcome, delaySeconds * config.gatewayDelayScale],
    );
    return { result: 'ok', ticket };
  });
}
