import { readFile } from 'node:fs/promises';
import pg from 'pg';

export async function createPool(connectionString) {
  const pool = new pg.Pool({ connectionString });
  // Without a listener, an error on an idle connection would crash the process.
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));

  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  return pool;
}
