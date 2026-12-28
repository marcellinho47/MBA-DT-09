import { setTimeout as delay } from 'node:timers/promises';
import type { Pool } from 'pg';
import { withTransaction } from '../../db.ts';

export type PaymentOutcome = 'approved' | 'declined';

const pollIntervalMs = 250;
const lanes = 4;

/** Exatamente 16 dígitos, como texto. */
export function isValidCardNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{16}$/.test(value);
}

/**
 * Resultado e prazo, em segundos, que o gateway simulado dá ao cartão. O prazo fica abaixo
 * do máximo do contrato (5 s e 40 s) para sobrar tempo de processar. O sorteio também evita as
 * bordas do intervalo: o relógio da VM do Docker Desktop pode adiantar e recuar cerca de 1 s.
 */
export function simulateGateway(cardNumber: string): { outcome: PaymentOutcome; delaySeconds: number } {
  const suffix = cardNumber.slice(-4);
  const slow = suffix === '0003' || suffix === '0004';
  return {
    outcome: suffix === '0001' || suffix === '0003' ? 'approved' : 'declined',
    delaySeconds: slow ? 31.5 + Math.random() * 5.5 : 2.2 + Math.random(),
  };
}

/**
 * Processa um pagamento vencido em transação própria. Um por vez, para nunca segurar a trava
 * de mais de um ingresso: o cancelamento do evento trava vários.
 */
async function processNextPayment(pool: Pool): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ ticketId: string; outcome: PaymentOutcome }>(
      `SELECT ticket_id AS "ticketId", outcome FROM payments
       WHERE processed_at IS NULL AND due_at <= now()
       ORDER BY due_at LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    const payment = rows[0];
    if (!payment) return false;
    await client.query(`UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'`, [
      payment.ticketId,
      payment.outcome === 'approved' ? 'confirmed' : 'declined',
    ]);
    await client.query('UPDATE payments SET processed_at = clock_timestamp() WHERE ticket_id = $1', [payment.ticketId]);
    return true;
  });
}

/** Processa todos os pagamentos vencidos, em algumas filas paralelas, e devolve quantos foram. */
export async function processDuePayments(pool: Pool): Promise<number> {
  let processed = 0;
  const drain = async () => {
    while (await processNextPayment(pool)) processed += 1;
  };
  const results = await Promise.allSettled(Array.from({ length: lanes }, drain));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
  return processed;
}

/** Inicia o worker. A função devolvida o encerra e espera o ciclo atual terminar. */
export function startGatewayWorker(pool: Pool, onError: (error: unknown) => void): () => Promise<void> {
  const stopping = new AbortController();
  const { signal } = stopping;
  const running = (async () => {
    while (!signal.aborted) {
      await processDuePayments(pool).catch(onError);
      await delay(pollIntervalMs, undefined, { signal }).catch(() => undefined);
    }
  })();
  return () => {
    stopping.abort();
    return running;
  };
}
