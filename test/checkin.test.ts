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

test('só ingresso confirmado entra; os demais status não gravam check-in', async () => {
  const event = await createTestEvent(pool);
  for (const status of ['pending', 'declined', 'cancelled', 'refunded'] satisfies TicketStatus[]) {
    const ticket = await createTestTicket(testApp, event.id, { status });
    await expectResult(event.id, ticket.code, 'not_confirmed');
    assert.equal(await checkedInAt(ticket.id), null, status);
  }
});

test('código inexistente, vazio, de outro evento ou malformado é inválido', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  const elsewhere = await createTestTicket(testApp, (await createTestEvent(pool)).id);
  const { code } = ticket;

  const invalid = [
    'ZZZZZZZZ', '', '   ', elsewhere.code, '\0', `${code}\0`, `${code.slice(0, 4)}\0${code.slice(4)}`,
    `${code.slice(0, 4)} ${code.slice(4)}`, code.slice(0, 7), `${code}A`, '%', "' OR '1'='1", 'A'.repeat(500_000),
  ];
  for (const value of invalid) await expectResult(event.id, value, 'invalid');

  const missing = await postForm(app, `${manageUrl(event.id)}/check-in`, {}, organizer);
  assert.equal(missing.statusCode, 200);
  assert.ok(missing.body.includes(checkInMessages.invalid));
  assert.equal(await checkedInAt(ticket.id), null);
  assert.equal(await checkedInAt(elsewhere.id), null);
});

test('código é aceito em minúsculas e com espaços nas pontas', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  await expectResult(event.id, ` \t${ticket.code.toLowerCase()}  `, 'admitted');
  assert.ok(await checkedInAt(ticket.id));
});

test('a primeira situação verdadeira define a mensagem', async () => {
  const event = await createTestEvent(pool);
  const other = await createTestEvent(pool);
  const confirmed = await createTestTicket(testApp, event.id);
  const pending = await createTestTicket(testApp, event.id, { status: 'pending' });
  const used = await createTestTicket(testApp, event.id, { checkedIn: true });
  const refundedAndUsed = await createTestTicket(testApp, event.id, { status: 'refunded', checkedIn: true });
  const elsewhere = await createTestTicket(testApp, other.id, { checkedIn: true });

  await expectResult(event.id, elsewhere.code, 'invalid');
  await expectResult(event.id, refundedAndUsed.code, 'not_confirmed');

  await cancel(event.id);
  await cancel(other.id);
  for (const ticket of [confirmed, pending, used, refundedAndUsed]) {
    await expectResult(event.id, ticket.code, 'event_cancelled');
  }
  await expectResult(event.id, elsewhere.code, 'invalid');
  await expectResult(event.id, 'ZZZZZZZZ', 'invalid');
  assert.equal(await checkedInAt(confirmed.id), null);
});

test('o campo aparece em publicado e cancelado, não em rascunho; o POST em rascunho segue a lista', async () => {
  const field = /name="code"/;
  const event = await createTestEvent(pool);
  const page = async () => (await getPage(app, manageUrl(event.id), organizer)).body;
  const published = await page();
  assert.match(published, field);
  for (const message of Object.values(checkInMessages)) assert.ok(!published.includes(message), message);

  await cancel(event.id);
  assert.match(await page(), field);

  const draft = await createTestEvent(pool, { status: 'draft' });
  assert.doesNotMatch((await getPage(app, manageUrl(draft.id), organizer)).body, field);
  await expectResult(draft.id, 'ZZZZZZZZ', 'invalid');
});

test('só o dono do evento faz check-in', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  const outsider = await submit(event.id, ticket.code, await login(app, seedAccounts.organizerB));
  const participant = await submit(event.id, ticket.code, await login(app, seedAccounts.participant));
  const visitor = await submit(event.id, ticket.code, '');

  assert.equal(outsider.statusCode, 404);
  assert.equal(participant.statusCode, 403);
  assert.deepEqual([visitor.statusCode, visitor.headers.location], [302, '/entrar']);
  for (const { body } of [outsider, participant, visitor]) {
    for (const message of Object.values(checkInMessages)) assert.ok(!body.includes(message));
  }
  assert.equal((await submit('evt_inexistente', ticket.code)).statusCode, 404);
  assert.equal(await checkedInAt(ticket.id), null);
});
