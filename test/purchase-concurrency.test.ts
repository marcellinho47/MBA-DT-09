import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { withTransaction } from '../src/db.ts';
import { findEvent, lockEvent } from '../src/features/events/events.ts';
import { toDateTimeInput } from '../src/features/events/format.ts';
import { countOccupied } from '../src/features/events/occupancy.ts';
import { seedAccounts } from '../src/seed.ts';
import { cards, createTestApp, createTestEvent, login, postForm } from './helpers.ts';

const { app, pool } = await createTestApp();
const organizer = await login(app, seedAccounts.organizerA);
const participant = await login(app, seedAccounts.participant);

const buy = async (eventId: string) =>
  (await postForm(app, `/eventos/${eventId}/comprar`, { cardNumber: cards.approved }, participant)).statusCode;
const totalTickets = async (eventId: string) =>
  (await pool.query('SELECT count(*)::int AS total FROM tickets WHERE event_id = $1', [eventId])).rows[0].total;

test('30 compras simultâneas com lotação 5 criam exatamente 5 ingressos, em 10 rodadas', async () => {
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 5 });
    const statuses = await Promise.all(Array.from({ length: 30 }, () => buy(event.id)));
    assert.equal(statuses.filter((status) => status === 303).length, 5);
    assert.equal(statuses.filter((status) => status === 409).length, 25);
    assert.equal(await totalTickets(event.id), 5);
  }
});

test('compra que esperou a trava enxerga a vaga ocupada pela transação anterior', async () => {
  const event = await createTestEvent(pool, { capacity: 1 });
  const { late } = await withTransaction(pool, async (client) => {
    await lockEvent(client, event.id);
    const late = buy(event.id);
    await delay(300);
    await client.query(
      `INSERT INTO tickets (id, code, event_id, buyer_email, channel, price_cents)
       VALUES ('tkt_anterior', 'ANTERIOR', $1, 'a@b.test', 'partner', 100)`,
      [event.id],
    );
    return { late };
  });
  assert.equal(await late, 409);
  assert.equal(await totalTickets(event.id), 1);
});

test('redução de lotação que esperou a trava enxerga as vagas ocupadas antes dela', async () => {
  const event = await createTestEvent(pool, { capacity: 2 });
  const { late } = await withTransaction(pool, async (client) => {
    await lockEvent(client, event.id);
    const late = postForm(app, `/organizador/eventos/${event.id}/editar`, {
      name: 'Tarde', startsAt: toDateTimeInput(event.startsAt), venue: 'Teatro', price: '100,00', capacity: '1',
    }, organizer);
    await delay(300);
    await client.query(
      `INSERT INTO tickets (id, code, event_id, buyer_email, channel, price_cents)
       VALUES ('tkt_a', 'AAAAAAAA', $1, 'a@b.test', 'partner', 100), ('tkt_b', 'BBBBBBBB', $1, 'a@b.test', 'partner', 100)`,
      [event.id],
    );
    return { late };
  });
  assert.equal((await late).statusCode, 422);
  assert.equal((await findEvent(pool, event.id))?.capacity, 2);
});

test('reduzir a lotação durante compras nunca deixa ocupadas acima dela, em 10 rodadas', async () => {
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 20 });
    const resize = (capacity: number) => postForm(app, `/organizador/eventos/${event.id}/editar`, {
      name: 'Rajada', startsAt: toDateTimeInput(event.startsAt), venue: 'Teatro', price: '100,00', capacity: String(capacity),
    }, organizer);
    // Compras em sequência em vários compradores, com as reduções no meio delas.
    const buyer = async () => {
      for (let i = 0; i < 5; i += 1) await buy(event.id);
    };
    const reducer = async () => {
      for (const capacity of [15, 12, 9, 6]) await resize(capacity);
    };
    await Promise.all([...Array.from({ length: 5 }, buyer), reducer()]);
    const { capacity } = (await findEvent(pool, event.id))!;
    const occupied = await countOccupied(pool, event.id);
    assert.ok(occupied <= capacity, `${occupied} ocupadas para lotação ${capacity}`);
  }
});
