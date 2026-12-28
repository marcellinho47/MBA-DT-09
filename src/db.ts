import pg from 'pg';
import type { ClientBase, Pool, PoolClient, PoolConfig } from 'pg';

/** Pool ou client de uma transação: aceite este tipo em funções que só consultam. */
export type Db = Pick<ClientBase, 'query'>;

export function createPool(connectionString: string, options: PoolConfig = {}): Pool {
  const pool = new pg.Pool({ connectionString, ...options });
  // Sem estes ouvintes, uma conexão perdida derrubaria o processo.
  pool.on('error', (error) => console.error('Conexão ociosa perdida:', error.message));
  pool.on('connect', (client) => {
    client.on('error', (error) => console.error('Conexão perdida:', error.message));
  });
  return pool;
}

export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
