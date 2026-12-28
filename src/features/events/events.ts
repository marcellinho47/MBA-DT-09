import type { FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { withTransaction, type Db } from '../../db.ts';
import { newId } from '../../ids.ts';
import { countOccupied } from './occupancy.ts';
import type { EventInput, ValidatedEvent } from './validation.ts';

export type EventStatus = 'draft' | 'published' | 'cancelled';
export type Event = {
  id: string;
  organizerId: string;
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: Date;
};

const columns = `id, organizer_id AS "organizerId", name, starts_at AS "startsAt", venue, capacity,
  price_cents AS "priceCents", status, created_at AS "createdAt"`;

/** Erro que a aplicação responde com a página 404 padrão, sem dizer o motivo. */
export function eventNotFound(): Error {
  return Object.assign(new Error('Evento não encontrado'), { statusCode: 404 });
}

/** Parâmetro `:id` da rota. */
export function eventIdParam(request: FastifyRequest): string {
  // O PostgreSQL não aceita o caractere nulo em texto.
  return (request.params as { id: string }).id.replaceAll('\0', '');
}

export async function findEvent(db: Db, id: string): Promise<Event | null> {
  const { rows } = await db.query<Event>(`SELECT ${columns} FROM events WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Trava a linha do evento até o fim da transação e devolve o estado atual.
 * É sempre a primeira trava de quem muda vagas, lotação ou estado.
 */
export async function lockEvent(client: Db, eventId: string): Promise<Event | null> {
  const { rows } = await client.query<Event>(`SELECT ${columns} FROM events WHERE id = $1 FOR UPDATE`, [eventId]);
  return rows[0] ?? null;
}

/**
 * Evento da rota (`:id`) se pertence ao organizador logado. Inexistente e de outro
 * organizador encerram no mesmo 404. Use em rotas com `requireRole('organizer')`.
 */
export async function loadOwnedEvent(db: Db, request: FastifyRequest): Promise<Event> {
  const event = await findEvent(db, eventIdParam(request));
  if (!event || event.organizerId !== request.user?.id) throw eventNotFound();
  return event;
}

/** Eventos à venda, do mais próximo ao mais distante. */
export async function listPublishedEvents(db: Db): Promise<Event[]> {
  const { rows } = await db.query<Event>(
    `SELECT ${columns} FROM events WHERE status = 'published' ORDER BY starts_at, id`,
  );
  return rows;
}

export async function listOrganizerEvents(db: Db, organizerId: string): Promise<Event[]> {
  const { rows } = await db.query<Event>(
    `SELECT ${columns} FROM events WHERE organizer_id = $1 ORDER BY starts_at, id`,
    [organizerId],
  );
  return rows;
}

/** Cria o evento como rascunho e devolve o id. */
export async function createEvent(db: Db, organizerId: string, input: EventInput): Promise<string> {
  const id = newId('evt');
  await db.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, organizerId, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
  );
  return id;
}

/** `event` é o estado lido sob a trava, antes da mudança. Sem `failure`, a mudança foi gravada. */
export type ChangeResult = { event: Event; failure?: { status: 409 | 422; errors: string[] } };

/** Trava o evento e aplica `change`, que devolve a falha ou nada. Cancelado sempre responde 409. */
async function changeEvent(
  pool: Pool,
  eventId: string,
  change: (client: Db, event: Event) => Promise<string[] | undefined>,
): Promise<ChangeResult> {
  return withTransaction(pool, async (client) => {
    const event = await lockEvent(client, eventId);
    if (!event) throw eventNotFound();
    if (event.status === 'cancelled') {
      return { event, failure: { status: 409, errors: ['Este evento está cancelado e não pode ser alterado.'] } };
    }
    const errors = await change(client, event);
    return errors ? { event, failure: { status: 422, errors } } : { event };
  });
}

export async function updateEvent(
  pool: Pool,
  eventId: string,
  validated: ValidatedEvent,
): Promise<ChangeResult> {
  return changeEvent(pool, eventId, async (client) => {
    if (validated.errors) return validated.errors;
    const { input } = validated;
    const occupied = await countOccupied(client, eventId);
    if (input.capacity < occupied) return [`A lotação não pode ser menor que as vagas ocupadas (${occupied}).`];
    await client.query(
      `UPDATE events SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6 WHERE id = $1`,
      [eventId, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
    );
    return undefined;
  });
}

/** Publica um rascunho. Publicar de novo não muda nada. */
export async function publishEvent(pool: Pool, eventId: string): Promise<ChangeResult> {
  return changeEvent(pool, eventId, async (client, event) => {
    if (event.status === 'published') return undefined;
    if (event.startsAt <= new Date()) return ['Para publicar, o início precisa estar no futuro.'];
    await client.query(`UPDATE events SET status = 'published' WHERE id = $1`, [eventId]);
    return undefined;
  });
}
