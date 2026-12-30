import { z } from 'zod';

export const services = ['General medicine', 'Pediatrics', 'Dental care', 'Laboratory'] as const;
export const desks = {
  reception: { name: 'Reception', person: 'Sara Tesfaye', role: 'Front desk' },
  room1: { name: 'Room 1', person: 'Dr. Elias Bekele', role: 'Clinician' },
  room2: { name: 'Room 2', person: 'Dr. Liya Tadesse', role: 'Clinician' },
  room3: { name: 'Room 3', person: 'Dr. Abel Girma', role: 'Clinician' },
  room4: { name: 'Room 4', person: 'Dr. Sara Kifle', role: 'Clinician' },
} as const;
export type Desk = keyof typeof desks;
export type Service = (typeof services)[number];
export type Stage = 'waiting' | 'consulting' | 'completed';

export const patientName = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[\p{L}][\p{L}\p{M} .’'\-]*$/u);
export const deskIds = Object.keys(desks) as Desk[];
const base = { id: z.uuid(), station: z.enum(deskIds) };
export const registration = z.strictObject({
  ...base,
  action: z.literal('register'),
  name: patientName,
  service: z.enum(services),
  arrived: z.iso.datetime(),
});
export const command = z.discriminatedUnion('action', [
  registration,
  z.strictObject({
    ...base,
    action: z.enum(['claim', 'complete', 'return', 'recall']),
    ticket: z.uuid(),
    version: z.int().positive().max(2147483647),
  }),
]);
export type Registration = z.infer<typeof registration>;
export type Command = z.infer<typeof command>;
export type Transition = Exclude<Command, Registration>;
export interface Ticket {
  id: string;
  number: number;
  name: string;
  service: Service;
  arrived: string;
  status: Stage;
  owner: Desk | null;
  version: number;
  called: string | null;
  finished: string | null;
}
export interface Activity {
  revision: number;
  ticket: string;
  action: Command['action'];
  station: Desk;
  at: string;
}
export interface Snapshot {
  generation: string;
  revision: number;
  tickets: Ticket[];
  events: Activity[];
}
export interface Receipt {
  revision: number;
  ticket: string;
  replayed: boolean;
}
export const ticketCode = (n: number) => (n ? 'A-' + String(n).padStart(3, '0') : 'Pending');
export const empty: Snapshot = { generation: '', revision: 0, tickets: [], events: [] };
