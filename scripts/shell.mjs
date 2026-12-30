// Hash the complete built shell. An offline navigation must not mix two builds.
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { demoPrompts, copyPrompts } from './prompts.mjs';
const demo = process.argv.includes('--showcase');
const dir = demo ? 'dist/showcase' : 'dist/web';
if (demo) await demoPrompts(dir);
else {
  await copyFile('server/speech-worker.mjs', 'dist/api/server/speech-worker.mjs');
  await copyPrompts('dist/api/server/amharic');
}
const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter(
  (x) => x.isFile() && x.name !== 'sw.js',
);
const hash = createHash('sha256');
const urls = ['./'];
for (const file of files) {
  const path = join(file.parentPath, file.name);
  hash.update(path).update(await readFile(path));
  urls.push('./' + path.replaceAll('\\', '/').slice(dir.length + 1));
}
const worker = await readFile('scripts/worker.js', 'utf8');
const id = hash.update(worker).digest('hex').slice(0, 16);
await writeFile(
  join(dir, 'sw.js'),
  `const CACHE='clinicsync-${id}', ASSETS=${JSON.stringify(urls)};\n` + worker,
);
