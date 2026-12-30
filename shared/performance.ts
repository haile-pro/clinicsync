export const operations = ['queue', 'commands', 'display', 'voice'] as const;
export type Operation = (typeof operations)[number];
export interface Stats {
  count: number;
  p50: number | null;
  p95: number | null;
  errors: number;
  conflicts: number;
  rejected: number;
}
export interface Report {
  asOf: number;
  uptime: number;
  streams: number;
  rssMiB: number;
  replays: number;
  capped: boolean;
  windowSeconds: number;
  overall: Stats;
  routes: Record<Operation, Stats>;
  trend: Stats[];
}
