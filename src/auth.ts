import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.ts';
import { html } from './html.ts';
import { sendPage } from './layout.ts';

export type Role = 'organizer' | 'participant';
export type User = { id: string; name: string; email: string; role: Role };

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

const cookieName = 'catraca_session';
const cookieAttributes = 'Path=/; HttpOnly; SameSite=Lax';
const sessionSeconds = 7 * 24 * 60 * 60;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function readToken(request: FastifyRequest): string | undefined {
  for (const pair of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = pair.trim().split('=', 2);
    if (name === cookieName && value) return value;
  }
  return undefined;
}

export async function startSession(db: Db, reply: FastifyReply, userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hashToken(token), userId, sessionSeconds],
  );
  reply.header('set-cookie', `${cookieName}=${token}; ${cookieAttributes}; Max-Age=${sessionSeconds}`);
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = readToken(request);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  reply.header('set-cookie', `${cookieName}=; ${cookieAttributes}; Max-Age=0`);
}

/** Preenche `request.user` em toda requisição. */
export function installAuth(app: FastifyInstance, db: Db): void {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    const token = readToken(request);
    if (!token) return;
    const { rows } = await db.query<User>(
      `SELECT u.id, u.name, u.email, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    request.user = rows[0] ?? null;
  });
}

/**
 * Hook `onRequest` que restringe a rota a um papel. Visitante vai para /entrar;
 * papel errado recebe 403. Depois dele, `request.user` nunca é null.
 */
export function requireRole(role: Role) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    if (!request.user) return reply.redirect('/entrar');
    if (request.user.role !== role) {
      return sendPage(request, reply, 'Acesso negado', html`<p>Sua conta não acessa esta página.</p>`, 403);
    }
    return undefined;
  };
}
