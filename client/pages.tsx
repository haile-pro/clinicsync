import { useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  CloudCheck,
  CloudOff,
  ExternalLink,
  History,
  Laptop,
  ListFilter,
  Monitor,
  RefreshCw,
  RotateCcw,
  Stethoscope,
  UserRoundPlus,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { deskIds, desks, ticketCode, type Ticket } from '../shared/queue';
import { desk, simulate, sync, useQueue } from './sync';
import { time, date } from './time';
import { Avatar, Empty, Tile, Metric } from './widgets';

const activityTypes = {
  register: { label: 'Checked in', Icon: UserRoundPlus, style: 'registered' },
  claim: { label: 'Called to consultation', Icon: Stethoscope, style: 'consulting' },
  recall: { label: 'Called again', Icon: Volume2, style: 'consulting' },
  complete: { label: 'Visit completed', Icon: CheckCheck, style: 'completed' },
  return: { label: 'Returned to queue', Icon: RotateCcw, style: 'waiting' },
};
const batchSize = 25;

export function ActivityPage({ select }: { select: (v: Ticket) => void }) {
  const { events, tickets } = useQueue();
  const [limit, setLimit] = useState(batchSize);
  const [filter, setFilter] = useState('');
  const filtered = filter ? events.filter((event) => event.action === filter) : events;
  const visits = new Map(tickets.map((t) => [t.id, t]));
  return (
    <section className="panel activity">
      <div className="section-top">
        <h2>
          <Tile icon={History} tone="pine" />
          Visit activity <span className="count">{filtered.length}</span>
        </h2>
        <label className="event-picker">
          <ListFilter size={17} />
          <select
            aria-label="Filter activity"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setLimit(batchSize);
            }}
          >
            <option value="">All events</option>
            {Object.entries(activityTypes).map(([action, { label }]) => (
              <option key={action} value={action}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      <div className="activity-row column-head" aria-hidden="true">
        <span>Ticket</span>
        <span>Patient</span>
        <span>Activity</span>
        <span>Workstation</span>
        <span>Time</span>
      </div>
      {filtered.slice(0, limit).map((event) => {
        const ticket = visits.get(event.ticket)!;
        const { label, Icon, style } = activityTypes[event.action];
        return (
          <button className="activity-row log-item" key={event.revision} onClick={() => select(ticket)}>
            <b className="log-ticket">{ticketCode(ticket.number)}</b>
            <span className="person">
              <Avatar name={ticket.name} />
              <b>{ticket.name}</b>
            </span>
            <span className={'status ' + style}>
              <Icon aria-hidden size={15} />
              {label}
            </span>
            <span className="log-station">{desks[event.station].name}</span>
            <time dateTime={event.at} title={date(event.at)}>
              {time(event.at)}
            </time>
            <ChevronRight className="log-arrow" aria-hidden />
          </button>
        );
      })}
      {limit < filtered.length && (
        <div className="more">
          <button className="button" onClick={() => setLimit(limit + batchSize)}>
            Show more activity <ChevronDown />
          </button>
        </div>
      )}
      {!filtered.length && <Empty>{filter ? 'No matching events.' : 'No visits yet.'}</Empty>}
    </section>
  );
}

export function StationsPage() {
  const { tickets } = useQueue();
  return (
    <div className="station-grid">
      {deskIds.map((id) => {
        const current = tickets.find((v) => v.owner === id && v.status === 'consulting');
        const front = id === 'reception';
        return (
          <section
            className={'panel workstation' + (front ? ' reception' : '')}
            key={id}
            aria-current={id === desk ? 'true' : undefined}
          >
            <div className="section-top">
              <h2>
                <Tile
                  icon={front ? Monitor : Stethoscope}
                  tone={front ? 'pine' : current ? 'blue' : 'green'}
                />
                {desks[id].name}
              </h2>
              {id === desk && (
                <span className="status current-desk">
                  <Check />
                  Current desk
                </span>
              )}
            </div>
            <div className="station-line">
              <div className="person">
                <Avatar name={desks[id].person} />
                <div>
                  <b>{desks[id].person}</b>
                  <small>{desks[id].role}</small>
                </div>
              </div>
              {!front && (
                <span className={'status ' + (current ? 'consulting' : 'completed')}>
                  <i />
                  {current ? 'In consultation' : 'Available'}
                </span>
              )}
            </div>
            <div className="station-bottom">
              <div className="assignment">
                {front ? (
                  'Patient registration'
                ) : current ? (
                  <>
                    <b>{ticketCode(current.number)}</b> {current.name}
                  </>
                ) : (
                  'No patient assigned'
                )}
              </div>
              <a
                className="button"
                href={import.meta.env.BASE_URL + '?desk=' + id}
                rel="noreferrer"
                target="_blank"
                aria-label={'Open workstation · ' + desks[id].name}
              >
                Open workstation <ExternalLink aria-hidden size={16} />
              </a>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function SyncPage() {
  const { pending, revision, simulated, online, tickets, syncing, ready } = useQueue();
  const [manual, setManual] = useState(false);
  const saved = tickets.filter((t) => !t.number);
  const connected = online && !simulated;
  return (
    <div className="sync-page">
      <div className="summary">
        <Metric
          label="Connection"
          icon={connected ? CloudCheck : CloudOff}
          tone={connected ? 'green' : 'waiting-total'}
        >
          {connected
            ? 'Connected'
            : simulated
              ? 'Offline'
              : !ready || syncing
                ? 'Connecting'
                : 'Offline'}
        </Metric>
        <Metric label="Pending check-ins" icon={Clock3} tone={pending ? 'waiting-total' : 'blue'}>
          {ready ? pending : '—'}
        </Metric>
        <Metric label="Last synced revision" icon={History} tone="pine">
          {ready ? '#' + revision : '—'}
        </Metric>
        <Metric
          label="Network simulation"
          icon={simulated ? WifiOff : Wifi}
          tone={simulated ? 'waiting-total' : 'violet'}
        >
          {simulated ? 'Offline' : 'Off'}
        </Metric>
      </div>
      <div className="sync-grid">
        <section className="panel sync-list">
          <div className="section-top">
            <h2>
              <Tile icon={Laptop} tone="blue" />
              Saved on this desk
            </h2>
            <span className="count">{desks[desk].name}</span>
          </div>
          {saved.length ? (
            saved.map((t) => (
              <div className="saved-visit" key={t.id}>
                <div className="person">
                  <Avatar name={t.name} />
                  <div>
                    <b>{t.name}</b>
                    <small>{t.service}</small>
                  </div>
                </div>
                <time dateTime={t.arrived}>{time(t.arrived)}</time>
              </div>
            ))
          ) : (
            <div className="sync-empty">
              <Tile icon={ready ? CircleCheck : RefreshCw} tone="green" />
              <h3>{ready ? 'No pending check-ins' : 'Checking this desk…'}</h3>
              <p>
                {connected
                  ? 'New check-ins sync automatically.'
                  : 'New check-ins will appear here until this desk reconnects.'}
              </p>
            </div>
          )}
        </section>
        <section className="panel sync-panel">
          <div className="section-top">
            <h2>
              <Tile
                icon={connected ? CloudCheck : CloudOff}
                tone={connected ? 'green' : 'waiting-total'}
              />
              {simulated
                ? 'Offline simulation'
                : connected
                  ? 'Connected to clinic'
                  : syncing
                    ? 'Connecting to clinic'
                    : 'Working offline'}
            </h2>
          </div>
          <div className="sync-content">
            <p>
              Check-ins are saved on this workstation first. Calling a patient or changing a
              consultation requires confirmation from the clinic server.
            </p>
            {simulated && (
              <p className="notice">This desk will send its saved check-ins when you reconnect.</p>
            )}
            <div className="modal-actions">
              {simulated ? (
                <button
                  className="button primary"
                  onClick={() => {
                    setManual(false);
                    simulate(false);
                  }}
                >
                  <Wifi />
                  Reconnect
                </button>
              ) : (
                <>
                  <button
                    className="button"
                    disabled={!connected}
                    onClick={() => {
                      setManual(false);
                      simulate(true);
                    }}
                  >
                    <WifiOff />
                    Go offline
                  </button>
                  <button
                    disabled={syncing || !navigator.onLine}
                    className="button primary"
                    onClick={async () => {
                      await sync();
                      setManual(true);
                    }}
                  >
                    <RefreshCw />
                    Sync now
                  </button>
                </>
              )}
            </div>
            {manual && connected && !pending && !syncing && (
              <p role="status">
                <CircleCheck size={16} />
                All saved visits have synced.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
