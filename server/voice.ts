import { ServiceUnavailableException } from '@nestjs/common';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { amharicParts, utterance, type Call, type Locale } from '../shared/display';

type Job = { resolve: (data: Buffer) => void; reject: (err: Error) => void; timer: NodeJS.Timeout };
function unavailable() {
  return new ServiceUnavailableException('Speech unavailable. Use the on-screen call.');
}

// The voice endpoint is public. Only enable personal recordings when the
// clinic server is bound to this computer.
export function localVoiceDirectory(host = process.env.HOST || '127.0.0.1') {
  return process.env.CLINIC_VOICE !== 'demo' && ['127.0.0.1', '::1', 'localhost'].includes(host)
    ? join(process.cwd(), '.voice', 'amharic')
    : null;
}

// Cache only the small, fixed vocabulary of ticket calls. Concurrent
// requests for the same announcement share a single worker task.
export class Voice {
  constructor(private readonly voiceDirectory: string | null = localVoiceDirectory()) {}
  private cache = new Map<string, Promise<Buffer>>();
  private jobs = new Map<number, Job>();
  private serial = 0;
  private worker?: Worker;
  private stop() {
    const old = this.worker;
    this.worker = undefined;
    if (old) void old.terminate();
    for (const pending of this.jobs.values()) {
      clearTimeout(pending.timer);
      pending.reject(unavailable());
    }
    this.jobs.clear();
  }
  onModuleDestroy() {
    this.stop();
  }
  private start() {
    const worker = new Worker(join(__dirname, 'speech-worker.mjs'), {
      workerData: { voiceDirectory: this.voiceDirectory },
    });
    this.worker = worker;
    worker.on('message', ({ id, bytes }: { id: number; bytes?: Uint8Array }) => {
      const job = this.jobs.get(id);
      if (!job) return;
      this.jobs.delete(id);
      clearTimeout(job.timer);
      if (bytes) job.resolve(Buffer.from(bytes));
      else job.reject(unavailable());
    });
    worker.on('error', () => {
      if (worker === this.worker) this.stop();
    });
    worker.on('exit', () => {
      if (worker === this.worker) this.stop();
    });
    return worker;
  }
  render(call: Call, locale: Locale): Promise<Buffer> {
    const key = locale + '-' + call.number + '-' + call.room;
    const cached = this.cache.get(key);
    if (cached) return cached;
    if (this.jobs.size >= 16) return Promise.reject(unavailable());
    const promise = new Promise<Buffer>((resolve, reject) => {
      const worker = this.worker ?? this.start();
      const id = ++this.serial;
      const timer = setTimeout(() => this.stop(), 8000);
      this.jobs.set(id, { resolve, reject, timer });
      worker.postMessage(
        locale === 'am'
          ? { id, locale, parts: amharicParts(call).map((part) => part.clip) }
          : { id, locale, text: utterance(call, 'en') },
      );
    });
    if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, promise);
    promise.catch(() => {
      if (this.cache.get(key) === promise) this.cache.delete(key);
    });
    return promise;
  }
}
