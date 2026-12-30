// Only validated ticket numbers and rooms reach this worker. No arbitrary
// speech text or request paths are accepted from the public display.
import { parentPort, workerData } from 'node:worker_threads';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import create from '@echogarden/espeak-ng-emscripten';

const amRate = 16000;
const names = [
  'ticket',
  ...Array.from({ length: 10 }, (_, i) => 'digit-' + i),
  'room1',
  'room2',
  'room3',
  'room4',
];
let bank;

function readPrompt(path) {
  const wav = readFileSync(path);
  // All prompts use a canonical 44-byte header. Refuse a mismatched
  // replacement rather than playing it at the wrong speed or reading metadata.
  if (
    wav.length <= 44 ||
    wav.length > 44 + amRate * 2 * 7 ||
    wav.length % 2 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    wav.readUInt32LE(16) !== 16 ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt32LE(24) !== amRate ||
    wav.readUInt16LE(34) !== 16 ||
    wav.toString('ascii', 36, 40) !== 'data' ||
    wav.readUInt32LE(40) !== wav.length - 44
  )
    throw new Error('Invalid prompt format');
  return wav.subarray(44);
}

function readBank(directory) {
  return new Map(names.map((name) => [name, readPrompt(join(directory, name + '.wav'))]));
}

// Switch only as a complete set. Missing or invalid clips should never
// result in a different speaker halfway through a ticket number.
function loadBank() {
  const directory = workerData?.voiceDirectory;
  if (directory && existsSync(directory)) {
    try {
      return readBank(directory);
    } catch {
      console.warn('Incomplete or invalid local Amharic voice pack. Using the bundled voice.');
    }
  }
  return readBank(fileURLToPath(new URL('./amharic/', import.meta.url)));
}

function amharic(parts) {
  bank ??= loadBank();
  const chunks = [];
  for (const [i, part] of parts.entries()) {
    if (i) {
      // Give the listener a longer pause to switch from ticket to destination.
      const ms = i === parts.length - 1 ? 500 : i === 1 ? 230 : 140;
      chunks.push(Buffer.alloc((amRate * 2 * ms) / 1000));
    }
    const pcm = bank.get(part);
    if (!pcm) throw new Error('Unknown Amharic prompt');
    chunks.push(pcm);
  }
  return wave(Buffer.concat(chunks), amRate);
}

let englishVoice;
async function english(text) {
  englishVoice ??= create().then((engine) => new engine.eSpeakNGWorker());
  const voice = await englishVoice;
  if (voice.set_voice('en-us', '') !== 0) throw new Error('Voice unavailable');
  voice.set_rate(154);
  const chunks = [];
  voice.synthesize(text, (pcm) => {
    if (pcm.length) chunks.push(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
    return false;
  });
  if (!chunks.length) throw new Error('Empty speech');
  return wave(Buffer.concat(chunks), voice.get_samplerate());
}

function wave(samples, rate) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(2 * rate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

parentPort.on('message', async ({ id, locale, text, parts }) => {
  try {
    const bytes = locale === 'am' ? amharic(parts) : await english(text);
    parentPort.postMessage({ id, bytes });
  } catch {
    parentPort.postMessage({ id });
  }
});
