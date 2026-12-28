import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, getPage, login } from './helpers.ts';

const { app } = await createTestApp();

test('visitante em área restrita vai para /entrar', async () => {
  const response = await getPage(app, '/organizador');
  assert.equal(response.statusCode, 302);
  assert.equal(response.headers.location, '/entrar');
});

test('participante recebe 403 e os dois organizadores entram', async () => {
  const forbidden = await getPage(app, '/organizador', await login(app, seedAccounts.participant));
  assert.equal(forbidden.statusCode, 403);
  assert.doesNotMatch(forbidden.body, /Nenhum evento criado/);

  for (const account of [seedAccounts.organizerA, seedAccounts.organizerB]) {
    const allowed = await getPage(app, '/organizador', await login(app, account));
    assert.equal(allowed.statusCode, 200);
    assert.match(allowed.body, /Nenhum evento criado/);
  }
});

test('POST de outra origem é recusado, exceto em /api/', async () => {
  const post = (url: string, origin?: string) =>
    app.inject({ method: 'POST', url, headers: { host: 'localhost:3000', ...(origin && { origin }) } });

  assert.equal((await post('/sair', 'http://malicioso.test')).statusCode, 403);
  assert.equal((await post('/sair', 'http://localhost:4000')).statusCode, 403);
  assert.equal((await post('/sair', 'null')).statusCode, 403);
  assert.equal((await post('/sair', 'http://localhost:3000')).statusCode, 303);
  assert.equal((await post('/sair')).statusCode, 303);
  assert.equal((await post('/api/inexistente', 'http://malicioso.test')).statusCode, 404);
});
