import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { withTransaction, type Db } from '../src/db.ts';
import { checkInMessages } from '../src/features/checkin/checkin.ts';
import { lockEvent } from '../src/features/events/events.ts';
import { findTicket } from '../src/features/tickets/tickets.ts';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, createTestEvent, createTestTicket, login, postForm } from './helpers.ts';

const testApp = await createTestApp();
const { app, pool } = testApp;
const organizer = await login(app, seedAccounts.organizerA);

/** Envia o código e devolve as mensagens de resultado presentes na página. */
async function submit(eventId: string, code: string): Promise<string> {
  const { body } = await postForm(app, `/organizador/eventos/${eventId}/check-in`, { code }, organizer);
  return Object.values(checkInMessages).filter((message) => body.includes(message)).join(' | ');
}

/** Cancelamento como a F06 fará: trava o evento, muda o estado e depois os ingressos. */
async function cancelEvent(client: Db, eventId: string): Promise<void> {
  await lockEvent(client, eventId);
  await client.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);
  await client.query(`UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`, [eventId]);
}

test('10 check-ins simultâneos do mesmo código liberam uma entrada, em 10 rodadas', async () => {
  const event = await createTestEvent(pool);
  for (let round = 0; round < 10; round += 1) {
    const { code } = await createTestTicket(testApp, event.id);
    const shown = await Promise.all(Array.from({ length: 10 }, () => submit(event.id, code)));
    assert.deepEqual(shown.sort(), [checkInMessages.admitted, ...Array(9).fill(checkInMessages.already_used)]);
  }
});

test('check-in simultâneo ao cancelamento libera antes dele ou exibe evento cancelado, em 20 rodadas', async () => {
  for (let round = 0; round < 20; round += 1) {
    const event = await createTestEvent(pool);
    const tickets = await Promise.all(Array.from({ length: 5 }, () => createTestTicket(testApp, event.id)));
    const [shown] = await Promise.all([
      Promise.all(tickets.map(({ code }) => submit(event.id, code))),
      delay(round % 5).then(() => withTransaction(pool, (client) => cancelEvent(client, event.id))),
    ]);
    for (const [i, ticket] of tickets.entries()) {
      const admitted = (await findTicket(pool, ticket.id))!.checkedInAt !== null;
      assert.equal(shown[i], admitted ? checkInMessages.admitted : checkInMessages.event_cancelled);
      assert.equal(await submit(event.id, ticket.code), checkInMessages.event_cancelled);
    }
  }
});

test('check-in que esperou a trava do evento enxerga o cancelamento', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  const { late } = await withTransaction(pool, async (client) => {
    await cancelEvent(client, event.id);
    const late = submit(event.id, ticket.code);
    await delay(300);
    return { late };
  });
  assert.equal(await late, checkInMessages.event_cancelled);
  assert.equal((await findTicket(pool, ticket.id))?.checkedInAt, null);
});

test('check-in que esperou a trava do ingresso enxerga a resposta do gateway', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id, { status: 'pending' });
  const { late } = await withTransaction(pool, async (client) => {
    await client.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [ticket.id]);
    const late = submit(event.id, ticket.code);
    await delay(300);
    return { late };
  });
  assert.equal(await late, checkInMessages.admitted);
});
