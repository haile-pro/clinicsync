// Only fixed, packaged demo assets are fetched. No ticket, typed name or
// recording is submitted to a remote speech service.
const clips = new Map<string, Promise<ArrayBuffer>>();
function load(path: string) {
  let data = clips.get(path);
  if (!data) {
    data = fetch('./prompts/' + path + '.wav').then(async (res) => {
      if (!res.ok) throw new Error('Prompt unavailable');
      return res.arrayBuffer();
    });
    clips.set(path, data);
    data.catch(() => clips.delete(path));
  }
  return data;
}
export async function speech(path: string) {
  const match = /^voice\/(am|en)\/([1-9]\d{0,9})\/(room[1-4])$/.exec(path);
  if (!match) throw new Error('Invalid ticket');
  const [, lang, number, room] = match;
  const words = ['ticket', ...Array.from(number.padStart(3, '0'), (d) => 'digit-' + d), room];
  const buffers = await Promise.all(words.map((word) => load(lang + '/' + word)));
  const rate = new DataView(buffers[0]).getUint32(24, true);
  const gaps = buffers.map((_, index) => {
    const ms = index === 0 ? 0 : index === words.length - 1 ? 500 : index === 1 ? 230 : 140;
    return Math.round((ms * rate) / 1000) * 2;
  });
  const size = buffers.reduce((total, buf, i) => total + buf.byteLength - 44 + gaps[i], 44);
  const result = new Uint8Array(size);
  result.set(new Uint8Array(buffers[0], 0, 44));
  const header = new DataView(result.buffer);
  header.setUint32(4, size - 8, true);
  header.setUint32(40, size - 44, true);
  let offset = 44;
  for (const [index, buffer] of buffers.entries()) {
    offset += gaps[index];
    result.set(new Uint8Array(buffer, 44), offset);
    offset += buffer.byteLength - 44;
  }
  return result.buffer;
}
