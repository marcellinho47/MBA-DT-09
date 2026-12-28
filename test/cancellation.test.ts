import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cancelEvent } from '../src/features/cancellation/cancellation.ts';
import { findEvent } from '../src/features/events/events.ts';
import { findTicket, type TicketStatus } from '../src/features/tickets/tickets.ts';
import { createTestApp, createTestEvent, createTestTicket, settlePayments } from './helpers.ts';

const testApp = await createTestApp();
const { pool } = testApp;

const statusOf = async (id: string) => (await findTicket(pool, id))?.status;

test('cancelar estorna os confirmados, cancela os pendentes e preserva os demais', async () => {
  const [event, other] = [await createTestEvent(pool), await createTestEvent(pool)];
  const untouched = await createTestTicket(testApp, other.id);
  const expected: [TicketStatus, TicketStatus][] = [
    ['confirmed', 'refunded'], ['pending', 'cancelled'], ['declined', 'declined'],
  ];
  const tickets: { id: string; after: TicketStatus }[] = [];
  for (const [status, after] of expected) {
    tickets.push({ id: (await createTestTicket(testApp, event.id, { status })).id, after });
  }

  const result = await cancelEvent(pool, event.id);
  assert.equal(result.failure, undefined);
  assert.equal(result.event.status, 'cancelled');
  assert.deepEqual(await findEvent(pool, event.id), result.event);
  for (const { id, after } of tickets) assert.equal(await statusOf(id), after);
  assert.equal(await statusOf(untouched.id), 'confirmed');
  assert.equal((await findEvent(pool, other.id))?.status, 'published');

  // Resposta tardia do gateway.
  await settlePayments(pool);
  for (const { id, after } of tickets) assert.equal(await statusOf(id), after);
});
