import { PGliteWorker } from '@electric-sql/pglite/worker';
import { command } from '../../shared/queue';
import { type Operation, operations } from '../../shared/performance';
import { Queue, QueueConflict } from '../../server/queue';
import { Monitor } from '../../server/performance';
import { embedded } from '../../shared/embedded';
import { speech } from './speech';

const monitor = new Monitor();
const changes = new BroadcastChannel('clinicsync:showcase:changed');
let instance: Promise<Queue> | undefined;
async function open() {
  const worker = new Worker(new URL('./database.worker.ts', import.meta.url), { type: 'module' });
  try {
    const db = await Promise.race([
      PGliteWorker.create(worker, { id: 'clinicsync-showcase-v1' }),
      new Promise<never>((_, reject) => {
        const fail = () => reject(new Error('Browser database unavailable.'));
        worker.addEventListener('error', fail, { once: true });
        AbortSignal.timeout(50000).addEventListener('abort', fail, { once: true });
      }),
    ]);
    return new Queue(embedded(db));
  } catch (error) {
    worker.terminate();
    instance = undefined;
    throw error;
  }
}

// The same SQL and Zod contract run locally. Response objects keep the
// screen code independent of the transport, including status 409 handling.
export async function localRequest(path: string, options?: RequestInit): Promise<Response> {
  if (path === 'performance')
    return Response.json(
      monitor.report(Date.now(), { uptime: Math.floor(performance.now() / 1000), rssMiB: 0 }),
    );
  const operation = path.split('/')[0] as Operation;
  if (!operations.includes(operation)) return new Response(null, { status: 404 });
  const start = performance.now();
  let status = 500;
  let replay = false;
  try {
    if (operation === 'voice') {
      const wav = await speech(path);
      status = 200;
      return new Response(wav, { headers: { 'content-type': 'audio/wav' } });
    }
    const clinic = await (instance ??= open());
    options?.signal?.throwIfAborted();
    if (operation === 'commands') {
      const parsed = command.safeParse(JSON.parse(String(options?.body)));
      if (!parsed.success) {
        status = 400;
        return Response.json({ message: 'Invalid visit or command.' }, { status });
      }
      const receipt = await clinic.execute(parsed.data);
      replay = receipt.replayed;
      if (!replay) changes.postMessage(receipt.revision);
      status = 201;
      return Response.json(receipt, { status });
    }
    const snapshot = operation === 'queue' ? await clinic.read() : await clinic.board();
    status = 200;
    return Response.json(snapshot);
  } catch (error) {
    if (!(error instanceof QueueConflict)) throw error;
    status = 409;
    return Response.json({ message: error.message }, { status });
  } finally {
    monitor.record(operation, performance.now() - start, status, replay);
  }
}
