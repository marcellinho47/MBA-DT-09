import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, createTestEvent, getPage, login, postForm } from './helpers.ts';

const { app, pool } = await createTestApp();
const organizer = await login(app, seedAccounts.organizerA);
const other = await login(app, seedAccounts.organizerB);
const participant = await login(app, seedAccounts.participant);
const event = await createTestEvent(pool, { name: 'Evento reservado', status: 'published' });
const manageUrl = `/organizador/eventos/${event.id}`;

test('endereço de ação aberto direto leva à página de gestão', async () => {
  for (const action of ['editar', 'publicar', 'cancelar', 'check-in']) {
    const response = await getPage(app, `${manageUrl}/${action}`, organizer);
    assert.equal(response.statusCode, 302, action);
    assert.equal(response.headers.location, manageUrl, action);
  }
  const purchase = await getPage(app, `/eventos/${event.id}/comprar`);
  assert.equal(purchase.statusCode, 302);
  assert.equal(purchase.headers.location, `/eventos/${event.id}`);
});

test('endereço de ação não dá acesso a quem não é dono', async () => {
  assert.equal((await getPage(app, `${manageUrl}/check-in`)).headers.location, '/entrar');
  const denied = await getPage(app, `${manageUrl}/check-in`, participant);
  assert.equal(denied.statusCode, 403);
  const redirected = await getPage(app, `${manageUrl}/check-in`, other);
  const page = await getPage(app, String(redirected.headers.location), other);
  assert.equal(page.statusCode, 404);
  assert.ok(!page.body.includes(event.name));
});

test('resposta a um envio restaura o endereço da página; abrir a página não precisa', async () => {
  const script = (url: string) => `<script>history.replaceState(null, "", "${url}")</script>`;
  const checkin = await postForm(app, `${manageUrl}/check-in`, { code: 'ZZZZZZZZ' }, organizer);
  assert.ok(checkin.body.includes(script(manageUrl)));
  const purchase = await postForm(app, `/eventos/${event.id}/comprar`, { cardNumber: '123' }, participant);
  assert.ok(purchase.body.includes(script(`/eventos/${event.id}`)));
  assert.ok(!(await getPage(app, manageUrl, organizer)).body.includes('replaceState'));
});
