import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { toDateTimeInput } from '../src/features/events/format.ts';
import { availableSeats, availableSeatsByEvent, countOccupied } from '../src/features/events/occupancy.ts';
import {
  findTicket,
  newTicketCode,
  purchaseTicket,
  ticketStatusLabels,
  type TicketStatus,
} from '../src/features/tickets/tickets.ts';
import { seedAccounts } from '../src/seed.ts';
import {
  cards, createTestApp, createTestEvent, createTestTicket, getPage, login, postForm, settlePayments, signup,
} from './helpers.ts';

const testApp = await createTestApp();
const { app, pool, config } = testApp;
const organizer = await login(app, seedAccounts.organizerA);
const participant = await login(app, seedAccounts.participant);

const eventUrl = (id: string) => `/eventos/${id}`;
const buy = (id: string, cardNumber: string, cookie: string | undefined = participant) =>
  postForm(app, `${eventUrl(id)}/comprar`, { cardNumber }, cookie);
const ticketsOf = async (eventId: string) =>
  (await pool.query('SELECT * FROM tickets WHERE event_id = $1 ORDER BY created_at', [eventId])).rows;
const occurrences = (text: string, part: string) => text.split(part).length - 1;

test('compra nasce pendente, ocupa vaga e aparece só para quem comprou', async () => {
  const event = await createTestEvent(pool, { name: 'Show <da> Ana', capacity: 3, priceCents: 12345 });
  const buyer = await signup(app);
  const other = await signup(app);

  const form = (await getPage(app, eventUrl(event.id), buyer)).body;
  assert.match(form, /Vagas disponíveis: 3/);
  assert.match(form, /name="cardNumber"/);

  const response = await buy(event.id, cards.approved, buyer);
  assert.equal(response.statusCode, 303);
  assert.equal(response.headers.location, '/meus-ingressos');

  const [ticket] = await ticketsOf(event.id);
  assert.match(ticket.id, /^tkt_[0-9a-f]{32}$/);
  assert.match(ticket.code, /^[A-HJKMNP-Z2-9]{8}$/);
  assert.deepEqual([ticket.status, ticket.channel, ticket.price_cents, ticket.checked_in_at], ['pending', 'web', 12345, null]);
  assert.match((await getPage(app, eventUrl(event.id))).body, /Vagas disponíveis: 2/);

  const mine = (await getPage(app, '/meus-ingressos', buyer)).body;
  for (const text of ['Show &lt;da&gt; Ana', 'pendente', ticket.code]) assert.ok(mine.includes(text), text);
  assert.ok(!(await getPage(app, '/meus-ingressos', other)).body.includes(ticket.code));

  await settlePayments(pool, ticket.id);
  assert.match((await getPage(app, '/meus-ingressos', buyer)).body, /confirmado/);
});

test('"Meus ingressos" mostra o rótulo de cada status', async () => {
  const event = await createTestEvent(pool);
  for (const [status, label] of Object.entries(ticketStatusLabels)) {
    const ticket = await createTestTicket(testApp, event.id, { status: status as TicketStatus });
    assert.equal(ticket.status, status);
    const { body } = await getPage(app, '/meus-ingressos', participant);
    assert.match(body, new RegExp(`Status: ${label}<br>\\s+Código: <code>${ticket.code}</code>`));
  }
});

test('cartão inválido é rejeitado, não é reexibido e não cria ingresso', async () => {
  const event = await createTestEvent(pool);
  for (const card of ['', '411111111111000', '41111111111100011', '4111abcd11110001', '4111 1111 1111 0001', '٤١١١١١١١١١١١٠٠٠١']) {
    const response = await buy(event.id, card);
    assert.equal(response.statusCode, 422, card);
    assert.equal(occurrences(response.body, 'exatamente 16 dígitos'), 1);
    if (card !== '') assert.ok(!response.body.includes(card));
  }
  assert.equal((await postForm(app, `${eventUrl(event.id)}/comprar`, {}, participant)).statusCode, 422);
  assert.equal((await ticketsOf(event.id)).length, 0);
});

test('só participante compra e vê a própria área', async () => {
  const event = await createTestEvent(pool);
  const anonymous = (await getPage(app, eventUrl(event.id))).body;
  assert.match(anonymous, /<a href="\/entrar">Entre para comprar<\/a>/);
  assert.doesNotMatch(anonymous, /cardNumber/);
  assert.doesNotMatch((await getPage(app, eventUrl(event.id), organizer)).body, /cardNumber/);

  const visitor = await postForm(app, `${eventUrl(event.id)}/comprar`, { cardNumber: cards.approved });
  assert.deepEqual([visitor.statusCode, visitor.headers.location], [302, '/entrar']);
  assert.equal((await buy(event.id, cards.approved, organizer)).statusCode, 403);
  assert.equal((await getPage(app, '/meus-ingressos')).headers.location, '/entrar');
  assert.equal((await getPage(app, '/meus-ingressos', organizer)).statusCode, 403);
  assert.equal((await ticketsOf(event.id)).length, 0);
});

test('rascunho, cancelado e inexistente não vendem', async () => {
  for (const status of ['draft', 'cancelled'] as const) {
    const event = await createTestEvent(pool, { status });
    assert.equal((await buy(event.id, cards.approved)).statusCode, 404);
    assert.equal((await ticketsOf(event.id)).length, 0);
  }
  assert.equal((await buy('evt_inexistente', cards.approved)).statusCode, 404);
});

test('evento publicado que já começou continua à venda', async () => {
  const event = await createTestEvent(pool, { startsAt: new Date(Date.now() - 60_000) });
  assert.equal((await buy(event.id, cards.approved)).statusCode, 303);
});

test('esgotado avisa uma vez, responde 409, e a recusa devolve a vaga', async () => {
  const event = await createTestEvent(pool, { name: 'Lotado', capacity: 1 });
  const soldOut = /Lotado<\/a><br>[^<]*<br><strong>Ingressos esgotados<\/strong>/;
  assert.doesNotMatch((await getPage(app, '/')).body, soldOut);
  assert.equal((await buy(event.id, cards.declined)).statusCode, 303);

  assert.match((await getPage(app, '/')).body, soldOut);
  const page = (await getPage(app, eventUrl(event.id), participant)).body;
  assert.equal(occurrences(page, 'Ingressos esgotados'), 1);
  assert.doesNotMatch(page, /cardNumber/);

  const refused = await buy(event.id, cards.approved);
  assert.equal(refused.statusCode, 409);
  assert.equal(occurrences(refused.body, 'Ingressos esgotados'), 1);
  assert.equal((await ticketsOf(event.id)).length, 1);

  await settlePayments(pool);
  assert.doesNotMatch((await getPage(app, '/')).body, soldOut);
  assert.equal((await buy(event.id, cards.approved)).statusCode, 303);
  await settlePayments(pool);
  assert.deepEqual((await ticketsOf(event.id)).map((ticket) => ticket.status), ['declined', 'confirmed']);
  assert.equal((await buy(event.id, cards.approved)).statusCode, 409);
});

test('mudança de preço vale só para compras posteriores', async () => {
  const event = await createTestEvent(pool, { priceCents: 10000 });
  const edit = { name: 'Preço', startsAt: toDateTimeInput(event.startsAt), venue: 'Teatro', capacity: '10', price: '150,00' };
  await buy(event.id, cards.approved);
  assert.equal((await postForm(app, `/organizador/eventos/${event.id}/editar`, edit, organizer)).statusCode, 303);
  await buy(event.id, cards.approved);
  assert.deepEqual((await ticketsOf(event.id)).map((ticket) => ticket.price_cents), [10000, 15000]);
});

test('lotação não desce abaixo das ocupadas; igual ou maior é aceita', async () => {
  const event = await createTestEvent(pool, { capacity: 2 });
  await createTestTicket(testApp, event.id);
  await createTestTicket(testApp, event.id, { status: 'pending' });
  const fields = { name: 'Lotação', startsAt: toDateTimeInput(event.startsAt), venue: 'Teatro', price: '100,00' };
  const resize = async (capacity: string) =>
    (await postForm(app, `/organizador/eventos/${event.id}/editar`, { ...fields, capacity }, organizer)).statusCode;

  assert.equal(await resize('1'), 422);
  assert.equal(await resize('2'), 303);
  assert.equal((await buy(event.id, cards.approved)).statusCode, 409);
  assert.equal(await resize('3'), 303);
  assert.equal((await buy(event.id, cards.approved)).statusCode, 303);
  assert.equal((await buy(event.id, cards.approved)).statusCode, 409);
});

test('só pendentes e confirmados ocupam vaga; cancelado tem zero', async () => {
  const [event, empty] = [await createTestEvent(pool, { capacity: 9 }), await createTestEvent(pool, { capacity: 4 })];
  for (const status of ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const) {
    await createTestTicket(testApp, event.id, { status });
  }
  assert.equal(await countOccupied(pool, event.id), 2);
  assert.equal(await availableSeats(pool, event.id), 7);
  assert.deepEqual(
    await availableSeatsByEvent(pool, [event.id, empty.id, 'evt_inexistente']),
    new Map([[event.id, 7], [empty.id, 4]]),
  );
  assert.equal((await availableSeatsByEvent(pool, [])).size, 0);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [event.id]);
  assert.equal(await availableSeats(pool, event.id), 0);
});

test('comprador sem conta compra pelo canal de parceiros', async () => {
  const event = await createTestEvent(pool, { capacity: 1 });
  const input = {
    eventId: event.id,
    buyer: { userId: null, email: 'fora@parceiro.test' },
    channel: 'partner' as const,
    cardNumber: cards.approved,
  };
  assert.deepEqual(await purchaseTicket({ pool, config }, { ...input, cardNumber: '123' }), { result: 'invalid_card' });
  assert.deepEqual(await purchaseTicket({ pool, config }, { ...input, eventId: 'evt_x' }), { result: 'event_not_available' });
  const sold = await purchaseTicket({ pool, config }, input);
  assert.ok(sold.result === 'ok');
  assert.deepEqual(
    [sold.ticket.userId, sold.ticket.buyerEmail, sold.ticket.channel, sold.ticket.status, sold.ticket.checkedInAt],
    [null, 'fora@parceiro.test', 'partner', 'pending', null],
  );
  assert.deepEqual(await findTicket(pool, sold.ticket.id), sold.ticket);
  assert.deepEqual(await purchaseTicket({ pool, config }, input), { result: 'sold_out' });
});

test('códigos têm 8 caracteres sem ambíguos e não se repetem', () => {
  const codes = Array.from({ length: 5000 }, newTicketCode);
  for (const code of codes) assert.match(code, /^[A-HJKMNP-Z2-9]{8}$/);
  assert.equal(new Set(codes).size, codes.length);
});

test('GATEWAY_MODE inválido impede a subida', () => {
  const env = { DATABASE_URL: 'postgres://x' };
  assert.equal(loadConfig(env).gatewayMode, 'simulated');
  assert.throws(() => loadConfig({ ...env, GATEWAY_MODE: 'real' }), /GATEWAY_MODE inválido: "real".*"simulated"/);
});
