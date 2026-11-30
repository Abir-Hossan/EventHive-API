import { Pool, type PoolClient } from 'pg';
import { env } from './env';

const databaseUrl = new URL(env.DATABASE_URL);
const sslMode = databaseUrl.searchParams.get('sslmode');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(databaseUrl.hostname);

// pg lets URL SSL options override the SSL object. Set the effective mode explicitly.
for (const key of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
  databaseUrl.searchParams.delete(key);
}
const ssl = local && (sslMode === null || sslMode === 'disable')
  ? false
  : { rejectUnauthorized: true };

export const pool = new Pool({
  connectionString: databaseUrl.toString(),
  ssl,
  connectionTimeoutMillis: 5000,
});
pool.on('error', () => console.error('An idle PostgreSQL connection failed.'));

export async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
