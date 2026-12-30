import { operations, type Operation, type Stats, type Report } from '../shared/performance';

interface Sample {
  at: number;
  operation: Operation;
  ms: number;
  status: number;
  replay: boolean;
}

export function summarize(samples: Sample[]): Stats {
  const times = samples.map((s) => s.ms).sort((a, b) => a - b);
  const percentile = (fraction: number) =>
    times.length ? Math.round(times[Math.ceil(times.length * fraction) - 1] * 10) / 10 : null;
  return {
    count: times.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    errors: samples.filter((s) => s.status >= 500).length,
    conflicts: samples.filter((s) => s.status === 409).length,
    rejected: samples.filter((s) => s.status >= 400 && s.status < 500 && s.status !== 409).length,
  };
}

const intervalMs = 300_000;
const bins = 20;

// Bounded circular buffer, per API process. Samples exclude bodies, URL
// parameters, identities, SSE connection duration and monitoring requests.
export class Monitor {
  private data: Sample[] = [];
  private cursor = 0;
  private lastDropped = -Infinity;
  streams = 0;
  constructor(private capacity = 10000) {}
  record(operation: Operation, ms: number, status: number, replay = false, at = Date.now()) {
    if (this.data.length === this.capacity) this.lastDropped = this.data[this.cursor].at;
    this.data[this.cursor] = { operation, ms, status, replay, at };
    this.cursor = (this.cursor + 1) % this.capacity;
  }
  report(asOf = Date.now(), runtime?: Pick<Report, 'uptime' | 'rssMiB'>): Report {
    const start = asOf - intervalMs;
    const recent = this.data.filter((s) => s.at > start && s.at <= asOf);
    const groups = Array.from({ length: bins }, () => [] as Sample[]);
    for (const sample of recent)
      groups[Math.ceil(((sample.at - start) * bins) / intervalMs) - 1].push(sample);
    return {
      asOf,
      windowSeconds: intervalMs / 1000,
      uptime: runtime?.uptime ?? Math.floor(process.uptime()),
      rssMiB: runtime?.rssMiB ?? Math.round(process.memoryUsage().rss / 1048576),
      streams: this.streams,
      capped: this.lastDropped > start,
      replays: recent.filter((s) => s.replay).length,
      overall: summarize(recent),
      routes: Object.fromEntries(
        operations.map((op) => [op, summarize(recent.filter((s) => s.operation === op))]),
      ) as Report['routes'],
      trend: groups.map(summarize),
    };
  }
}
