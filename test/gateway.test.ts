import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { buildApp } from '../src/app.ts';
import { withTransaction } from '../src/db.ts';
import { lockEvent } from '../src/features/events/events.ts';
import { processDuePayments, simulateGateway } from '../src/features/tickets/gateway.ts';
import { findTicket, purchaseTicket } from '../src/features/tickets/tickets.ts';
import { cards, createTestApp, createTestEvent, createTestTicket } from './helpers.ts';

const testApp = await createTestApp();
const { pool, config } = testApp;

const statusOf = async (id: string) => (await findTicket(pool, id))?.status;
// Bem no passado: o relógio da VM do Docker pode recuar mais de 1 s no meio do teste.
const expire = () => pool.query("UPDATE payments SET due_at = now() - interval '1 minute' WHERE processed_at IS NULL");
const unprocessed = async () =>
  (await pool.query('SELECT count(*)::int AS total FROM payments WHERE processed_at IS NULL')).rows[0].total;

async function waitUntil(condition: () => Promise<boolean>): Promise<void> {
  const limit = Date.now() + 5000;
  while (!(await condition())) {
    assert.ok(Date.now() < limit, 'tempo esgotado');
    await delay(20);
  }
}

test('final do cartão define resultado e prazo, com folga para o processamento', () => {
  const rules: [string, string, number, number][] = [
    [cards.approved, 'approved', 2, 4],
    [cards.declined, 'declined', 2, 4],
    [cards.slowApproved, 'approved', 30, 39],
    [cards.slowDeclined, 'declined', 30, 39],
    [cards.other, 'declined', 2, 4],
  ];
  for (const [card, outcome, min, max] of rules) {
    for (let i = 0; i < 500; i += 1) {
      const reply = simulateGateway(card);
      assert.equal(reply.outcome, outcome);
      assert.ok(reply.delaySeconds >= min && reply.delaySeconds <= max, `${card}: ${reply.delaySeconds}`);
    }
  }
});

test('o prazo conta a partir da venda, mesmo depois de esperar a trava, e respeita a escala', async () => {
  const event = await createTestEvent(pool);
  const input = {
    eventId: event.id, buyer: { userId: null, email: 'a@b.test' }, channel: 'partner' as const, cardNumber: cards.approved,
  };
  const { sale } = await withTransaction(pool, async (client) => {
    await lockEvent(client, event.id);
    const sale = purchaseTicket({ pool, config }, input);
    await delay(500);
    return { sale };
  });
  const halved = purchaseTicket({ pool, config: { ...config, gatewayDelayScale: 0.5 } }, input);
  const waits: number[] = [];
  for (const purchase of [await sale, await halved]) {
    assert.ok(purchase.result === 'ok');
    const { rows } = await pool.query(
      `SELECT extract(epoch FROM p.due_at - t.created_at)::float AS wait
       FROM payments p JOIN tickets t ON t.id = p.ticket_id WHERE t.id = $1`,
      [purchase.ticket.id],
    );
    waits.push(rows[0].wait);
  }
  assert.ok(waits[0]! >= 2 && waits[0]! < 4.1, String(waits[0]));
  assert.ok(waits[1]! >= 1 && waits[1]! < 2.1, String(waits[1]));
  await expire();
  await processDuePayments(pool);
});

test('pagamento só é processado depois do prazo, uma única vez', async () => {
  const event = await createTestEvent(pool);
  const { id } = await createTestTicket(testApp, event.id, { status: 'pending' });
  assert.equal(await processDuePayments(pool), 0);
  assert.equal(await statusOf(id), 'pending');
  await expire();
  assert.equal(await processDuePayments(pool), 1);
  assert.equal(await statusOf(id), 'confirmed');
  assert.equal(await processDuePayments(pool), 0);
});

test('resposta tardia não altera ingresso que deixou de estar pendente', async () => {
  const event = await createTestEvent(pool);
  const { id } = await createTestTicket(testApp, event.id, { status: 'cancelled' });
  await expire();
  assert.equal(await processDuePayments(pool), 1);
  assert.equal(await statusOf(id), 'cancelled');
  assert.equal(await unprocessed(), 0);
});

test('rajada de pagamentos vencidos é drenada em um ciclo, sem repetição entre workers', async () => {
  const event = await createTestEvent(pool, { capacity: 300 });
  await Promise.all(Array.from({ length: 300 }, () => createTestTicket(testApp, event.id, { status: 'pending' })));
  await expire();
  const counts = await Promise.all([processDuePayments(pool), processDuePayments(pool)]);
  assert.equal(counts[0]! + counts[1]!, 300);
  assert.equal(await unprocessed(), 0);
});

test('worker e cancelamento de vários ingressos não entram em deadlock', async () => {
  for (let round = 0; round < 10; round += 1) {
    const event = await createTestEvent(pool, { capacity: 40 });
    await Promise.all(Array.from({ length: 40 }, () => createTestTicket(testApp, event.id, { status: 'pending' })));
    await expire();
    // O mesmo que a F06 fará: trava o evento e muda todos os ingressos ativos.
    const cancel = withTransaction(pool, async (client) => {
      await lockEvent(client, event.id);
      await client.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [event.id]);
      await client.query(
        `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
         WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
        [event.id],
      );
    });
    await Promise.all([processDuePayments(pool), cancel]);
    const { rows } = await pool.query('SELECT DISTINCT status FROM tickets WHERE event_id = $1', [event.id]);
    for (const { status } of rows) assert.ok(['refunded', 'cancelled'].includes(status), status);
    assert.equal(await unprocessed(), 0);
  }
});

test('pagamento pendente sobrevive ao reinício, e o worker para com a aplicação', async () => {
  const event = await createTestEvent(pool);
  const first = buildApp({ pool, config });
  await first.listen({ host: '127.0.0.1', port: 0 });
  const { id: interrupted } = await createTestTicket(testApp, event.id, { status: 'pending' });
  await first.close();

  await expire();
  await delay(600);
  assert.equal(await statusOf(interrupted), 'pending');

  const second = buildApp({ pool, config });
  await second.listen({ host: '127.0.0.1', port: 0 });
  await waitUntil(async () => (await statusOf(interrupted)) === 'confirmed');
  await second.close();
});

test('erro em um ciclo não derruba o worker', async () => {
  const event = await createTestEvent(pool);
  const { id } = await createTestTicket(testApp, event.id, { status: 'pending' });
  await expire();
  await pool.query('ALTER TABLE payments RENAME TO payments_away');
  const running = buildApp({ pool, config });
  await running.listen({ host: '127.0.0.1', port: 0 });
  await delay(400);
  await pool.query('ALTER TABLE payments_away RENAME TO payments');
  await waitUntil(async () => (await statusOf(id)) === 'confirmed');
  await running.close();
});
