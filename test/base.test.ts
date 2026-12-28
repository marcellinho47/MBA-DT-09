import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { withTransaction } from '../src/db.ts';
import { html } from '../src/html.ts';
import { newId } from '../src/ids.ts';
import { migrate } from '../src/migrate.ts';
import { seed } from '../src/seed.ts';
import { createTestApp, getPage } from './helpers.ts';

const { app, pool, config } = await createTestApp();

test('health responde 200', async () => {
  assert.equal((await getPage(app, '/health')).statusCode, 200);
});

test('repetir migrações e seed, mesmo em paralelo, não gera erro nem duplicata', async () => {
  const snapshot = async () => (await pool.query('SELECT * FROM users ORDER BY email')).rows;
  const before = await snapshot();
  await Promise.all([migrate(pool), migrate(pool), seed(pool), seed(pool)]);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(
    before.map((user) => [user.email, user.role]),
    [
      ['ana@catraca.test', 'participant'],
      ['orga@catraca.test', 'organizer'],
      ['orgb@catraca.test', 'organizer'],
    ],
  );
});

test('withTransaction confirma no sucesso e desfaz no erro', async () => {
  await pool.query('CREATE TABLE notes (body text)');
  assert.equal(
    await withTransaction(pool, async (client) => {
      await client.query("INSERT INTO notes VALUES ('fica')");
      return 'ok';
    }),
    'ok',
  );
  await assert.rejects(
    withTransaction(pool, async (client) => {
      await client.query("INSERT INTO notes VALUES ('some')");
      throw new Error('desfaz');
    }),
    /desfaz/,
  );
  assert.deepEqual((await pool.query('SELECT body FROM notes')).rows, [{ body: 'fica' }]);
  assert.equal(pool.idleCount, pool.totalCount);
});

test('html escapa valores e compõe trechos', () => {
  const items = ['a&b', `"'`].map((item) => html`<li>${item}</li>`);
  assert.equal(
    html`<ul title="${'<x>'}">${items}${null}${false}${0}</ul>`.toString(),
    '<ul title="&lt;x&gt;"><li>a&amp;b</li><li>&quot;&#39;</li>0</ul>',
  );
});

test('newId usa o prefixo e não repete', () => {
  assert.match(newId('usr'), /^usr_[0-9a-f]{32}$/);
  assert.notEqual(newId('usr'), newId('usr'));
});

test('erro 500 não expõe detalhes e página inexistente responde 404', async () => {
  const broken = buildApp({ pool, config });
  broken.get('/falha', async () => {
    throw new Error('detalhe interno');
  });
  const response = await getPage(broken, '/falha');
  assert.equal(response.statusCode, 500);
  assert.doesNotMatch(response.body, /detalhe interno/);
  assert.equal((await getPage(broken, '/nada')).statusCode, 404);
  await broken.close();
});
