import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LightMyRequestResponse } from 'fastify';
import { availableSeats } from '../src/features/events/occupancy.ts';
import { toSaoPauloIso } from '../src/features/partner-api/format.ts';
import type { TicketStatus } from '../src/features/tickets/tickets.ts';
import { seedAccounts } from '../src/seed.ts';
import {
  cards, createTestApp, createTestEvent, createTestTicket, login, postForm, settlePayments,
} from './helpers.ts';

const partnerApiKey = 'chave-de-teste';
const testApp = await createTestApp({ partnerApiKey });
const { app, pool } = testApp;
const key = { 'x-api-key': partnerApiKey };
const json = { ...key, 'content-type': 'application/json' };
const purchase = { buyerEmail: 'comprador@parceiro.test', cardNumber: cards.approved };

const get = (path: string, headers: Record<string, string> = key) =>
  app.inject({ method: 'GET', url: `/api/partner${path}`, headers });
const post = (eventId: string, payload: string | undefined, headers: Record<string, string> = json) =>
  app.inject({ method: 'POST', url: `/api/partner/events/${eventId}/purchases`, headers, payload });
const buy = (eventId: string, body: unknown = purchase) => post(eventId, JSON.stringify(body));
const list = async () => (await get('/events')).json() as { id: string; [field: string]: unknown }[];
const totalTickets = async (eventId: string) =>
  (await pool.query('SELECT count(*)::int AS total FROM tickets WHERE event_id = $1', [eventId])).rows[0].total;

function assertReply(response: LightMyRequestResponse, status: number, body: unknown, label?: string): void {
  assert.equal(response.statusCode, status, label);
  assert.match(String(response.headers['content-type']), /^application\/json/, label);
  assert.deepEqual(response.json(), body, label);
}

test('sem chave ou com chave errada, tudo sob /api/partner responde 401 antes de ler o corpo', async () => {
  const event = await createTestEvent(pool);
  const wrongKeys = [undefined, '', 'errada', `${partnerApiKey}x`, partnerApiKey.slice(1), partnerApiKey.toUpperCase()];
  for (const wrong of wrongKeys) {
    const headers: Record<string, string> = wrong === undefined ? {} : { 'x-api-key': wrong };
    const typed = { ...headers, 'content-type': 'application/json' };
    for (const response of [
      await get('/events', headers),
      await get('/tickets/tkt_x', headers),
      await get('/inexistente', headers),
      await get('', headers),
      await post(event.id, JSON.stringify(purchase), typed),
      await post(event.id, '{malformado', typed),
      await post(event.id, '<a/>', { ...headers, 'content-type': 'application/xml' }),
      await post(event.id, undefined, headers),
    ]) assertReply(response, 401, { error: 'unauthorized' }, String(wrong));
  }
  assert.equal(await totalTickets(event.id), 0);
});

test('rota inexistente com chave responde 404 em JSON, mesmo com corpo ilegível', async () => {
  assertReply(await get('/inexistente'), 404, { error: 'not_found' });
  for (const [type, payload] of [['application/json', '{malformado'], ['application/xml', '<a/>']] as const) {
    const response = await app.inject({
      method: 'POST', url: '/api/partner/inexistente', headers: { ...key, 'content-type': type }, payload,
    });
    assertReply(response, 404, { error: 'not_found' });
  }
});

test('falha interna responde 500 em JSON, sem detalhes', async (t) => {
  t.mock.method(pool, 'query', async () => {
    throw new Error('detalhe interno');
  });
  assertReply(await get('/events'), 500, { error: 'internal_error' });
});

test('listagem traz só publicados, com os cinco campos e os valores atuais', async () => {
  const draft = await createTestEvent(pool, { status: 'draft' });
  const cancelled = await createTestEvent(pool, { status: 'cancelled' });
  const event = await createTestEvent(pool, {
    name: 'Show "X"', capacity: 3, priceCents: 12345, startsAt: new Date('2090-01-31T23:00:00Z'),
  });
  await createTestTicket(testApp, event.id, { status: 'pending' });
  await createTestTicket(testApp, event.id, { status: 'declined' });

  const expected = {
    id: event.id, name: 'Show "X"', startsAt: '2090-01-31T20:00:00-03:00', priceCents: 12345, availableSeats: 2,
  };
  const listed = await list();
  assert.deepEqual(listed.find(({ id }) => id === event.id), expected);
  assert.ok(!listed.some(({ id }) => id === draft.id || id === cancelled.id));

  await pool.query('UPDATE events SET price_cents = 500, capacity = 8 WHERE id = $1', [event.id]);
  assert.deepEqual((await list()).find(({ id }) => id === event.id), { ...expected, priceCents: 500, availableSeats: 7 });

  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [event.id]);
  assert.ok(!(await list()).some(({ id }) => id === event.id));
});

test('startsAt usa o deslocamento de São Paulo vigente na data', () => {
  assert.equal(toSaoPauloIso(new Date('2030-01-01T02:59:58Z')), '2029-12-31T23:59:58-03:00');
  assert.equal(toSaoPauloIso(new Date('2018-12-15T12:00:00Z')), '2018-12-15T10:00:00-02:00');
});

test('compra responde 202 com ingresso pendente, que a consulta acompanha até o check-in', async () => {
  const event = await createTestEvent(pool, { priceCents: 4321 });
  const response = await buy(event.id, { ...purchase, extra: 'ignorado' });
  const { ticketId, code } = response.json();
  assertReply(response, 202, { ticketId, code, status: 'pending' });

  const { rows } = await pool.query('SELECT * FROM tickets WHERE id = $1', [ticketId]);
  assert.deepEqual(
    [rows[0].code, rows[0].channel, rows[0].user_id, rows[0].buyer_email, rows[0].price_cents],
    [code, 'partner', null, purchase.buyerEmail, 4321],
  );

  const expected = { ticketId, code, eventId: event.id, status: 'pending', checkedIn: false };
  assertReply(await get(`/tickets/${ticketId}`), 200, expected);
  await settlePayments(pool, ticketId);
  assertReply(await get(`/tickets/${ticketId}`), 200, { ...expected, status: 'confirmed' });
  await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [ticketId]);
  assertReply(await get(`/tickets/${ticketId}`), 200, { ...expected, status: 'confirmed', checkedIn: true });
});

test('consulta devolve ingresso da vitrine em qualquer status; inexistente responde 404', async () => {
  const event = await createTestEvent(pool);
  for (const status of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] satisfies TicketStatus[]) {
    const { id, code } = await createTestTicket(testApp, event.id, { status });
    assertReply(await get(`/tickets/${id}`), 200, { ticketId: id, code, eventId: event.id, status, checkedIn: false });
  }
  for (const id of ['tkt_inexistente', 'tkt%00']) {
    assertReply(await get(`/tickets/${id}`), 404, { error: 'ticket_not_found' }, id);
  }
});

test('corpo inválido responde 422, mesmo em evento inexistente, e não cria ingresso', async () => {
  const event = await createTestEvent(pool);
  const { buyerEmail, cardNumber } = purchase;
  const bodies = [
    {}, [], null, 'texto', 1, [purchase], { buyerEmail }, { cardNumber },
    ...['', 'a', 'a@b', '@b.test', 'a b@c.test', 'a@b@c.test', ' a@b.test', 'a\0@b.test', 'a@b.test\n', `${'a'.repeat(250)}@b.test`, 1, null, [buyerEmail]]
      .map((value) => ({ buyerEmail: value, cardNumber })),
    ...['', '123', `${cardNumber}1`, ` ${cardNumber}`, `${cardNumber}\n`, '4111 1111 1111 0001', '411111111111000a', '٤١١١١١١١١١١١٠٠٠١', 4111111111110001, null, true, [cardNumber]]
      .map((value) => ({ buyerEmail, cardNumber: value })),
  ];
  for (const eventId of [event.id, 'evt_inexistente']) {
    for (const body of bodies) {
      assertReply(await buy(eventId, body), 422, { error: 'invalid_request' }, JSON.stringify(body));
    }
    const valid = JSON.stringify(purchase);
    for (const [label, response] of [
      ['malformado', await post(eventId, valid.slice(0, -1))],
      ['vazio', await post(eventId, '')],
      ['ausente', await post(eventId, undefined, key)],
      ['__proto__', await post(eventId, `{"__proto__":{},${valid.slice(1)}`)],
      ['acima do limite', await post(eventId, JSON.stringify({ ...purchase, extra: 'x'.repeat(1_100_000) }))],
      ['text/plain', await post(eventId, valid, { ...key, 'content-type': 'text/plain' })],
      ['xml', await post(eventId, '<a/>', { ...key, 'content-type': 'application/xml' })],
      ['formulário', await post(eventId, new URLSearchParams(purchase).toString(), {
        ...key, 'content-type': 'application/x-www-form-urlencoded',
      })],
    ] as const) assertReply(response, 422, { error: 'invalid_request' }, label);
  }
  assert.equal(await totalTickets(event.id), 0);
});

test('evento fora de venda responde 404 antes de 409', async () => {
  const draft = await createTestEvent(pool, { status: 'draft' });
  const event = await createTestEvent(pool, { capacity: 1 });
  assert.equal((await buy(event.id)).statusCode, 202);
  assertReply(await buy(event.id), 409, { error: 'sold_out' });
  assertReply(await buy(event.id, {}), 422, { error: 'invalid_request' });

  await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [event.id]);
  for (const id of ['evt_inexistente', 'evt%00', draft.id, event.id]) {
    assertReply(await buy(id), 404, { error: 'event_not_available' }, id);
  }
});

test('recusa do gateway libera a vaga para nova compra', async () => {
  const event = await createTestEvent(pool, { capacity: 1 });
  const { ticketId } = (await buy(event.id, { ...purchase, cardNumber: cards.declined })).json();
  assert.equal((await buy(event.id)).statusCode, 409);
  await settlePayments(pool, ticketId);
  assert.equal((await buy(event.id)).statusCode, 202);
});

test('30 compras simultâneas com lotação 5 dão 5 respostas 202 e 25 respostas 409, em 10 rodadas', async () => {
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 5 });
    const responses = await Promise.all(Array.from({ length: 30 }, () => buy(event.id)));
    assert.equal(responses.filter(({ statusCode }) => statusCode === 202).length, 5);
    assert.equal(responses.filter(({ statusCode }) => statusCode === 409).length, 25);
    assert.equal(await totalTickets(event.id), 5);
  }
});

test('vitrine e API disputam as mesmas vagas, em 10 rodadas', async () => {
  const participant = await login(app, seedAccounts.participant);
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 5 });
    const statuses = (await Promise.all(Array.from({ length: 30 }, (_, index) => index % 2 === 0
      ? buy(event.id)
      : postForm(app, `/eventos/${event.id}/comprar`, { cardNumber: cards.approved }, participant),
    ))).map(({ statusCode }) => statusCode);
    assert.equal(statuses.filter((status) => status === 202 || status === 303).length, 5);
    assert.equal(statuses.filter((status) => status === 409).length, 25);
    assert.equal(await totalTickets(event.id), 5);
    assert.equal(await availableSeats(pool, event.id), 0);
  }
});

test('id muito longo é tratado como inexistente, com o erro do contrato', async () => {
  const id = 'x'.repeat(2000);
  assertReply(await get(`/tickets/${id}`), 404, { error: 'ticket_not_found' });
  assertReply(await buy(id), 404, { error: 'event_not_available' });
  assertReply(await get(`/tickets/${id}`, {}), 401, { error: 'unauthorized' });
});
