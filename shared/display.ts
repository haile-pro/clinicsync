export type Room = 'room1' | 'room2' | 'room3' | 'room4';
export interface Call {
  number: number;
  room: Room;
  revision: number;
}
export interface Board {
  revision: number;
  calls: Call[];
  waiting: number[];
  total: number;
}

export const languages = ['both', 'am', 'en'] as const;
export type Language = (typeof languages)[number];
export type Locale = Exclude<Language, 'both'>;
const amharicDigits = ['ዜሮ', 'አንድ', 'ሁለት', 'ሶስት', 'አራት', 'አምስት', 'ስድስት', 'ሰባት', 'ስምንት', 'ዘጠኝ'];
const englishDigits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function ticketDigits(call: Call) {
  return Array.from(String(call.number).padStart(3, '0'), Number);
}

// Treat the ticket as a serial number. Even repeated zeros need separate beats.
export function amharicParts(call: Call) {
  const room = amharicDigits[Number(call.room.slice(-1))];
  return [
    { clip: 'ticket', text: 'ተራ ቁጥር ኤ' },
    ...ticketDigits(call).map((digit) => ({ clip: 'digit-' + digit, text: amharicDigits[digit] })),
    { clip: call.room, text: 'አሁን እባክዎ ወደ ክፍል ቁጥር ' + room + ' ይሂዱ' },
  ];
}

export function utterance(call: Call, locale: Locale) {
  if (locale === 'am') {
    const parts = amharicParts(call).map((part) => part.text);
    return parts.slice(0, -1).join('፣ ') + '። ' + parts.at(-1) + '።';
  }
  const room = englishDigits[Number(call.room.slice(-1))];
  const serial = ticketDigits(call)
    .map((digit) => englishDigits[digit])
    .join(', ');
  return 'Ticket A, ' + serial + '. Please go to room ' + room + '.';
}

// Never broadcast the backlog on first connection or after a network gap.
export function freshCalls(previous: number | null, board: Board): Call[] {
  return previous === null
    ? []
    : board.calls.filter((c) => c.revision > previous).sort((a, b) => a.revision - b.revision);
}
