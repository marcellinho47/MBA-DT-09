import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { withTransaction } from '../src/db.ts';
import { cancelEvent } from '../src/features/cancellation/cancellation.ts';
import { findEvent, lockEvent } from '../src/features/events/events.ts';
import { toDateTimeInput } from '../src/features/events/format.ts';
import { processDuePayments } from '../src/features/tickets/gateway.ts';
import { findTicket, type TicketStatus } from '../src/features/tickets/tickets.ts';
import { seedAccounts } from '../src/seed.ts';
import {
  cards, createTestApp, createTestEvent, createTestTicket, getPage, login, postForm, settlePayments,
} from './helpers.ts';

const testApp = await createTestApp();
const { app, pool } = testApp;
const organizer = await login(app, seedAccounts.organizerA);
const participant = await login(app, seedAccounts.participant);

const manageUrl = (id: string) => `/organizador/eventos/${id}`;
const cancel = (id: string, cookie?: string) => postForm(app, `${manageUrl(id)}/cancelar`, {}, cookie);
const buy = (id: string) => postForm(app, `/eventos/${id}/comprar`, { cardNumber: cards.approved }, participant);
const statusOf = async (id: string) => (await findTicket(pool, id))?.status;
const expire = () => pool.query('UPDATE payments SET due_at = now() WHERE processed_at IS NULL');
const activeTickets = async (eventId: string) =>
  (await pool.query(
    "SELECT count(*)::int AS total FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')",
    [eventId],
  )).rows[0].total;

/** Espera até que alguma consulta deste banco esteja parada em uma trava. */
async function waitForBlockedQuery(): Promise<void> {
  const limit = Date.now() + 5000;
  for (;;) {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if (rowCount) return;
    assert.ok(Date.now() < limit, 'nenhuma consulta ficou esperando trava');
    await delay(20);
  }
}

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

test('cancelar pela gestão avisa, tira o evento da venda e é irreversível', async () => {
  const event = await createTestEvent(pool, { name: 'Show cancelável' });
  const ticket = await createTestTicket(testApp, event.id);
  const before = (await getPage(app, manageUrl(event.id), organizer)).body;
  assert.match(before, /irreversível/);
  assert.ok(before.includes(`action="${manageUrl(event.id)}/cancelar"`));
  assert.match((await getPage(app, '/')).body, /Show cancelável/);

  const response = await cancel(event.id, organizer);
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /O evento foi cancelado e os ingressos foram atualizados\./);
  assert.match(response.body, /Situação: cancelado/);
  assert.doesNotMatch(response.body, /Evento cancelado/);

  assert.doesNotMatch((await getPage(app, '/')).body, /Show cancelável/);
  assert.equal((await getPage(app, `/eventos/${event.id}`)).statusCode, 404);
  assert.equal((await buy(event.id)).statusCode, 404);
  assert.doesNotMatch((await getPage(app, manageUrl(event.id), organizer)).body, /\/(editar|publicar|cancelar)"/);

  const cancelled = await findEvent(pool, event.id);
  const edit = { name: 'Outro', startsAt: toDateTimeInput(event.startsAt), venue: 'Outro', capacity: '99', price: '1,00' };
  for (const [action, fields] of [['editar', edit], ['publicar', {}], ['cancelar', {}]] as const) {
    assert.equal((await postForm(app, `${manageUrl(event.id)}/${action}`, fields, organizer)).statusCode, 409, action);
  }
  assert.deepEqual(await findEvent(pool, event.id), cancelled);
  assert.equal(await statusOf(ticket.id), 'refunded');
});

test('rascunho não pode ser cancelado nem oferece o botão', async () => {
  const event = await createTestEvent(pool, { status: 'draft' });
  assert.doesNotMatch((await getPage(app, manageUrl(event.id), organizer)).body, /\/cancelar"/);
  const response = await cancel(event.id, organizer);
  assert.equal(response.statusCode, 409);
  assert.match(response.body, /Só um evento publicado pode ser cancelado\./);
  assert.deepEqual(await findEvent(pool, event.id), event);
});

test('só o dono cancela', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  assert.equal((await cancel(event.id, await login(app, seedAccounts.organizerB))).statusCode, 404);
  assert.equal((await cancel(event.id, participant)).statusCode, 403);
  const visitor = await cancel(event.id);
  assert.deepEqual([visitor.statusCode, visitor.headers.location], [302, '/entrar']);
  assert.equal((await cancel('evt_inexistente', organizer)).statusCode, 404);
  assert.deepEqual(await findEvent(pool, event.id), event);
  assert.equal(await statusOf(ticket.id), 'confirmed');
});

test('falha ao atualizar os ingressos desfaz também o cancelamento do evento', async () => {
  const event = await createTestEvent(pool);
  const ticket = await createTestTicket(testApp, event.id);
  await pool.query("ALTER TABLE tickets ADD CONSTRAINT sem_estorno CHECK (status <> 'refunded') NOT VALID");
  try {
    assert.equal((await cancel(event.id, organizer)).statusCode, 500);
  } finally {
    await pool.query('ALTER TABLE tickets DROP CONSTRAINT sem_estorno');
  }
  assert.equal((await findEvent(pool, event.id))?.status, 'published');
  assert.equal(await statusOf(ticket.id), 'confirmed');
});

test('ingresso que o worker decide enquanto o cancelamento espera segue a decisão', async () => {
  for (const [decision, after] of [['confirmed', 'refunded'], ['declined', 'declined']] as const) {
    const event = await createTestEvent(pool);
    const ticket = await createTestTicket(testApp, event.id, { status: 'pending' });
    const { cancelling } = await withTransaction(pool, async (client) => {
      // O mesmo que o worker faz, com a confirmação ainda sem commit.
      await client.query("UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'", [ticket.id, decision]);
      const cancelling = cancelEvent(pool, event.id);
      await waitForBlockedQuery();
      return { cancelling };
    });
    assert.equal((await cancelling).failure, undefined);
    assert.equal(await statusOf(ticket.id), after);
  }
});

test('ingresso vendido enquanto o cancelamento espera a trava do evento também é cancelado', async () => {
  const event = await createTestEvent(pool);
  const { cancelling } = await withTransaction(pool, async (client) => {
    await lockEvent(client, event.id);
    const cancelling = cancelEvent(pool, event.id);
    await waitForBlockedQuery();
    await client.query(
      `INSERT INTO tickets (id, code, event_id, buyer_email, channel, price_cents)
       VALUES ('tkt_corrida', 'CORRIDA2', $1, 'a@b.test', 'partner', 100)`,
      [event.id],
    );
    return { cancelling };
  });
  assert.equal((await cancelling).failure, undefined);
  assert.equal(await statusOf('tkt_corrida'), 'cancelled');
});

test('dois cancelamentos simultâneos: um conclui e o outro responde 409', async () => {
  const event = await createTestEvent(pool);
  const responses = await Promise.all([cancel(event.id, organizer), cancel(event.id, organizer)]);
  assert.deepEqual(responses.map((response) => response.statusCode).sort(), [200, 409]);
});

test('cancelar no meio de 20 compras simultâneas não deixa ingresso ativo, em 10 rodadas', async () => {
  let sold = 0;
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 50 });
    // O cancelamento entra na fila em uma posição diferente a cada rodada.
    const early = Array.from({ length: round }, () => buy(event.id));
    const cancelling = cancel(event.id, organizer);
    const late = Array.from({ length: 20 - round }, () => buy(event.id));
    const [cancelled, ...sales] = await Promise.all([cancelling, ...early, ...late]);
    assert.equal(cancelled.statusCode, 200);
    sold += sales.filter((sale) => sale.statusCode === 303).length;
    for (const { statusCode } of sales) assert.ok([303, 404].includes(statusCode), String(statusCode));
    assert.equal(await activeTickets(event.id), 0);
    await settlePayments(pool);
    assert.equal(await activeTickets(event.id), 0);
  }
  // Sem vendas dos dois lados do cancelamento, a corrida não teria acontecido.
  assert.ok(sold > 0 && sold < 200, `${sold} vendas em 200 tentativas`);
});

test('cancelar enquanto o worker processa os mesmos ingressos não trava nem deixa ativo, em 10 rodadas', async () => {
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 40 });
    await Promise.all(Array.from({ length: 40 }, () => createTestTicket(testApp, event.id, { status: 'pending' })));
    await expire();
    const [, cancelled] = await Promise.all([processDuePayments(pool), cancel(event.id, organizer)]);
    assert.equal(cancelled.statusCode, 200);
    assert.equal(await activeTickets(event.id), 0);
  }
});
