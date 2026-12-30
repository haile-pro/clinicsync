import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { services, ticketCode, type Service, type Ticket, type Stage } from '../shared/queue';
import { Avatar, Empty, Status, stageNames } from './widgets';
import { duration, elapsed, time } from './time';

type Tab = Stage | 'active';
type Props = {
  tickets: Ticket[];
  newest: boolean;
  now: number;
  select: (t: Ticket) => void;
  filter: Service | null;
  onFilter: (s: Service | null) => void;
};
export function VisitTable({ tickets, newest, now, select, filter, onFilter }: Props) {
  const [tab, setTab] = useState<Tab>('active');
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const [reverse, setReverse] = useState(newest);
  const [showFilter, setShowFilter] = useState(false);
  const tabs: Tab[] = ['active', 'waiting', 'consulting', 'completed'];
  const query = text.trim().toLowerCase();
  const matches = tickets.filter(
    (t) =>
      (!filter || t.service === filter) &&
      (tab === 'active' ? t.status !== 'completed' : t.status === tab) &&
      (t.name.toLowerCase().includes(query) || ticketCode(t.number).toLowerCase().includes(query)),
  );
  matches.sort(
    (a, b) =>
      Number(!b.number) - Number(!a.number) || a.arrived.localeCompare(b.arrived) * (reverse ? -1 : 1),
  );
  const size = 10,
    pages = Math.ceil(matches.length / size);
  const current = Math.min(page, Math.max(0, pages - 1));
  const begin = current * size;
  const clear = () => {
    onFilter(null);
    setText('');
    setPage(0);
    setTab('active');
  };
  const sortIcon = reverse ? <ArrowDown size={13} /> : <ArrowUp size={13} />;
  return (
    <section className="panel visits" aria-label="Patient list">
      <div className="tools">
        <div className="tabs">
          {tabs.map((k) => (
            <button
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                setPage(0);
                setTab(k);
                setReverse(k === 'completed');
              }}
            >
              {k === 'active' ? 'All active' : stageNames[k]}
              {tab === k && <b>{matches.length}</b>}
            </button>
          ))}
        </div>
        <div className="find">
          <label className="search">
            <Search size={17} />
            <input
              aria-label="Search patients"
              placeholder="Search name or ticket"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPage(0);
              }}
            />
            {text && (
              <button className="icon" aria-label="Clear search" onClick={() => setText('')}>
                <X size={15} />
              </button>
            )}
          </label>
          <div className="anchor">
            <button
              className={'button filter ' + (filter ? 'chosen' : '')}
              onClick={() => setShowFilter(!showFilter)}
              aria-expanded={showFilter}
            >
              <SlidersHorizontal />
              Filter{filter ? ' · 1' : ''}
            </button>
            {showFilter && (
              <>
                <button
                  className="scrim"
                  aria-label="Close filters"
                  onClick={() => setShowFilter(false)}
                />
                <div className="popover">
                  <small>Service</small>
                  {[null, ...services].map((s) => (
                    <button
                      key={s ?? 'all'}
                      className={s === filter ? 'selected' : ''}
                      onClick={() => {
                        onFilter(s);
                        setShowFilter(false);
                        setPage(0);
                      }}
                    >
                      {s ?? 'All services'}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {filter && (
        <div className="filter-note">
          <button onClick={() => onFilter(null)}>
            {filter}
            <X size={13} />
          </button>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Patient</th>
            <th>Service</th>
            <th aria-sort={reverse ? 'descending' : 'ascending'}>
              <button onClick={() => setReverse(!reverse)}>Check-in {sortIcon}</button>
            </th>
            <th>Wait time</th>
            <th>Status</th>
            <th aria-label="View ticket" />
          </tr>
        </thead>
        <tbody>
          {matches.slice(begin, begin + size).map((t) => (
            <tr key={t.id} onClick={() => select(t)}>
              <td className="ticket">{ticketCode(t.number)}</td>
              <td className="patient">
                <div>
                  <Avatar name={t.name} />
                  <span>{t.name}</span>
                </div>
              </td>
              <td className="service">{t.service}</td>
              <td className="arrived">{time(t.arrived)}</td>
              <td className="wait">{duration(elapsed(t.arrived, t.called || now))}</td>
              <td className="stage">
                <Status ticket={t} />
              </td>
              <td className="actions">
                <button
                  className="icon"
                  aria-label={'Open ' + t.name}
                  onClick={(e) => {
                    e.stopPropagation();
                    select(t);
                  }}
                >
                  <Ellipsis size={19} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!matches.length && (
        <Empty>
          No matching visits.{' '}
          <button className="link" onClick={clear}>
            Show active queue
          </button>
        </Empty>
      )}
      <div className="pagination">
        <span>
          {matches.length
            ? 'Showing ' +
              (begin + 1) +
              '–' +
              Math.min(begin + size, matches.length) +
              ' of ' +
              matches.length
            : '0'}{' '}
          visits
        </span>
        <div>
          <button
            aria-label="Previous page"
            disabled={!current}
            onClick={() => setPage(current - 1)}
            className="icon"
          >
            <ChevronLeft />
          </button>
          <span>
            {current + 1} / {pages || 1}
          </span>
          <button
            aria-label="Next page"
            disabled={current + 1 >= pages}
            onClick={() => setPage(current + 1)}
            className="icon"
          >
            <ChevronRight />
          </button>
        </div>
      </div>
    </section>
  );
}
