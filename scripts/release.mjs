import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';

const staged = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const approved = JSON.parse(await readFile('server/amharic/public.json', 'utf8'));
assert.equal(Object.keys(approved).length, 15);
const digest = (data) => createHash('sha256').update(data).digest('hex');
const expected = new Set(Object.keys(approved).map((name) => 'server/amharic/' + name));
for (const path of staged) {
  assert(
    !/(^|\/)(?:\.env[^/]*|\.voice|\.models|\.data|node_modules|dist|test-results|playwright-report)(\/|$)|\.(?:onnx|log|key|pem|p12|sql|dump|zip|sqlite|local|mp3|m4a|webm|ogg)$|record\.html$/i.test(
      path,
    ),
    'Local file in source: ' + path,
  );
  assert((await lstat(path)).isFile(), 'No symlinks in release: ' + path);
  if (path.endsWith('.wav')) {
    assert(expected.delete(path), 'Unreviewed audio: ' + path);
    const content = execFileSync('git', ['show', ':' + path]);
    assert.equal(digest(content), approved[path.split('/').pop()], 'Unapproved source prompt');
  }
}
assert.equal(expected.size, 0, 'Missing source audio');
const dir = 'dist/showcase';
const files = (await readdir(dir, { recursive: true })).map((f) => f.replaceAll('\\', '/'));
const prompts = new Set(
  Object.keys(approved).flatMap((name) => ['prompts/am/' + name, 'prompts/en/' + name]),
);
for (const f of files) {
  const path = join(dir, f);
  const info = await lstat(path);
  if (info.isDirectory()) continue;
  assert(info.isFile(), 'Unexpected demo link');
  if (prompts.delete(f)) {
    const content = await readFile(path);
    assert.equal(content.toString('ascii', 0, 4), 'RIFF');
    if (f.startsWith('prompts/am/')) assert.equal(digest(content), approved[f.split('/').pop()]);
    continue;
  }
  assert(
    /^(?:index\.html|display\.html|sw\.js|(?:clinic|light|mark)\.svg|manifest\.webmanifest|prompts\/README\.md|assets\/[\w.-]+\.(?:js|css|woff2)|assets\/pglite-[\w-]+\.(?:data|wasm))$/.test(
      f,
    ),
    'Unreviewed demo asset: ' + f,
  );
}
assert.equal(prompts.size, 0, 'Missing demo audio');
for (const name of ['index.html', 'display.html', 'sw.js']) assert(files.includes(name));
console.log(
  'Checked ' +
    staged.length +
    ' source files, 15 approved source prompts and the static demo with 30 prompt files.',
);
