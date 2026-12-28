import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { buildApp } from '../src/app.ts';
import { requireRole } from '../src/auth.ts';
import { withTransaction } from '../src/db.ts';
import { loadOwnedEvent, lockEvent } from '../src/features/events/events.ts';
import { toDateTimeInput } from '../src/features/events/format.ts';
import { sendManagePage } from '../src/features/events/pages.ts';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, getPage, login, postForm } from './helpers.ts';

const { app, pool, config } = await createTestApp();
const organizerA = await login(app, seedAccounts.organizerA);
const organizerB = await login(app, seedAccounts.organizerB);
const participant = await login(app, seedAccounts.participant);

const day = 24 * 60 * 60 * 1000;
const yesterday = toDateTimeInput(new Date(Date.now() - day));
const valid = { name: 'Show', startsAt: '2090-01-31T20:00', venue: 'Teatro Azul', capacity: '100', price: '100,00' };

async function createEvent(name: string): Promise<string> {
  const response = await postForm(app, '/organizador/eventos/novo', { ...valid, name }, organizerA);
  assert.equal(response.statusCode, 303);
  const id = /^\/organizador\/eventos\/(evt_[0-9a-f]{32})$/.exec(String(response.headers.location))?.[1];
  assert.ok(id);
  return id;
}

const readRow = async (id: string) => (await pool.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const countEvents = async () => (await pool.query('SELECT count(*)::int AS total FROM events')).rows[0].total;
const manageUrl = (id: string) => `/organizador/eventos/${id}`;
const publish = (id: string, cookie = organizerA) => postForm(app, `${manageUrl(id)}/publicar`, {}, cookie);
const edit = (id: string, fields: Record<string, string>, cookie = organizerA) =>
  postForm(app, `${manageUrl(id)}/editar`, fields, cookie);

test('evento nasce rascunho, fora da vitrine, e aparece ao ser publicado', async () => {
  const id = await createEvent('Nasce Rascunho');
  const row = await readRow(id);
  assert.equal(row.status, 'draft');
  assert.equal(row.price_cents, 10000);
  assert.equal(row.starts_at.toISOString(), '2090-01-31T23:00:00.000Z');

  assert.equal((await getPage(app, manageUrl(id), organizerA)).statusCode, 200);
  assert.match((await getPage(app, '/organizador', organizerA)).body, /Nasce Rascunho/);
  assert.doesNotMatch((await getPage(app, '/')).body, /Nasce Rascunho/);
  assert.equal((await getPage(app, `/eventos/${id}`)).statusCode, 404);
  assert.equal((await getPage(app, `/eventos/${id}`, organizerA)).statusCode, 404);

  assert.equal((await publish(id)).statusCode, 303);
  const showcase = (await getPage(app, '/')).body;
  assert.ok(showcase.includes(`<a href="/eventos/${id}">Nasce Rascunho</a>`));
  assert.match(showcase, /31\/01\/2090, 20:00 - Teatro Azul - R\$ 100,00/);
  const page = await getPage(app, `/eventos/${id}`);
  assert.equal(page.statusCode, 200);
  for (const text of ['Nasce Rascunho', '31/01/2090, 20:00', 'Teatro Azul', 'R$ 100,00']) {
    assert.ok(page.body.includes(text), text);
  }

  const published = await readRow(id);
  assert.equal((await publish(id)).statusCode, 303);
  assert.deepEqual(await readRow(id), published);
});

test('criação e edição inválidas respondem 422, mantêm os campos e nada gravam', async () => {
  const id = await createEvent('Validação');
  const [row, total] = [await readRow(id), await countEvents()];
  const cases: [Record<string, string>, RegExp][] = [
    [{ name: '  ' }, /Informe o nome/],
    [{ venue: '' }, /Informe o local/],
    [{ startsAt: yesterday }, /O início precisa estar no futuro/],
    [{ startsAt: '2090-02-30T10:00' }, /data e hora de início válidas/],
    [{ capacity: '0' }, /A lotação deve ser/],
    [{ capacity: '-1' }, /A lotação deve ser/],
    [{ capacity: '1.5' }, /A lotação deve ser/],
    [{ capacity: '2147483648' }, /A lotação deve ser/],
    [{ price: '0' }, /O preço deve ser/],
    [{ price: '-5' }, /O preço deve ser/],
    [{ price: 'grátis' }, /O preço deve ser/],
    [{ price: '1,234' }, /O preço deve ser/],
  ];
  for (const [change, message] of cases) {
    const fields = { ...valid, name: 'Digitado', ...change };
    for (const response of [
      await postForm(app, '/organizador/eventos/novo', fields, organizerA),
      await edit(id, fields),
    ]) {
      assert.equal(response.statusCode, 422, JSON.stringify(change));
      assert.match(response.body, message);
      for (const value of Object.values(fields)) assert.ok(response.body.includes(`value="${value.trim()}"`), value);
    }
  }
  assert.equal((await edit(id, {})).statusCode, 422);
  assert.deepEqual(await readRow(id), row);
  assert.equal(await countEvents(), total);
});

test('edição altera todos os campos na gestão e na vitrine', async () => {
  const id = await createEvent('Antes');
  await publish(id);
  const response = await edit(id, {
    name: 'Depois', startsAt: '2091-02-03T21:15', venue: 'Arena', capacity: '7', price: '0,29',
  });
  assert.equal(response.statusCode, 303);
  assert.equal(response.headers.location, manageUrl(id));

  const row = await readRow(id);
  assert.deepEqual([row.capacity, row.price_cents, row.status], [7, 29, 'published']);
  const manage = (await getPage(app, manageUrl(id), organizerA)).body;
  for (const value of ['Depois', '2091-02-03T21:15', 'Arena', '7', '0,29']) {
    assert.ok(manage.includes(`value="${value}"`), value);
  }
  const showcase = (await getPage(app, '/')).body;
  assert.match(showcase, /Depois<\/a><br>\s+03\/02\/2091, 21:15 - Arena - R\$ 0,29/);
  assert.doesNotMatch(showcase, /Antes/);
});

test('data distante é gravada e relida', async () => {
  const id = await createEvent('Distante');
  assert.equal((await edit(id, { ...valid, startsAt: '9999-12-31T23:59' })).statusCode, 303);
  assert.match((await getPage(app, manageUrl(id), organizerA)).body, /value="9999-12-31T23:59"/);
});

test('rascunho com início no passado não é publicado', async () => {
  const id = await createEvent('Passou');
  await pool.query("UPDATE events SET starts_at = now() - interval '1 minute' WHERE id = $1", [id]);
  const response = await publish(id);
  assert.equal(response.statusCode, 422);
  assert.match(response.body, /início precisa estar no futuro/);
  assert.equal((await readRow(id)).status, 'draft');
});

test('evento cancelado some da vitrine e recusa edição e publicação', async () => {
  const id = await createEvent('Cancelado Aqui');
  await publish(id);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [id]);
  const row = await readRow(id);

  assert.doesNotMatch((await getPage(app, '/')).body, /Cancelado Aqui/);
  assert.equal((await getPage(app, `/eventos/${id}`)).statusCode, 404);

  const manage = await getPage(app, manageUrl(id), organizerA);
  assert.equal(manage.statusCode, 200);
  assert.match(manage.body, /Situação: cancelado/);
  for (const response of [manage, await edit(id, valid), await edit(id, {}), await publish(id)]) {
    if (response !== manage) assert.equal(response.statusCode, 409);
    assert.doesNotMatch(response.body, /\/editar|\/publicar/);
  }
  assert.deepEqual(await readRow(id), row);
});

test('edição e publicação esperam a trava e reconferem o estado', async () => {
  const id = await createEvent('Disputado');
  let finished = 0;
  const requests = await withTransaction(pool, async (client) => {
    assert.equal((await lockEvent(client, id))?.id, id);
    await client.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [id]);
    const pending = [edit(id, { ...valid, name: 'Tarde' }), publish(id)].map((request) =>
      request.finally(() => { finished += 1; }),
    );
    await delay(300);
    assert.equal(finished, 0);
    return { pending };
  });
  for (const response of await Promise.all(requests.pending)) assert.equal(response.statusCode, 409);
  const row = await readRow(id);
  assert.deepEqual([row.name, row.status], ['Disputado', 'cancelled']);
});

test('outro organizador recebe o mesmo 404 de evento inexistente', async () => {
  const id = await createEvent('Segredo de A');
  const row = await readRow(id);
  assert.doesNotMatch((await getPage(app, '/organizador', organizerB)).body, /Segredo de A/);

  const missing = 'evt_inexistente';
  const attempts = [
    (target: string) => getPage(app, manageUrl(target), organizerB),
    (target: string) => edit(target, { ...valid, name: 'Invadido' }, organizerB),
    (target: string) => publish(target, organizerB),
  ];
  for (const attempt of attempts) {
    const [foreign, unknown] = [await attempt(id), await attempt(missing)];
    assert.equal(foreign.statusCode, 404);
    assert.equal(unknown.statusCode, 404);
    assert.equal(foreign.body, unknown.body);
  }
  assert.deepEqual(await readRow(id), row);
  assert.equal((await getPage(app, '/eventos/%00', organizerB)).statusCode, 404);
});

test('participante e visitante não acessam a gestão', async () => {
  const id = await createEvent('Restrito');
  const row = await readRow(id);
  const total = await countEvents();
  for (const url of [manageUrl(id), '/organizador/eventos/novo']) {
    const forbidden = await getPage(app, url, participant);
    assert.equal(forbidden.statusCode, 403);
    assert.doesNotMatch(forbidden.body, /Restrito/);
    const anonymous = await getPage(app, url);
    assert.equal(anonymous.statusCode, 302);
    assert.equal(anonymous.headers.location, '/entrar');
  }
  for (const url of [`${manageUrl(id)}/editar`, `${manageUrl(id)}/publicar`, '/organizador/eventos/novo']) {
    assert.equal((await postForm(app, url, valid, participant)).statusCode, 403);
    assert.equal((await postForm(app, url, valid)).statusCode, 302);
  }
  assert.deepEqual(await readRow(id), row);
  assert.equal(await countEvents(), total);
});

test('dados do evento aparecem escapados', async () => {
  const id = await createEvent('<script>alert(1)</script>');
  await publish(id);
  for (const url of ['/', `/eventos/${id}`, manageUrl(id), '/organizador']) {
    const { body } = await getPage(app, url, organizerA);
    assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!body.includes('<script>'));
  }
});

test('outra feature reexibe a gestão com status e mensagem', async () => {
  const id = await createEvent('Reexibido');
  const extended = buildApp({ pool, config });
  extended.post('/organizador/eventos/:id/acao', { onRequest: requireRole('organizer') }, async (request, reply) =>
    sendManagePage(request, reply, pool, await loadOwnedEvent(pool, request), { status: 409, message: 'Resultado & fim' }),
  );
  const response = await postForm(extended, `${manageUrl(id)}/acao`, {}, organizerA);
  assert.equal(response.statusCode, 409);
  assert.equal(response.body.split('Resultado &amp; fim').length, 2);
  assert.match(response.body, /<h1>Reexibido<\/h1>/);
  assert.equal((await postForm(extended, `${manageUrl(id)}/acao`, {}, organizerB)).statusCode, 404);
  await extended.close();
});
