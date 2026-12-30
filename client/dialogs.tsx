import { showcase } from './transport';
import { useState, type FormEvent } from 'react';
import {
  Check,
  CircleAlert,
  FlaskConical,
  GitFork,
  Monitor,
  Shuffle,
  Ticket as TicketIcon,
  Volume2,
  ChevronDown,
  ChevronRight,
  PanelsTopLeft,
  UserRoundPlus,
  WifiOff,
} from 'lucide-react';
import {
  desks,
  deskIds,
  patientName,
  services,
  ticketCode,
  type Desk,
  type Service,
  type Ticket,
  type Transition,
} from '../shared/queue';
import { checkIn, desk, move, Refused, simulate, useQueue } from './sync';
import { duration, elapsed, time } from './time';
import { Avatar, Modal, Status } from './widgets';

type BasicProps = { close: () => void; notify: (s: string) => void };
const availableRooms = (tickets: Ticket[]) =>
  deskIds.filter(
    (id) => id !== 'reception' && !tickets.some((t) => t.status === 'consulting' && t.owner === id),
  );
const sampleNames = [
  'Amen Kassa',
  'Blen Hailu',
  'Saron Getu',
  'Meron Mamo',
  'Abel Fikru',
  'Hana Yonas',
  'Mikias Alemu',
  'Tewodros Tesfa',
];

export function RegistrationDialog({
  close,
  notify,
  initial,
}: { initial: Service | null } & BasicProps) {
  const { online, tickets } = useQueue();
  const [name, setName] = useState(
      showcase ? (sampleNames.find((n) => !tickets.some((t) => t.name === n)) ?? sampleNames[0]) : '',
    ),
    [service, setService] = useState<Service>(initial ?? services[0]);
  const [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const sample = () => {
    const choices = sampleNames.filter((n) => !tickets.some((t) => t.name === n) && n !== name);
    setName(choices[0] ?? sampleNames[Math.floor(Math.random() * sampleNames.length)]);
    setService(services[tickets.length % services.length]);
    setError('');
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!patientName.safeParse(name).success) {
      setError('Use 2–64 characters, starting with a letter.');
      return;
    }
    setSaving(true);
    try {
      await checkIn(name.trim(), service);
      close();
      notify(
        online
          ? name.trim() + ' added to the queue.'
          : 'Saved on this device. Will sync when reconnected.',
      );
    } catch {
      setError('Could not save this visit. Check browser storage and try again.');
      setSaving(false);
    }
  }
  return (
    <Modal icon={UserRoundPlus} title="Check in patient" close={close}>
      <form onSubmit={submit}>
        <p className="intro">
          {showcase
            ? 'Browser demo · Choose a fictional visit with the sample button.'
            : 'Demo clinic · Use fictional names only.'}
        </p>
        <button className="link sample" type="button" onClick={sample}>
          <Shuffle />
          Use sample patient
        </button>
        <label className="field">
          Patient name
          <input
            readOnly={showcase}
            placeholder="Enter full name"
            value={name}
            autoComplete="off"
            required
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          Service
          <span className="select-field">
            <select value={service} onChange={(e) => setService(e.target.value as Service)}>
              {services.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <ChevronDown aria-hidden size={17} />
          </span>
        </label>
        {!online && (
          <p className="notice">
            Offline check-in · A ticket number will be assigned when this desk reconnects.
          </p>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button disabled={saving} className="button primary">
            <UserRoundPlus />
            {online ? 'Add to queue' : 'Save offline'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function VisitDialog({ visit: t, close, notify }: { visit: Ticket } & BasicProps) {
  const { tickets, online } = useQueue();
  const rooms = availableRooms(tickets);
  const [room, setRoom] = useState<Desk | undefined>(rooms.includes(desk) ? desk : rooms[0]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const station = t.owner ?? room;
  async function perform(action: Transition['action']) {
    if (!station) return;
    setBusy(true);
    try {
      await move(t, action, station);
      notify(
        ticketCode(t.number) +
          {
            claim: ' called to ' + desks[station].name,
            recall: ' sent to the waiting-room display again',
            return: ' returned to the queue',
            complete: ' completed',
          }[action],
      );
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const waiting = t.status === 'waiting';
  return (
    <Modal
      icon={TicketIcon}
      title={t.number ? 'Ticket ' + ticketCode(t.number) : 'Pending check-in'}
      close={close}
    >
      <div className="patient-header">
        <Avatar name={t.name} />
        <div>
          <h3>{t.name}</h3>
          <p>{t.service}</p>
        </div>
        <Status ticket={t} />
      </div>
      <dl>
        <dt>Checked in</dt>
        <dd>{time(t.arrived)}</dd>
        <dt>Wait time</dt>
        <dd>{duration(elapsed(t.arrived, t.called ?? Date.now()))}</dd>
        {t.owner && (
          <>
            <dt>Consultation</dt>
            <dd>
              {desks[t.owner].name} · {desks[t.owner].person}
            </dd>
          </>
        )}
        {t.called && (
          <>
            <dt>Called</dt>
            <dd>{time(t.called)}</dd>
          </>
        )}
        {t.finished && (
          <>
            <dt>Completed</dt>
            <dd>{time(t.finished)}</dd>
          </>
        )}
      </dl>
      {t.status === 'consulting' && (
        <button className="link sample" disabled={!online || busy} onClick={() => perform('recall')}>
          <Volume2 aria-hidden /> Announce again
        </button>
      )}
      {waiting &&
        online &&
        !!t.number &&
        (rooms.length ? (
          <label className="field">
            Consultation room
            <span className="select-field">
              <select value={room} onChange={(e) => setRoom(e.target.value as Desk)}>
                {rooms.map((id) => (
                  <option key={id} value={id}>
                    {desks[id].name} · {desks[id].person}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden size={17} />
            </span>
          </label>
        ) : (
          <p className="notice">All rooms are busy. Complete an existing consultation first.</p>
        ))}
      {(!online || !t.number) && (
        <p className="notice">This visit must be synced before its status can change.</p>
      )}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      <div className="modal-actions">
        {t.status === 'consulting' ? (
          <button className="button" disabled={!online || busy} onClick={() => perform('return')}>
            Return to queue
          </button>
        ) : (
          <button className="button" onClick={close}>
            Close
          </button>
        )}
        {t.status !== 'completed' && (
          <button
            className="button primary"
            disabled={!online || !t.number || busy || !station || (waiting && !rooms.includes(station))}
            onClick={() => perform(waiting ? 'claim' : 'complete')}
          >
            {waiting ? 'Call patient' : 'Complete visit'}
          </button>
        )}
      </div>
    </Modal>
  );
}

export function DemoDialog({ close, workstations }: { close: () => void; workstations: () => void }) {
  const { tickets, simulated, online, pending } = useQueue();
  const rooms = availableRooms(tickets).slice(0, 2);
  const next = tickets.find((t) => t.status === 'waiting' && t.number);
  const [outcome, setOutcome] = useState<{ room: Desk; accepted: boolean; message: string }[]>([]),
    [busy, setBusy] = useState(false);
  const [winner, setWinner] = useState<{ ticket: Ticket; room: Desk }>();
  const [failure, setFailure] = useState('');
  async function race() {
    if (!next || rooms.length !== 2) return;
    setBusy(true);
    const results = await Promise.allSettled(rooms.map((id) => move(next, 'claim', id)));
    const winnerIndex = results.findIndex((r) => r.status === 'fulfilled');
    if (winnerIndex >= 0)
      setWinner({ ticket: { ...next, version: next.version + 1 }, room: rooms[winnerIndex] });
    setOutcome(
      results.map((r, i) => {
        const accepted = r.status === 'fulfilled';
        const label = accepted
          ? 'Claim accepted'
          : r.reason instanceof Refused
            ? 'Conflict rejected'
            : 'Unconfirmed';
        return {
          room: rooms[i],
          accepted,
          message: [desks[rooms[i]].name, ticketCode(next.number), label].join(' · '),
        };
      }),
    );
    setBusy(false);
  }
  async function release() {
    if (!winner) return;
    setBusy(true);
    try {
      await move(winner.ticket, 'return', winner.room);
      setWinner(undefined);
      setOutcome([]);
      setFailure('');
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal icon={FlaskConical} title="Demo tools" close={close}>
      <p className="intro">
        Try a network outage or a competing claim using fictional visits. Changes appear in the activity
        log.
      </p>
      <section className="experiment">
        <h3>
          <WifiOff />
          Simulate offline
        </h3>
        <p>
          Pause this workstation, check in a sample patient and reload. Reconnect to send the saved
          visit.
        </p>
        <button
          className="button"
          onClick={() => {
            simulate(!simulated);
            close();
          }}
        >
          {simulated ? 'Reconnect' : 'Go offline'}
        </button>
        <small>{pending} pending</small>
      </section>
      <section className="experiment">
        <h3>
          <GitFork />
          Competing claims
        </h3>
        {winner ? (
          <p>
            {ticketCode(winner.ticket.number)} is now assigned to {desks[winner.room].name}. Return it
            to the queue to repeat the test.
          </p>
        ) : (
          <p>
            {rooms.length === 2 && next
              ? 'Send two simultaneous requests for ' +
                ticketCode(next.number) +
                '. Only one room can start the consultation.'
              : 'This test needs two free rooms and a synced waiting ticket.'}
          </p>
        )}
        {winner ? (
          <button className="button" disabled={!online || busy} onClick={release}>
            Return test ticket
          </button>
        ) : (
          <button
            className="button"
            disabled={!online || rooms.length !== 2 || !next || busy}
            onClick={race}
          >
            <FlaskConical />
            Run claim test
          </button>
        )}
        {!!outcome.length && (
          <div className="results" role="status">
            {outcome.map(({ room, accepted, message }) => (
              <div key={room} className={accepted ? 'accepted' : 'warning'}>
                {accepted ? <Check size={16} aria-hidden /> : <CircleAlert size={16} aria-hidden />}
                {message}
              </div>
            ))}
          </div>
        )}
        {failure && <p role="alert">{failure}</p>}
      </section>
      <button onClick={workstations} className="link">
        <Monitor />
        Open another workstation
      </button>
    </Modal>
  );
}
export function SwitchDialog({ close }: { close: () => void }) {
  return (
    <Modal icon={PanelsTopLeft} title="Switch workstation" close={close}>
      <p className="intro">Each desk has its own offline storage and connection setting.</p>
      <div className="switch-list">
        {deskIds.map((id) => (
          <a
            className="person"
            key={id}
            href={import.meta.env.BASE_URL + '?desk=' + id}
            aria-current={id === desk ? 'true' : undefined}
          >
            <Avatar name={desks[id].person} />
            <div>
              <b>{desks[id].name}</b>
              <small>{desks[id].person}</small>
            </div>
            {id === desk ? <Check size={18} /> : <ChevronRight size={17} />}
          </a>
        ))}
      </div>
    </Modal>
  );
}
