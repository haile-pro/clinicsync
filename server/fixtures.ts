import { type Desk, type Command, services } from '../shared/queue';

// Synthetic, generated once when this demo database is first opened.
const fictional = [
  'Lydia Getachew',
  'Elias Asefa',
  'Selam Yonas',
  'Nati Girma',
  'Betel Daniel',
  'Martha Belay',
  'Naomi Fikru',
  'Aman Kifle',
  'Nardos Haile',
  'Nathan Yared',
  'Ruth Tefera',
  'Tadesse Lema',
  'Hiwot Kebede',
  'Dawit Hailu',
  'Abel Derese',
  'Mimi Lemma',
  'Hana Fasil',
  'Sami Asrat',
  'Eden Mulu',
  'Samuel Bekele',
  'Sara Alemayehu',
  'Henok Abebe',
  'Rahel Tsegaye',
  'Yonas Worku',
  'Kalkidan Girma',
  'Bereket Tadesse',
  'Meron Alemu',
  'Ephrem Kebede',
  'Tigist Bekele',
  'Daniel Tesfaye',
  'Hanna Mengistu',
  'Yohannes Abebe',
  'Selamawit Dereje',
  'Mekdes Tadesse',
  'Abebe Girma',
  'Liya Assefa',
  'Nahom Kassa',
  'Ruth Solomon',
];
export function examples(now: number) {
  const items: { command: Command; at: string }[] = [];
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const add = (command: Command, at: string) => items.push({ command, at });
  const rooms: Desk[] = ['room1', 'room2', 'room3'];
  fictional.forEach((name, i) => {
    const ticket = crypto.randomUUID();
    const minutes = i < 26 ? 180 - i * 5 : [47, 43, 41, 35, 29, 24, 21, 17, 13, 8, 5, 2][i - 26];
    const arrived = ago(minutes);
    const service = services[[0, 1, 0, 3, 2, 1, 3, 0, 2, 0][i % 10]];
    add({ id: ticket, action: 'register', name, station: 'reception', service, arrived }, arrived);
    const station = rooms[i % 3];
    if (i < 28) {
      const called = minutes - (9 + (Math.floor(i / 3) % 4) * 2);
      add({ action: 'claim', id: crypto.randomUUID(), ticket, station, version: 1 }, ago(called));
      if (i < 26)
        add(
          { action: 'complete', ticket, id: crypto.randomUUID(), version: 2, station },
          ago(called - 8),
        );
    }
  });
  return items.sort((a, b) => a.at.localeCompare(b.at));
}
