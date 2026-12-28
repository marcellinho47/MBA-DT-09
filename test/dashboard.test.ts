import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toDateTimeInput } from '../src/features/events/format.ts';
import { seedAccounts } from '../src/seed.ts';
import { createTestApp, createTestEvent, createTestTicket, getPage, login, postForm } from './helpers.ts';

const testApp = await createTestApp();
const { app, pool } = testApp;
const organizer = await login(app, seedAccounts.organizerA);

const manageUrl = (id: string) => `/organizador/eventos/${id}`;

/** Lê os seis números, na ordem dos rótulos do PRD. */
async function dashboard(eventId: string): Promise<string[]> {
  const { body } = await getPage(app, manageUrl(eventId), organizer);
  return ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados'].map((label) => {
    const found = [...body.matchAll(new RegExp(`<li>${label}: ([^<]*)</li>`, 'g'))];
    assert.equal(found.length, 1, label);
    return found[0]![1]!;
  });
}

test('evento sem ingressos, em rascunho ou publicado, mostra zeros e a lotação livre', async () => {
  for (const status of ['draft', 'published'] as const) {
    const event = await createTestEvent(pool, { capacity: 7, status });
    assert.deepEqual(await dashboard(event.id), ['0', '0', '0', '7', 'R$ 0,00', '0']);
  }
});

test('receita soma o preço de cada compra, e o cancelamento zera tudo menos os estornados', async () => {
  const event = await createTestEvent(pool, { capacity: 3, priceCents: 10000 });
  await createTestTicket(testApp, event.id, { checkedIn: true });
  await createTestTicket(testApp, event.id, { channel: 'partner', buyerEmail: 'fora@parceiro.test' });
  const edit = { name: 'Preço', startsAt: toDateTimeInput(event.startsAt), venue: 'Teatro', capacity: '3', price: '150,00' };
  assert.equal((await postForm(app, `${manageUrl(event.id)}/editar`, edit, organizer)).statusCode, 303);
  await createTestTicket(testApp, event.id);
  assert.deepEqual(await dashboard(event.id), ['3', '0', '1', '0', 'R$ 350,00', '0']);

  assert.equal((await postForm(app, `${manageUrl(event.id)}/cancelar`, {}, organizer)).statusCode, 200);
  assert.deepEqual(await dashboard(event.id), ['0', '0', '0', '0', 'R$ 0,00', '3']);
});

test('pendente ocupa vaga sem gerar receita; recusado não entra em nada; outro evento não interfere', async () => {
  const event = await createTestEvent(pool, { capacity: 5 });
  await createTestTicket(testApp, (await createTestEvent(pool)).id);
  await createTestTicket(testApp, event.id, { status: 'pending' });
  await createTestTicket(testApp, event.id, { status: 'declined' });
  assert.deepEqual(await dashboard(event.id), ['0', '1', '0', '4', 'R$ 0,00', '0']);
});

test('receita acima de 32 bits é somada e formatada sem perda', async () => {
  const event = await createTestEvent(pool, { priceCents: 2_147_483_647 });
  for (let i = 0; i < 3; i += 1) await createTestTicket(testApp, event.id);
  assert.equal((await dashboard(event.id))[4], 'R$ 64.424.509,41');
});
