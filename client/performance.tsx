import { endpoint, showcase } from './transport';
import { useEffect, useState } from 'react';
import { Metric, Tile } from './widgets';
import {
  Activity,
  Clock3,
  Monitor,
  RefreshCw,
  TriangleAlert,
  ChartColumn,
  Cpu,
  Network,
  Pause,
  Play,
} from 'lucide-react';
import { type Report, operations } from '../shared/performance';
import { time } from './time';
import './performance.css';

const ms = (duration: number | null) => (duration === null ? '—' : duration + ' ms');
const title = {
  queue: 'Queue snapshots',
  display: 'Waiting room',
  voice: 'Local speech',
  commands: 'Visit commands',
};
function Traffic({ report: r }: { report: Report }) {
  const peak = Math.max(1, ...r.trend.map((t) => t.count));
  const span = r.windowSeconds / r.trend.length;
  return (
    <section className="panel traffic">
      <div className="section-top">
        <h2>
          <Tile icon={ChartColumn} tone="green" />
          Request volume
        </h2>
        <span>{span} second intervals</span>
      </div>
      <div
        className="plot"
        role="img"
        aria-label={'Requests per interval, oldest first. ' + r.trend.map((b) => b.count).join(', ')}
      >
        {r.trend.map((bin, i) => {
          const age = span * (r.trend.length - i - 1);
          return (
            <div
              className="bar"
              key={i}
              title={
                age + '–' + (age + span) + 's ago · ' + bin.count + ' requests · p95 ' + ms(bin.p95)
              }
            >
              <b>{bin.count || ''}</b>
              <i
                data-active={bin.count > 0}
                style={{
                  height: Math.max(2, (bin.count / peak) * 82) + '%',
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="axis">
        <span>5 min ago</span>
        <span>Now</span>
      </div>
    </section>
  );
}
export function PerformancePage() {
  const [data, setData] = useState<Report>();
  const [offline, setOffline] = useState(false);
  const [version, refresh] = useState(0);
  const [paused, pause] = useState(false);
  useEffect(() => {
    let closed = false,
      timer: number | undefined;
    const controller = new AbortController();
    async function read() {
      try {
        const response = await endpoint('performance', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5500)]),
        });
        if (!response.ok) throw new Error();
        const report: Report = await response.json();
        if (!closed) {
          setData(report);
          setOffline(false);
        }
      } catch {
        if (!closed) setOffline(true);
      } finally {
        if (!closed && !paused) timer = window.setTimeout(read, 5000);
      }
    }
    void read();
    return () => {
      closed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [version, paused]);
  const s = data?.overall;
  return (
    <div className="monitoring">
      <div className="monitor-tools panel">
        <span className={'monitor-state ' + (offline ? 'waiting' : paused ? 'paused' : 'completed')}>
          <i />
          {offline
            ? 'Connection lost · Data may be outdated'
            : paused
              ? 'Paused'
              : 'Live · Updates every 5 seconds'}
          {data && ' · ' + time(data.asOf) + ' EAT'}
        </span>
        <div>
          <button className="button" onClick={() => pause((p) => !p)}>
            {paused ? <Play /> : <Pause />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button className="button primary" onClick={() => refresh((v) => v + 1)}>
            <RefreshCw />
            Refresh
          </button>
        </div>
      </div>
      {!data || !s ? (
        <div className="panel empty">
          {offline ? 'Unable to load measurements.' : 'Loading measurements…'}
        </div>
      ) : (
        <>
          <div className="summary">
            {(
              [
                { label: 'Requests', value: s.count, Icon: Activity, color: 'blue' },
                { label: 'p95 latency', value: ms(s.p95), Icon: Clock3, color: 'violet' },
                {
                  label: showcase ? 'Data source' : 'Connected streams',
                  value: showcase ? 'Local' : data.streams,
                  Icon: Monitor,
                  color: 'green',
                },
                {
                  label: showcase ? 'Errors' : 'Server errors',
                  value: s.errors,
                  Icon: TriangleAlert,
                  color: 'orange',
                },
              ] as const
            ).map(({ label, value, Icon, color }) => (
              <Metric key={label} icon={Icon} tone={color} label={label}>
                <strong>{value}</strong>
              </Metric>
            ))}
          </div>
          <div className="performance-grid">
            <Traffic report={data} />
            <section className="panel process">
              <div className="section-top">
                <h2>
                  <Tile icon={Cpu} tone="blue" />
                  {showcase ? 'Browser session' : 'API process'}
                </h2>
              </div>
              <dl>
                <dt>Uptime</dt>
                <dd>
                  {Math.floor(data.uptime / 3600)}h {Math.floor(data.uptime / 60) % 60}m{' '}
                  {data.uptime % 60}s
                </dd>
                {showcase ? (
                  <>
                    <dt>Database</dt>
                    <dd>PGlite</dd>
                  </>
                ) : (
                  <>
                    <dt>Resident memory</dt>
                    <dd>{data.rssMiB} MiB</dd>
                  </>
                )}
                <dt>Median latency</dt>
                <dd>{ms(s.p50)}</dd>
                <dt>Replayed commands</dt>
                <dd>{data.replays}</dd>
                <dt>Conflicts prevented</dt>
                <dd>{s.conflicts}</dd>
              </dl>
            </section>
          </div>
          <section className="panel breakdown">
            <div className="section-top">
              <h2>
                <Tile icon={Network} tone="pine" />
                {showcase ? 'Local performance' : 'API performance'}
              </h2>
              <span>Last 5 minutes</span>
            </div>
            <div className="metrics-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Requests</th>
                    <th>Median</th>
                    <th>p95</th>
                    <th>Conflicts</th>
                    <th>Other 4xx</th>
                    <th>5xx</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.map((op) => {
                    const r = data.routes[op];
                    return (
                      <tr key={op}>
                        <td>{title[op]}</td>
                        <td data-label="Requests">{r.count}</td>
                        <td data-label="Median">{ms(r.p50)}</td>
                        <td data-label="p95">{ms(r.p95)}</td>
                        <td data-label="Conflicts">{r.conflicts}</td>
                        <td data-label="Other 4xx">{r.rejected}</td>
                        <td data-label="5xx">{r.errors}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <p className="method">
            {data.capped && 'Showing the most recent 10,000 requests. '}
            {showcase ? (
              'These timings cover local operations in this tab, including the first database load. Counts reset on reload.'
            ) : (
              <>
                Times measure API handling through response completion. The p95 value covers 95% of
                requests. Monitoring traffic and live streams are excluded from latency. Counts reset
                when the API restarts.
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}
