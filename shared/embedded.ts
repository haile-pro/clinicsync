import type { PGliteInterface } from '@electric-sql/pglite';
import type { Database } from '../server/database';

// The embedded SQL adapter works with both the Node and web-worker drivers.
export function embedded(local: Pick<PGliteInterface, 'transaction' | 'close'>): Database {
  return {
    transaction: (work) =>
      local.transaction(async (tx) =>
        work({
          rows: async <T extends object>(sql: string, args?: unknown[]) =>
            (await tx.query<T>(sql, args)).rows,
        }),
      ),
    close: () => local.close(),
  };
}
