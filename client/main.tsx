import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  ChartNoAxesCombined,
  ExternalLink,
  TvMinimal,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronsUpDown,
  Clock3,
  CloudCheck,
  CloudOff,
  FlaskConical,
  History,
  Menu,
  Monitor,
  PanelsTopLeft,
  PanelLeft,
  Plus,
  RefreshCw,
  UsersRound,
  WifiOff,
  X,
} from 'lucide-react';
import { desks, services, type Ticket, type Service } from '../shared/queue';
import { desk, simulate, useQueue, sync } from './sync';
import { Avatar, Summary } from './widgets';
import { DemoDialog, RegistrationDialog, SwitchDialog, VisitDialog } from './dialogs';
import { ActivityPage, StationsPage, SyncPage } from './pages';
import { VisitTable } from './visitTable';
import { useNow, date, time } from './time';
import './styles.css';
import './responsive.css';
import { PerformancePage } from './performance';

const navigation = [
  { label: 'Patient queue', Icon: UsersRound },
  { label: 'Activity log', Icon: History },
  { label: 'Workstations', Icon: PanelsTopLeft },
  { label: 'Sync center', Icon: RefreshCw },
  { label: 'Performance', Icon: ChartNoAxesCombined },
];
type Dialog = 'register' | 'visit' | 'switch' | 'demo' | null;
function App() {
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [visit, setVisit] = useState<Ticket | null>(null);
  const [filter, setFilter] = useState<Service | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false),
    [compact, setCompact] = useState(false);
  const [listVersion, resetList] = useState(0);
  const [showNewest, setNewest] = useState(false);
  const [message, setMessage] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const { online, simulated, syncing, pending, tickets, error, ready } = useQueue();
  const now = useNow();
  const station = desks[desk];
  const active = tickets.filter((t) => t.status !== 'completed');
  const current = visit && tickets.find((t) => t.id === visit.id);
  const next = active.find(
    (t) => t.number && t.status === 'waiting' && (!filter || t.service === filter),
  );
  const close = () => setDialog(null);
  const select = (t: Ticket) => {
    setVisit(t);
    setDialog('visit');
  };
  const notify = (value: string) => {
    setMessage(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(''), 3500);
  };
  const go = (n: number, s: Service | null = null) => {
    setPage(n);
    setFilter(s);
    setNewest(false);
    setMobileMenu(false);
    close();
    resetList((v) => v + 1);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    document.title = navigation[page].label + ' · ClinicSync';
  }, [page]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenu(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const offline = simulated || !navigator.onLine || (!online && !!error);
  return (
    <div className={'layout' + (mobileMenu ? ' open' : '') + (compact ? ' compact' : '')}>
      {mobileMenu && (
        <button className="shade" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />
      )}
      <aside>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          ClinicSync
          <button className="icon mobile" aria-label="Hide menu" onClick={() => setMobileMenu(false)}>
            <X />
          </button>
        </div>
        <nav>
          <div className="nav-label">Workspace</div>
          {navigation.map(({ label, Icon }, i) => (
            <button key={i} onClick={() => go(i)} aria-current={page === i ? 'page' : undefined}>
              <Icon />
              {label}
              {i === 0 && <b>{active.length}</b>}
              {i === 3 && pending > 0 && <b>{pending}</b>}
            </button>
          ))}
          <a className="board-link" href="./display.html" target="_blank" rel="noreferrer">
            <TvMinimal size={18} />
            Waiting room
            <ExternalLink size={14} />
          </a>
          <div className="nav-label section">Services</div>
          {services.map((s, i) => (
            <button
              className={'service-nav' + (s === filter ? ' selected' : '')}
              aria-pressed={s === filter}
              key={s}
              onClick={() => go(0, filter === s ? null : s)}
            >
              <i className={'service-dot d' + i} />
              {s}
              <em>{active.filter((t) => t.service === s).length}</em>
            </button>
          ))}
        </nav>
        <div className="clinic">
          <img src="./clinic.svg" alt="" />
          <b>Bole Health Center</b>
          <small>Addis Ababa, Ethiopia</small>
        </div>
        <button
          className="person profile"
          onClick={() => {
            setMobileMenu(false);
            setDialog('switch');
          }}
        >
          <Avatar name={station.person} />
          <span>
            <b>{station.person}</b>
            <small>{station.role}</small>
          </span>
          <ChevronsUpDown size={16} />
        </button>
      </aside>
      <div className="workspace">
        <header>
          <button className="icon mobile" onClick={() => setMobileMenu(true)} aria-label="Menu">
            <Menu />
          </button>
          <img className="mobile mobile-logo" src="./mark.svg" alt="ClinicSync" />
          <button
            className="icon rail"
            onClick={() => setCompact(!compact)}
            aria-label="Toggle navigation"
          >
            <PanelLeft />
          </button>
          <span className="sep rail" />
          <button className="switcher" onClick={() => setDialog('switch')}>
            <Monitor />
            {station.name}
            <ChevronDown size={15} />
          </button>
          <div className="spacer" />
          <button
            className={'connection ' + (offline ? 'off' : pending || !online ? 'syncing' : '')}
            onClick={() => go(3)}
          >
            {offline ? <CloudOff /> : online ? <CloudCheck /> : <RefreshCw />}
            {offline
              ? 'Offline'
              : error && online
                ? 'Review ' + pending
                : pending
                  ? 'Syncing ' + pending
                  : online
                    ? 'Synced'
                    : 'Connecting'}
          </button>
          <span className="sep time" />
          <span className="time">
            <Clock3 />
            {time(now)} EAT
          </span>
          <button className="button demo" onClick={() => setDialog('demo')}>
            <FlaskConical />
            Demo tools
          </button>
        </header>
        <main>
          {(offline || error) && !(page === 3 && simulated && !error) && (
            <div className="banner">
              <WifiOff />
              <div>
                <b>{simulated ? 'Offline simulation' : error || 'Working offline'}</b>
                <span>
                  {pending ? pending + ' saved on this desk. ' : ''}
                  {online
                    ? 'Retry after checking the saved visits.'
                    : 'Check-ins will sync on reconnect.'}
                </span>
              </div>
              <button onClick={() => (simulated ? simulate(false) : sync())} disabled={syncing}>
                {simulated ? 'Reconnect' : 'Retry'}
              </button>
            </div>
          )}
          <div className="title">
            <div>
              <h1>{navigation[page].label}</h1>
              <p>
                <CalendarDays />
                {date(now)}
              </p>
            </div>
            {page === 0 && (
              <div className="title-buttons">
                <button
                  className="button next"
                  disabled={!online || !next}
                  onClick={() => next && select(next)}
                >
                  Call next <ArrowRight />
                </button>
                <button className="button primary" onClick={() => setDialog('register')}>
                  <Plus />
                  Check in patient
                </button>
              </div>
            )}
          </div>
          {page === 0 ? (
            <>
              <Summary tickets={tickets} now={now} />
              {ready ? (
                <VisitTable
                  key={listVersion}
                  tickets={tickets}
                  newest={showNewest}
                  now={now}
                  select={select}
                  filter={filter}
                  onFilter={setFilter}
                />
              ) : (
                <div className="panel empty" role="status">
                  <RefreshCw />
                  Opening the queue…
                </div>
              )}
            </>
          ) : page === 1 ? (
            <ActivityPage select={select} />
          ) : page === 2 ? (
            <StationsPage />
          ) : page === 3 ? (
            <SyncPage />
          ) : (
            <PerformancePage />
          )}
          <footer>
            {import.meta.env.MODE === 'showcase'
              ? 'Browser demo · Saved in this browser only'
              : 'ClinicSync demo'}{' '}
            <span>·</span> Fictional patient records
          </footer>
        </main>
      </div>
      {dialog === 'register' && (
        <RegistrationDialog
          initial={filter}
          close={close}
          notify={(msg) => {
            go(0);
            setNewest(true);
            notify(msg);
          }}
        />
      )}
      {dialog === 'visit' && current && <VisitDialog visit={current} close={close} notify={notify} />}
      {dialog === 'demo' && <DemoDialog close={close} workstations={() => go(2)} />}
      {dialog === 'switch' && <SwitchDialog close={close} />}
      {message && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {message}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker
    .register('./sw.js')
    .catch(() => console.warn('Offline shell could not be installed.'));
