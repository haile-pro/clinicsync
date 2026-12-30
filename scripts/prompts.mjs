import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

const root = 'server/amharic';
const approved = JSON.parse(await readFile(join(root, 'public.json'), 'utf8'));
export async function copyPrompts(destination) {
  await mkdir(destination, { recursive: true });
  for (const [file, expected] of Object.entries(approved)) {
    if (!/^(ticket|digit-\d|room[1-4])\.wav$/.test(file)) throw new Error('Unexpected prompt name.');
    const bytes = await readFile(join(root, file));
    if (createHash('sha256').update(bytes).digest('hex') !== expected)
      throw new Error('Unreviewed audio in the public pack. Keep private recordings in .voice.');
    await writeFile(join(destination, file), bytes);
  }
}
export async function demoPrompts(dir) {
  await copyPrompts(join(dir, 'prompts/am'));
  await writeFile(join(dir, 'prompts/README.md'), await readFile(join(root, 'README.md')));
  // Render the fallback vocabulary at build time. The worker gets no
  // private voice directory and only receives fixed English phrases.
  const worker = new Worker(new URL('../server/speech-worker.mjs', import.meta.url), {
    workerData: { voiceDirectory: null },
  });
  const dest = join(dir, 'prompts/en');
  const digits = 'zero one two three four five six seven eight nine'.split(' ');
  try {
    await mkdir(dest, { recursive: true });
    for (const [id, file] of Object.keys(approved).entries()) {
      const n = Number(file.at(-5));
      const text = file.startsWith('digit')
        ? digits[n]
        : file.startsWith('room')
          ? 'Please go to room ' + digits[n] + '.'
          : 'Ticket A';
      const result = once(worker, 'message', { signal: AbortSignal.timeout(10000) });
      worker.postMessage({ id, locale: 'en', text });
      const [message] = await result;
      if (message.id !== id || !message.bytes) throw new Error('Demo voice build failed');
      await writeFile(join(dest, file), message.bytes);
    }
  } finally {
    await worker.terminate();
  }
}
