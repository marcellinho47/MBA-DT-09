import { newId } from './ids.ts';
import { hashPassword } from './passwords.ts';
import type { Db } from './db.ts';
import type { Role } from './auth.ts';

export type SeedAccount = { name: string; email: string; password: string; role: Role };

export const seedAccounts = {
  organizerA: { name: 'Organizador A', email: 'orga@catraca.test', password: 'catraca-a', role: 'organizer' },
  organizerB: { name: 'Organizador B', email: 'orgb@catraca.test', password: 'catraca-b', role: 'organizer' },
  participant: { name: 'Ana Participante', email: 'ana@catraca.test', password: 'catraca-p', role: 'participant' },
} as const satisfies Record<string, SeedAccount>;

export async function seed(db: Db): Promise<void> {
  for (const account of Object.values(seedAccounts)) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [newId('usr'), account.name, account.email, await hashPassword(account.password), account.role],
    );
  }
}
