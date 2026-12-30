import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  AudioLines,
  ChevronDown,
  Expand,
  Languages,
  Minimize,
  RotateCcw,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { type Board, type Language, languages } from '../shared/display';
import { ticketCode } from '../shared/queue';
import { time, useNow } from './time';
import { Announcer, type Playback } from './announcer';
import { followBoard } from './boardFeed';
import './display.css';

const options = { both: 'አማርኛ + English', en: 'English', am: 'አማርኛ' };
function Display() {
  const [board, setBoard] = useState<Board | null>();
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [problem, setProblem] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [language, setLanguage] = useState<Language>(
    () => languages.find((l) => l === localStorage.getItem('clinic:language')) ?? 'both',
  );
  const [announcer] = useState(() => new Announcer({ playing: setPlayback, error: setProblem }));
  const sound = useRef(false);
  const now = useNow();
  useEffect(() => {
    const full = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', full);
    const stop = followBoard((next, calls) => {
      setBoard(next);
      if (!next) {
        announcer.stop();
        return;
      }
      announcer.retain(next.calls);
      if (sound.current) calls.forEach((c) => announcer.add(c));
    });
    return () => {
      document.removeEventListener('fullscreenchange', full);
      stop();
      announcer.destroy();
    };
  }, [announcer]);
  useEffect(() => {
    announcer.setLanguage(language);
    localStorage.setItem('clinic:language', language);
    setProblem('');
  }, [language, announcer]);
  async function toggleVoice() {
    setProblem('');
    if (enabled) {
      announcer.stop();
      setEnabled(false);
      sound.current = false;
      return;
    }
    try {
      await announcer.enable();
      sound.current = true;
      setEnabled(true);
    } catch {
      setProblem('Audio unavailable on this device. Please follow the screen.');
    }
  }
  const focused = board?.calls.find((c) => c.revision === playback?.call.revision) ?? board?.calls[0];
  const also = board?.calls.filter((c) => c !== focused) ?? [];
  async function expand() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setProblem('Full screen is unavailable in this browser.');
    }
  }
  return (
    <div className="lobby">
      <header className="mast">
        <div className="site">
          <img src="./mark.svg" alt="ClinicSync" />
          <div>
            <h1>Bole Health Center</h1>
            <span lang="am">ቦሌ ጤና ጣቢያ</span>
          </div>
        </div>
        <div className="clock">
          <small className={board ? 'live' : 'stale'}>
            {board ? 'Live' : board === null ? 'Offline' : 'Connecting'}
          </small>
          <strong>{time(now)}</strong>
        </div>
      </header>
      {board ? (
        <main>
          <section className="current" aria-live="polite" aria-atomic="true">
            <h2>
              <AudioLines className={playback ? 'sounding' : ''} />
              Now calling <span lang="am">አሁን የሚጠራው</span>
            </h2>
            {focused ? (
              <>
                <div className="code" data-long={focused.number > 9999}>
                  {ticketCode(focused.number)}
                </div>
                <div className="destination">
                  <ArrowRight />
                  <span>Room {focused.room.slice(-1)}</span>
                  <span lang="am">ክፍል {focused.room.slice(-1)}</span>
                </div>
              </>
            ) : (
              <div className="await">
                Please wait for your number<span lang="am">እባክዎ ቁጥርዎ እስኪጠራ ይጠብቁ</span>
              </div>
            )}
          </section>
          <section className={also.length ? 'others' : 'others welcome'}>
            <h2>
              {also.length ? (
                <>
                  Also serving <span lang="am">በአገልግሎት ላይ</span>
                </>
              ) : (
                <>
                  Welcome <span lang="am">እንኳን ደህና መጡ</span>
                </>
              )}
            </h2>
            {also.map((c) => (
              <div className="room-row" key={c.revision}>
                <strong>{ticketCode(c.number)}</strong>
                <span>
                  Room {c.room.slice(-1)}
                  <small lang="am">ክፍል {c.room.slice(-1)}</small>
                </span>
              </div>
            ))}
            {also.length < 2 && (
              <div className="reminder">
                <img src="./clinic.svg" alt="" />
                <b>Please keep your ticket ready</b>
                <span lang="am">እባክዎ የተራ ቁጥርዎን ይዘው ይጠብቁ</span>
              </div>
            )}
          </section>
          <section className="waiting-strip">
            <h2>
              Waiting <span lang="am">በመጠባበቅ ላይ</span>
            </h2>
            <div className="numbers">
              {board.waiting.map((n) => (
                <b key={n}>{ticketCode(n)}</b>
              ))}
              {board.total > board.waiting.length && (
                <small>+{board.total - board.waiting.length}</small>
              )}
              {!board.total && (
                <p>
                  No one waiting · <span lang="am">የሚጠብቅ ሰው የለም</span>
                </p>
              )}
            </div>
          </section>
        </main>
      ) : (
        <div className="lost" role="status">
          <WifiOff />
          {board === null
            ? 'Connection lost. Please check with reception.'
            : 'Connecting to reception…'}
          {board === null && <span lang="am">ግንኙነቱ ተቋርጧል። እባክዎ የቅበላ ሰራተኛውን ያነጋግሩ።</span>}
        </div>
      )}
      <footer>
        <div className="sound-info" role="status">
          {problem ||
            (playback ? (
              <>
                <AudioLines />
                Speaking · {options[playback.locale]}
              </>
            ) : enabled ? (
              'Announcements on'
            ) : (
              'Sound off'
            ))}
        </div>
        <div className="display-buttons">
          <label>
            <Languages />
            <select
              aria-label="Announcement language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {options[l]}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button aria-pressed={enabled} className="sound" onClick={toggleVoice}>
            {enabled ? <VolumeX /> : <Volume2 />}
            {enabled ? 'Mute' : 'Enable sound'}
          </button>
          <button
            disabled={!enabled || !!playback || !focused}
            onClick={() => focused && announcer.add(focused)}
          >
            <RotateCcw />
            Replay
          </button>
          {document.fullscreenEnabled && (
            <button
              aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
              title="Full screen"
              onClick={expand}
            >
              {fullscreen ? <Minimize /> : <Expand />}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Display />);
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('./sw.js');
