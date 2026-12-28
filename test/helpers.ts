import { after } from 'node:test';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { createPool } from '../src/db.ts';
import { createEvent, findEvent, type Event, type EventStatus } from '../src/features/events/events.ts';
import { processDuePayments } from '../src/features/tickets/gateway.ts';
import { findTicket, purchaseTicket, type Ticket, type TicketChannel, type TicketStatus } from '../src/features/tickets/tickets.ts';
import { newId } from '../src/ids.ts';
import { migrate } from '../src/migrate.ts';
import { seed, seedAccounts } from '../src/seed.ts';

export type TestApp = { app: FastifyInstance; pool: Pool; config: Config };

/**
 * Cria um banco exclusivo, migrado e com a seed, e monta a aplicação sobre ele.
 * Chame uma vez no topo do arquivo de teste; o encerramento é automático.
 */
export async function createTestApp(overrides: Partial<Config> = {}): Promise<TestApp> {
  const base = loadConfig();
  const database = newId('test');
  const admin = createPool(base.databaseUrl, { max: 1 });
  await admin.query(`CREATE DATABASE ${database}`);
  await admin.end();

  const url = new URL(base.databaseUrl);
  url.pathname = `/${database}`;
  const config: Config = { ...base, databaseUrl: url.href, ...overrides };
  const pool = createPool(config.databaseUrl, { allowExitOnIdle: true });
  await migrate(pool);
  await seed(pool);

  const app = buildApp({ pool, config });
  after(async () => {
    await app.close();
    await pool.end();
  });
  return { app, pool, config };
}

/** Envia um formulário como o navegador faria. */
export function postForm(
  app: FastifyInstance,
  url: string,
  fields: Record<string, string> = {},
  cookie?: string,
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie && { cookie }) },
    payload: new URLSearchParams(fields).toString(),
  });
}

export function getPage(app: FastifyInstance, url: string, cookie?: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
}

/** Extrai o cookie de sessão de uma resposta, pronto para o cabeçalho `cookie`. */
export function sessionCookie(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find((item) => item.name === 'catraca_session');
  if (!cookie?.value) throw new Error(`Resposta ${response.statusCode} sem cookie de sessão`);
  return `${cookie.name}=${cookie.value}`;
}

/** Entra com a conta e devolve o cookie. Use com `seedAccounts`. */
export async function login(
  app: FastifyInstance,
  account: { email: string; password: string },
): Promise<string> {
  return sessionCookie(await postForm(app, '/entrar', { email: account.email, password: account.password }));
}

/** Cadastra um participante novo e devolve o cookie. */
export async function signup(app: FastifyInstance, name = 'Participante'): Promise<string> {
  const email = `${newId('p')}@catraca.test`;
  return sessionCookie(await postForm(app, '/cadastro', { name, email, password: 'senha-de-teste' }));
}

/** Cartões do gateway simulado, pelo resultado e prazo. */
export const cards = {
  approved: '4111111111110001',
  declined: '4111111111110002',
  slowApproved: '4111111111110003',
  slowDeclined: '4111111111110004',
  other: '4111111111119999',
};

async function userIdByEmail(pool: Pool, email: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  if (!rows[0]) throw new Error(`Conta inexistente: ${email}`);
  return rows[0].id;
}

/** Cria um evento direto no banco: publicado, do organizador A, com lotação 10 e preço de R$ 100,00. */
export async function createTestEvent(
  pool: Pool,
  options: {
    name?: string; capacity?: number; priceCents?: number; status?: EventStatus; startsAt?: Date; organizerEmail?: string;
  } = {},
): Promise<Event> {
  const organizerId = await userIdByEmail(pool, options.organizerEmail ?? seedAccounts.organizerA.email);
  const id = await createEvent(pool, organizerId, {
    name: options.name ?? 'Evento de teste',
    startsAt: options.startsAt ?? new Date('2090-01-31T23:00:00Z'),
    venue: 'Teatro Azul',
    capacity: options.capacity ?? 10,
    priceCents: options.priceCents ?? 10000,
  });
  await pool.query('UPDATE events SET status = $2 WHERE id = $1', [id, options.status ?? 'published']);
  return (await findEvent(pool, id))!;
}

/**
 * Faz o gateway responder agora, sem esperar o prazo: a um ingresso ou a todos os pendentes.
 * Nos testes o worker não roda, a menos que a aplicação chame `listen`.
 */
export async function settlePayments(pool: Pool, ticketId?: string): Promise<void> {
  await pool.query(
    "UPDATE payments SET due_at = now() - interval '1 minute' WHERE processed_at IS NULL AND ($1::text IS NULL OR ticket_id = $1)",
    [ticketId ?? null],
  );
  await processDuePayments(pool);
}

/**
 * Compra um ingresso em evento publicado e o leva ao status pedido (padrão: confirmado).
 * No canal `web`, `buyerEmail` precisa ser de uma conta; o padrão é a participante da seed.
 * Para evento cancelado, crie os ingressos antes de cancelar.
 */
export async function createTestTicket(
  { pool, config }: Pick<TestApp, 'pool' | 'config'>,
  eventId: string,
  options: { status?: TicketStatus; channel?: TicketChannel; buyerEmail?: string; checkedIn?: boolean } = {},
): Promise<Ticket> {
  const { status = 'confirmed', channel = 'web', buyerEmail = seedAccounts.participant.email } = options;
  const purchase = await purchaseTicket({ pool, config }, {
    eventId,
    buyer: { userId: channel === 'web' ? await userIdByEmail(pool, buyerEmail) : null, email: buyerEmail },
    channel,
    cardNumber: status === 'declined' ? cards.declined : cards.approved,
  });
  if (purchase.result !== 'ok') throw new Error(`Compra recusada: ${purchase.result}`);
  const { id } = purchase.ticket;

  if (status === 'confirmed' || status === 'declined' || status === 'refunded') await settlePayments(pool, id);
  if (status === 'refunded' || status === 'cancelled') {
    await pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);
  }
  if (options.checkedIn) await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [id]);
  return (await findTicket(pool, id))!;
}
