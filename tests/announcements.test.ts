import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amharicParts, freshCalls, utterance, type Board, type Call } from '../shared/display';
import { Voice, localVoiceDirectory } from '../server/voice';

const first: Call = { room: 'room4', number: 9, revision: 20 };
const newer: Call = { room: 'room1', number: 1256, revision: 22 };
const board: Board = { calls: [newer, first], waiting: [], total: 0, revision: 24 };

test('speech preserves leading zeroes, every digit and room in both languages', () => {
  assert.equal(utterance(first, 'am'), 'ተራ ቁጥር ኤ፣ ዜሮ፣ ዜሮ፣ ዘጠኝ። አሁን እባክዎ ወደ ክፍል ቁጥር አራት ይሂዱ።');
  assert.deepEqual(
    amharicParts({ ...newer, number: 28 }).map((part) => part.text),
    ['ተራ ቁጥር ኤ', 'ዜሮ', 'ሁለት', 'ስምንት', 'አሁን እባክዎ ወደ ክፍል ቁጥር አንድ ይሂዱ'],
  );
  assert.deepEqual(
    amharicParts({ ...first, number: 1023456789 })
      .slice(1, -1)
      .map((part) => part.text),
    ['አንድ', 'ዜሮ', 'ሁለት', 'ሶስት', 'አራት', 'አምስት', 'ስድስት', 'ሰባት', 'ስምንት', 'ዘጠኝ'],
  );
  assert.equal(utterance(first, 'en'), 'Ticket A, zero, zero, nine. Please go to room four.');
  assert.equal(utterance(newer, 'en'), 'Ticket A, one, two, five, six. Please go to room one.');
});
test('no historic or duplicate playback, rapid calls are announced in commit order', () => {
  assert.deepEqual(freshCalls(null, board), []);
  assert.deepEqual(freshCalls(19, board), [first, newer]);
  assert.deepEqual(freshCalls(20, board), [newer]);
  assert.deepEqual(freshCalls(24, board), []);
});
test('runtime synthesizes both locales with non-silent distinct PCM audio and shares concurrent work', async () => {
  const speech = new Voice();
  try {
    const render = speech.render(first, 'am');
    assert.equal(speech.render(first, 'am'), render);
    const [am, en] = await Promise.all([render, speech.render(first, 'en')]);
    for (const clip of [am, en]) {
      assert.equal(clip.toString('ascii', 0, 4), 'RIFF');
      assert.equal(clip.toString('ascii', 8, 12), 'WAVE');
      assert.equal(clip.readUInt32LE(40), clip.length - 44);
      const seconds = (clip.length - 44) / clip.readUInt32LE(28);
      assert.ok(seconds > 2 && seconds < 16);
      const samples = new Int16Array(clip.buffer, clip.byteOffset + 44, (clip.length - 44) / 2);
      assert.ok(samples.filter((x) => Math.abs(x) > 250).length > samples.length / 15);
    }
    assert.notDeepEqual(am, en);
    assert.equal(await speech.render(first, 'am'), am);
  } finally {
    speech.onModuleDestroy();
  }
});
test('Amharic audio preserves all ten digits in order, repeated zeros and all four room instructions', async () => {
  const { readFileSync } = await import('node:fs');
  const speech = new Voice(null);
  const bank = new Map<string, Buffer>();
  for (const key of [
    'ticket',
    ...Array.from({ length: 10 }, (_, i) => 'digit-' + i),
    'room1',
    'room2',
    'room3',
    'room4',
  ]) {
    const wav = readFileSync('server/amharic/' + key + '.wav');
    assert.equal(wav.readUInt32LE(24), 16000, key);
    assert.equal(wav.readUInt16LE(22), 1, key);
    assert.equal(wav.readUInt16LE(34), 16, key);
    const pcm = wav.subarray(44);
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const seconds = samples.length / 16000;
    assert.ok(seconds >= 0.18 && seconds < 7, key + ' has implausible duration');
    assert.ok(
      samples.some((s) => Math.abs(s) > 4000),
      key + ' is too quiet',
    );
    assert.ok(!samples.some((s) => Math.abs(s) > 32500), key + ' may clip');
    for (const [other, data] of bank) assert.ok(!pcm.equals(data), key + ' duplicates ' + other);
    bank.set(key, pcm);
  }
  try {
    const cases = [
      { number: 28, digits: '028', room: 'room1' },
      { number: 9, digits: '009', room: 'room2' },
      { number: 111, digits: '111', room: 'room3' },
      { number: 1023456789, digits: '1023456789', room: 'room4' },
    ] as const;
    const calls = await Promise.all(cases.map((c) => speech.render({ ...c, revision: 4 }, 'am')));
    for (const [index, clip] of calls.entries()) {
      const { digits, room } = cases[index];
      assert.equal(clip.readUInt32LE(24), 16000);
      const pcm = clip.subarray(44);
      assert.ok(pcm.subarray(0, bank.get('ticket')!.length).equals(bank.get('ticket')!));
      let offset = bank.get('ticket')!.length;
      const parts = [...Array.from(digits, (d) => 'digit-' + d), room];
      for (const part of parts) {
        const prompt = bank.get(part)!;
        const start = pcm.indexOf(prompt, offset);
        const gap = (start - offset) / 32;
        assert.ok(gap >= (part === room ? 400 : 100) && gap <= 800, part + ' spacing ' + gap + ' ms');
        assert.ok(
          pcm.subarray(offset, start).every((x) => x === 0),
          'unexpected sound in pause',
        );
        offset = start + prompt.length;
      }
      assert.equal(offset, pcm.length);
    }
  } finally {
    speech.onModuleDestroy();
  }
});
test('only loopback servers select private recordings by default', () => {
  for (const host of ['127.0.0.1', '::1', 'localhost']) assert.ok(localVoiceDirectory(host));
  for (const host of ['0.0.0.0', '::', '192.168.0.10', 'clinic.example'])
    assert.equal(localVoiceDirectory(host), null);
});

test('a complete local pack replaces the demo voice and a corrupt pack falls back as a unit', async (t) => {
  const { mkdtempSync, copyFileSync, readFileSync, writeFileSync, readdirSync, rmSync } =
    await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'clinicsync-prompts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bundled = join(process.cwd(), 'server', 'amharic');
  for (const name of readdirSync(bundled).filter((n) => n.endsWith('.wav'))) {
    copyFileSync(join(bundled, name), join(dir, name));
  }
  // Swap one prompt in this test fixture so the selected pack is observable.
  const replacement = readFileSync(join(bundled, 'digit-8.wav'));
  writeFileSync(join(dir, 'ticket.wav'), replacement);
  async function call(directory: string | null) {
    const voice = new Voice(directory);
    try {
      return await voice.render(first, 'am');
    } finally {
      voice.onModuleDestroy();
    }
  }
  const standard = await call(null);
  const local = await call(dir);
  assert.ok(!local.equals(standard));
  assert.ok(local.subarray(44, replacement.length).equals(replacement.subarray(44)));
  // The bad file isn't part of A-009. It must still disable the custom pack.
  writeFileSync(join(dir, 'room2.wav'), 'wrong format');
  assert.ok((await call(dir)).equals(standard));
});
