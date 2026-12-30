import { PGlite } from '@electric-sql/pglite';
import { Queue } from '../../server/queue';
import { embedded } from '../../shared/embedded';
import { worker } from '@electric-sql/pglite/worker';

// Tabs sharing this origin elect one writer. No connection string or
// server credential is part of the public bundle.
void worker({
  init: async () => {
    const db = new PGlite('idb://clinicsync-showcase-v1');
    await db.waitReady;
    // Seed next to the engine once, without hundreds of cross-tab SQL calls.
    await new Queue(embedded(db)).init(true);
    return db;
  },
});
