import { after } from 'node:test';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { createPool } from '../src/db.ts';
import { newId } from '../src/ids.ts';
import { migrate } from '../src/migrate.ts';
import { seed } from '../src/seed.ts';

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
