import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool } from './db.ts';
import { migrate } from './migrate.ts';
import { seed } from './seed.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl);

await migrate(pool);
await seed(pool);

const app = buildApp({ pool, config, logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
  });
}

await app.listen({ host: '0.0.0.0', port: 3000 });
