import { useEffect, useId, useRef, type ReactNode } from 'react';
import {
  CheckCheck,
  Clock3,
  Stethoscope,
  Timer,
  UsersRound,
  X,
  CloudOff,
  type LucideIcon,
} from 'lucide-react';
import { type Ticket, type Stage } from '../shared/queue';
import { elapsed } from './time';

const colors = ['jade', 'indigo', 'sky', 'plum', 'rose', 'apricot'];
export function Avatar({ name }: { name: string }) {
  const parts = name.replace('Dr. ', '').split(' ').filter(Boolean);
  const initials = [parts[0], parts.length > 1 ? parts.at(-1) : '']
    .map((x) => x?.[0])
    .join('')
    .toUpperCase();
  const color =
    colors[
      Array.from(name).reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) >>> 0, 0) % colors.length
    ];
  return (
    <span className={'avatar ' + color} aria-hidden="true">
      {initials}
    </span>
  );
}
export const stageNames: Record<Stage, string> = {
  waiting: 'Waiting',
  consulting: 'In consultation',
  completed: 'Completed',
};
export function Status({ ticket: t }: { ticket: Ticket }) {
  return (
    <span className={'status ' + (t.number ? t.status : 'pending')}>
      {t.number ? <i /> : <CloudOff size={13} />} {t.number ? stageNames[t.status] : 'Pending sync'}
    </span>
  );
}
type TileProps = {
  icon: LucideIcon;
  tone: 'waiting-total' | 'green' | 'blue' | 'violet' | 'pine' | 'orange';
};

export function Tile({ icon: Icon, tone }: TileProps) {
  return (
    <span className={'tile ' + tone} aria-hidden="true">
      <Icon size={18} />
    </span>
  );
}

export function Metric({
  icon,
  tone,
  label,
  children,
  title,
}: TileProps & { label: string; children: ReactNode; title?: string }) {
  return (
    <div className={'metric ' + tone} title={title}>
      <div className="metric-name">
        <Tile icon={icon} tone={tone} />
        {label}
      </div>
      <div className="metric-line">{children}</div>
    </div>
  );
}

export function Modal({
  title,
  close,
  children,
  icon,
}: {
  title: string;
  icon: LucideIcon;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-inner">
        <div className="modal-heading">
          <h2 id={id}>
            <Tile icon={icon} tone="pine" />
            {title}
          </h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Trend({ values }: { values: number[] }) {
  const id = useId();
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const coords = values.map((value, i) => [
    (i * 108) / (values.length - 1),
    hi === lo ? 18 : 30 - (25 * (value - lo)) / (hi - lo),
  ]);
  let path = 'M' + coords[0].join(' ');
  for (let i = 1; i < coords.length; i++) {
    const [x, y] = coords[i],
      prev = coords[i - 1][1];
    path += ' C' + [x - 3, prev, x - 3, y, x, y].join(' ');
  }
  return (
    <svg className="trend" viewBox="0 0 108 38" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".18" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' V38 H0 Z'} fill={'url(#' + id + ')'} />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="108" cy={coords[coords.length - 1][1]} r="2.7" fill="currentColor" />
    </svg>
  );
}
function stats(tickets: Ticket[], at: number) {
  let waiting = 0,
    consulting = 0,
    completed = 0,
    total = 0;
  for (const t of tickets) {
    if (Date.parse(t.arrived) > at) continue;
    if (t.called && Date.parse(t.called) <= at) {
      total += elapsed(t.arrived, t.called);
      if (t.finished && Date.parse(t.finished) <= at) completed++;
      else consulting++;
    } else waiting++;
  }
  return [waiting, consulting, completed, total / (consulting + completed || 1)];
}
export function Summary({ tickets, now }: { tickets: Ticket[]; now: number }) {
  const series = Array.from({ length: 21 }, (_, i) => stats(tickets, now - (20 - i) * 6 * 60000));
  const metrics = [
    { label: 'Waiting', Icon: UsersRound, color: 'waiting-total' },
    { label: 'In consultation', Icon: Stethoscope, color: 'blue' },
    { label: 'Completed', Icon: CheckCheck, color: 'green' },
    { label: 'Avg. wait', Icon: Timer, color: 'pine' },
  ] as const;
  return (
    <div className="summary">
      {metrics.map(({ label, Icon, color }, idx) => (
        <Metric
          key={label}
          label={label}
          icon={Icon}
          tone={color}
          title={label + ' · Trend over the last two hours'}
        >
          <strong>
            {Math.round(series[20][idx])}
            {idx === 3 && <small>min</small>}
          </strong>
          <Trend values={series.map((s) => s[idx])} />
        </Metric>
      ))}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Clock3 size={26} />
      <div>{children}</div>
    </div>
  );
}
