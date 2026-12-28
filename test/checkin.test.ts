import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkInMessages, type CheckInResult } from '../src/features/checkin/checkin.ts';
import { findTicket, type TicketStatus } from '../src/features/tickets/tickets.ts';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, createTestEvent, createTestTicket, getPage, login, postForm } from './helpers.ts';

const testApp = await createTestApp();
const { app, pool } = testApp;
const organizer = await login(app, seedAccounts.organizerA);

const manageUrl = (eventId: string) => `/organizador/eventos/${eventId}`;
const submit = (eventId: string, code: string, cookie: string | undefined = organizer) =>
  postForm(app, `${manageUrl(eventId)}/check-in`, { code }, cookie);
const cancel = (eventId: string) => pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);
const checkedInAt = async (id: string) => (await findTicket(pool, id))!.checkedInAt;

/** Envia o código e confere que a página mostra o resultado esperado, uma vez, e nenhum outro. */
async function expectResult(eventId: string, code: string, expected: CheckInResult): Promise<void> {
  const response = await submit(eventId, code);
  assert.equal(response.statusCode, 200);
  const shown = Object.values(checkInMessages).flatMap((message) =>
    Array(response.body.split(message).length - 1).fill(message));
  assert.deepEqual(shown, [checkInMessages[expected]]);
  assert.ok(response.body.includes(`<p role="status"><strong>${checkInMessages[expected]}</strong></p>`));
}

test('as mensagens são as do PRD', () => {
  assert.deepEqual(Object.values(checkInMessages), [
    'Ingresso inválido para este evento',
    'Evento cancelado',
    'Ingresso não confirmado',
    'Ingresso já utilizado',
    'Entrada liberada',
  ]);
});

test('ingresso confirmado entra uma vez; de novo, já foi utilizado', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  const other = await createTestTicket(testApp, event.id);

  await expectResult(event.id, ticket.code, 'admitted');
  const first = await checkedInAt(ticket.id);
  assert.ok(first);
  assert.equal(await checkedInAt(other.id), null);

  await expectResult(event.id, ticket.code, 'already_used');
  assert.deepEqual(await checkedInAt(ticket.id), first);
});
