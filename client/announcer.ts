import { endpoint } from './transport';
import { utterance, type Language, type Locale, type Call } from '../shared/display';

interface Playback {
  call: Call;
  locale: Locale;
  mode: 'device' | 'local';
}
type Listeners = { playing: (p: Playback | null) => void; error: (msg: string) => void };

// One source at a time. An abort also tears down voice playback during a
// language change, a return to the queue or a lost display connection.
export class Announcer {
  private context?: AudioContext;
  private active?: { call: Call; abort: AbortController };
  private queued: Call[] = [];
  private language: Language = 'both';
  constructor(private listeners: Listeners) {}
  async enable() {
    this.context ??= new AudioContext();
    await this.context.resume();
    window.speechSynthesis?.getVoices();
  }
  setLanguage(language: Language) {
    this.stop();
    this.language = language;
  }
  stop() {
    this.queued = [];
    this.active?.abort.abort();
    this.listeners.playing(null);
  }
  destroy() {
    this.stop();
    void this.context?.close();
  }
  retain(calls: Call[]) {
    const valid = (call: Call) => calls.some((c) => c.revision === call.revision);
    this.queued = this.queued.filter(valid);
    if (this.active && !valid(this.active.call)) this.active.abort.abort();
  }
  add(call: Call) {
    if (
      this.active?.call.revision === call.revision ||
      this.queued.some((c) => c.revision === call.revision)
    )
      return;
    this.queued.push(call);
    void this.drain();
  }
  private async drain() {
    if (this.active || !this.context) return;
    const call = this.queued.shift();
    if (!call) return;
    const abort = new AbortController();
    this.active = { call, abort };
    const langs: Locale[] = this.language === 'both' ? ['am', 'en'] : [this.language];
    this.listeners.error('');
    try {
      for (const locale of langs) {
        if (abort.signal.aborted) break;
        try {
          await this.speak(call, locale, abort.signal);
        } catch {
          if (!abort.signal.aborted)
            this.listeners.error(
              (locale === 'am' ? 'Amharic' : 'English') + ' audio unavailable. Follow the screen.',
            );
        }
      }
    } finally {
      this.active = undefined;
      this.listeners.playing(null);
      void this.drain();
    }
  }
  private async speak(call: Call, locale: Locale, signal: AbortSignal) {
    // Never send text to an online speech provider.
    const device = window.speechSynthesis
      ?.getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().split(/[-_]/)[0] === locale);
    // The Amharic pack has consistent pronunciation across workstations.
    // Only try an installed Amharic voice if the pack cannot play.
    if (locale === 'am') {
      try {
        return await this.playWave(call, locale, signal);
      } catch (err) {
        if (signal.aborted) return;
        if (!device) throw err;
        this.listeners.playing({ call, locale, mode: 'device' });
        return nativeSpeech(device, utterance(call, locale), signal);
      }
    }
    if (device) {
      this.listeners.playing({ call, locale, mode: 'device' });
      try {
        await nativeSpeech(device, utterance(call, locale), signal);
        return;
      } catch {
        if (signal.aborted) return;
      }
    }
    return this.playWave(call, locale, signal);
  }
  private async playWave(call: Call, locale: Locale, signal: AbortSignal) {
    const ctx = this.context!;
    const res = await endpoint('voice/' + locale + '/' + call.number + '/' + call.room, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!res.ok) throw new Error('Audio unavailable');
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    if (signal.aborted) return;
    if (ctx.state !== 'running') throw new Error('Playback unavailable');
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    this.listeners.playing({ call, locale, mode: 'local' });
    await new Promise<void>((done) => {
      const stop = () => {
        source.stop();
        done();
      };
      signal.addEventListener('abort', stop, { once: true });
      source.onended = () => {
        source.disconnect();
        signal.removeEventListener('abort', stop);
        done();
      };
      source.start();
    });
  }
}

function nativeSpeech(voice: SpeechSynthesisVoice, text: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang;
    u.voice = voice;
    u.rate = 0.92;
    const timer = window.setTimeout(() => {
      finish(false);
      speechSynthesis.cancel();
    }, 17000);
    const cancel = () => {
      finish(true);
      speechSynthesis.cancel();
    };
    function finish(ok: boolean) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      u.onend = null;
      u.onerror = null;
      if (ok) resolve();
      else reject(new Error('Device voice unavailable'));
    }
    signal.addEventListener('abort', cancel, { once: true });
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    speechSynthesis.speak(u);
  });
}
export type { Playback };
