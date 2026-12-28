import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { withTransaction } from './db.ts';

const directory = new URL('../migrations/', import.meta.url);
const lockKey = 7246001;

/** Aplica, em ordem de nome, os arquivos NNN_nome.sql ainda não registrados. */
export async function migrate(pool: Pool): Promise<void> {
  const files = (await readdir(directory)).filter((name) => /^\d{3}_.+\.sql$/.test(name)).sort();

  await withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));

    for (const name of files) {
      if (applied.has(name)) continue;
      await client.query(await readFile(new URL(name, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
  });
}
