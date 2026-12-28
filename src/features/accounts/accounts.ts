import type { Role } from '../../auth.ts';
import type { Db } from '../../db.ts';
import { newId } from '../../ids.ts';
import { hashPassword, verifyPassword } from '../../passwords.ts';

export type Signup = { name: string; email: string; password: string };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateSignup({ name, email, password }: Signup): string[] {
  const errors: string[] = [];
  if (name === '') errors.push('Informe o nome.');
  if (name.length > 200) errors.push('O nome deve ter no máximo 200 caracteres.');
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Informe um e-mail válido.');
  if (password.length < 8) errors.push('A senha deve ter no mínimo 8 caracteres.');
  return errors;
}

/** Devolve o id da conta criada, ou null se o e-mail já existe. */
export async function createParticipant(db: Db, { name, email, password }: Signup): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, 'participant')
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [newId('usr'), name, email, await hashPassword(password)],
  );
  return rows[0]?.id ?? null;
}

// Verificado quando o e-mail não existe, para o tempo de resposta não revelar contas.
const unknownUserHash = await hashPassword('conta inexistente');

export async function authenticate(
  db: Db,
  email: string,
  password: string,
): Promise<{ id: string; role: Role } | null> {
  const { rows } = await db.query<{ id: string; role: Role; password_hash: string }>(
    'SELECT id, role, password_hash FROM users WHERE email = $1',
    [email],
  );
  const user = rows[0];
  const matches = await verifyPassword(password, user?.password_hash ?? unknownUserHash);
  return user && matches ? { id: user.id, role: user.role } : null;
}
