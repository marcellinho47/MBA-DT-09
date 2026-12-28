import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, getPage, login, postForm, sessionCookie, signup } from './helpers.ts';

const { app, pool } = await createTestApp();

async function findUsers(email: string): Promise<{ role: string; password_hash: string }[]> {
  return (await pool.query('SELECT role, password_hash FROM users WHERE email = $1', [email])).rows;
}

test('cadastro cria participante, entra, sai e entra de novo', async () => {
  const account = { email: 'bia@catraca.test', password: 'senha-da-bia' };
  const created = await postForm(app, '/cadastro', { name: 'Bia', ...account, role: 'organizer' });
  assert.equal(created.statusCode, 303);
  assert.match(String(created.headers['set-cookie']), /HttpOnly; SameSite=Lax/);
  assert.match(String(created.headers['set-cookie']), /Path=\//);

  const cookie = sessionCookie(created);
  assert.match((await getPage(app, '/', cookie)).body, /<span>Bia<\/span>/);

  const [user] = await findUsers(account.email);
  assert.equal(user?.role, 'participant');
  assert.ok(!user?.password_hash.includes(account.password));

  const left = await postForm(app, '/sair', {}, cookie);
  assert.equal(left.statusCode, 303);
  assert.doesNotMatch((await getPage(app, '/', cookie)).body, /Bia/);

  assert.match((await getPage(app, '/', await login(app, account))).body, /<span>Bia<\/span>/);
});

test('e-mail repetido é rejeitado, variando maiúsculas', async () => {
  const response = await postForm(app, '/cadastro', { name: 'Outra', email: ' ANA@Catraca.test ', password: 'outra-senha' });
  assert.equal(response.statusCode, 422);
  assert.match(response.body, /E-mail já cadastrado/);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal((await findUsers('ana@catraca.test')).length, 1);
  await login(app, seedAccounts.participant);
});

test('cadastros simultâneos do mesmo e-mail criam uma conta', async () => {
  const fields = { name: 'Dupla', email: 'dupla@catraca.test', password: 'senha-dupla' };
  const responses = await Promise.all(Array.from({ length: 5 }, () => postForm(app, '/cadastro', fields)));
  assert.deepEqual(responses.map((r) => r.statusCode).sort(), [303, 422, 422, 422, 422]);
  assert.equal((await findUsers(fields.email)).length, 1);
});

test('cadastro inválido responde 422 e mantém os campos, menos a senha', async () => {
  const valid = { name: 'Caio', email: 'caio@catraca.test', password: 'segredo-do-caio' };
  const cases = [
    { fields: { ...valid, name: '  ' }, message: /Informe o nome/ },
    { fields: { ...valid, email: 'caio' }, message: /e-mail válido/ },
    { fields: { ...valid, password: 'curta12' }, message: /mínimo 8 caracteres/ },
  ];
  for (const { fields, message } of cases) {
    const response = await postForm(app, '/cadastro', fields);
    assert.equal(response.statusCode, 422);
    assert.match(response.body, message);
    assert.ok(response.body.includes(`value="${fields.email}"`));
    assert.ok(!response.body.includes(fields.password));
  }
  assert.equal((await postForm(app, '/cadastro')).statusCode, 422);
  assert.equal((await findUsers(valid.email)).length, 0);
});

test('senha errada e e-mail inexistente respondem 401 com a mesma mensagem', async () => {
  const wrongPassword = await postForm(app, '/entrar', { email: 'ana@catraca.test', password: 'errada-123' });
  const unknownEmail = await postForm(app, '/entrar', { email: 'nada@catraca.test', password: 'errada-123' });
  for (const response of [wrongPassword, unknownEmail]) {
    assert.equal(response.statusCode, 401);
    assert.match(response.body, /E-mail ou senha inválidos\./);
    assert.equal(response.headers['set-cookie'], undefined);
  }
  assert.equal(
    wrongPassword.body.replace('ana@catraca.test', ''),
    unknownEmail.body.replace('nada@catraca.test', ''),
  );
});

test('sessão expirada e token desconhecido não autenticam', async () => {
  const cookie = await signup(app, 'Expirada');
  assert.match((await getPage(app, '/', cookie)).body, /Expirada/);
  await pool.query(
    `UPDATE sessions SET expires_at = now() - interval '1 second'
     WHERE user_id = (SELECT id FROM users WHERE name = 'Expirada')`,
  );
  assert.doesNotMatch((await getPage(app, '/', cookie)).body, /Expirada/);
  assert.equal((await getPage(app, '/organizador', 'catraca_session=qualquer')).statusCode, 302);
});

test('nome com HTML aparece escapado', async () => {
  const cookie = await signup(app, '<script>alert(1)</script>');
  const { body } = await getPage(app, '/', cookie);
  assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!body.includes('<script>'));
});
