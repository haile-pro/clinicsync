import { embedded } from '../shared/embedded';
import { PGlite } from '@electric-sql/pglite';
import { Pool, type PoolClient } from 'pg';

export interface Session {
  rows<T extends object>(sql: string, args?: unknown[]): Promise<T[]>;
}
export interface Database {
  transaction<T>(work: (tx: Session) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function pgSession(client: PoolClient): Session {
  return {
    rows: async <T extends object>(sql: string, args?: unknown[]) =>
      (await client.query<T>(sql, args)).rows,
  };
}

export async function openDatabase(url: string | undefined, localDir: string): Promise<Database> {
  if (url) {
    const pool = new Pool({
      connectionString: url,
      max: 8,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
    });
    pool.on('error', () => console.warn('A database connection closed unexpectedly.'));
    return {
      async transaction(work) {
        const client = await pool.connect();
        let discard = false;
        try {
          await client.query('BEGIN');
          const result = await work(pgSession(client));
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
      },
      close: () => pool.end(),
    };
  }
  const local = new PGlite(localDir);
  await local.waitReady;
  return embedded(local);
}
