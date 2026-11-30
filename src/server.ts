import { app } from './app';
import { pool } from './config/db';
import { env } from './config/env';

async function start(): Promise<void> {
  try {
    await pool.query('SELECT 1');
  } catch {
    console.error('Could not connect to PostgreSQL. Check DATABASE_URL, network access, and the TLS certificate.');
    await pool.end();
    process.exitCode = 1;
    return;
  }

  const server = app.listen(env.PORT, '0.0.0.0');
  server.once('listening', () => console.log(`EventHive listening on port ${env.PORT}`));
  server.once('error', async (error: NodeJS.ErrnoException) => {
    console.error(`Could not start HTTP server on port ${env.PORT}: ${error.code ?? 'unknown error'}`);
    await pool.end();
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => { void pool.end(); }));
  }
}

void start();
