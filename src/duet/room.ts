import type { Instrument } from '../settings';
import { partsFor, type Part } from './parts';
import type { DuetMode, Progress } from './Together';
import type { DuetSong } from './songs';

export interface Member { name: string; instrument: Instrument; part: Part; ready: boolean }
export interface Setup {
  tempo: 50 | 75 | 100;
  mode: DuetMode;
  members: [Member, Member];
  /** Chwila startu na zegarze zapraszającego; jest tylko podczas odliczania i gry. */
  startAt?: number;
}
export type Change = { tempo?: Setup['tempo']; mode?: DuetMode; song?: DuetSong; member?: 0 | 1; instrument?: Instrument; part?: Part; ready?: boolean };

type Message =
  | { t: 'hello'; v: number; name: string; instrument: Instrument }
  | { t: 'setup'; setup: Setup; song?: DuetSong }
  | { t: 'change'; change: Change }
  | { t: 'ping'; a: number } | { t: 'pong'; a: number; b: number }
  | { t: 'progress'; progress: Progress } | { t: 'beat'; beat: number; at: number }
  | { t: 'stop' };

export interface RoomEvents {
  /** Nowe ustalenia; `setup.startAt` oznacza odliczanie. */
  onSetup(): void;
  onProgress(p: Progress): void;
  onBeat(beat: number, at: number): void;
  onStop(): void;
  onProblem(text: string): void;
}

const VERSION = 1;
export const COUNTDOWN_MS = 10_000;
/** Tyle ciszy oznacza zerwane połączenie. */
const LOST_MS = 6000;

/** Wspólne ustalenia dwóch telefonów i wspólny zegar. Ustalenia trzyma telefon, który zaprosił. */
export class Room {
  setup?: Setup;
  song: DuetSong;
  readonly me: 0 | 1;
  private offset = 0;
  private samples: { trip: number; offset: number }[] = [];
  private heard: number;
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(private readonly host: boolean, private readonly self: { name: string; instrument: Instrument }, song: DuetSong,
    private readonly sendText: (text: string) => void, private readonly events: RoomEvents, private readonly now = (): number => performance.now()) {
    this.me = host ? 0 : 1;
    this.song = song;
    this.heard = now();
    if (!host) {
      this.send({ t: 'hello', v: VERSION, ...self });
      for (let i = 0; i < 6; i++) setTimeout(() => this.ping(), i * 150);
    }
    this.timers.push(setInterval(() => {
      this.ping();
      if (this.now() - this.heard > LOST_MS) this.events.onProblem('Połączenie z drugim telefonem zostało przerwane.');
    }, 1000));
  }

  close(): void { this.timers.forEach(clearInterval); }

  /** Wspólny zegar: czas telefonu, który zaprosił. */
  hostNow(): number { return this.now() + this.offset; }
  get partner(): Member | undefined { return this.setup?.members[this.me ? 0 : 1]; }
  get mine(): Member | undefined { return this.setup?.members[this.me]; }

  change(change: Change): void {
    if (this.host) this.apply(change, 0);
    else this.send({ t: 'change', change });
  }
  progress(progress: Progress): void { this.send({ t: 'progress', progress }); }
  beat(beat: number): void { if (this.host) this.send({ t: 'beat', beat, at: this.now() }); }
  /** Koniec grania: obie osoby wracają do ustaleń. */
  stop(): void {
    this.send({ t: 'stop' });
    this.reset();
  }

  receive(text: string): void {
    let m: Message;
    try { m = JSON.parse(text); } catch { return; }
    this.heard = this.now();
    switch (m.t) {
      case 'hello': {
        if (!this.host) return;
        if (m.v !== VERSION) { this.events.onProblem('Na telefonach są różne wersje aplikacji. Zainstaluj na obu najnowszą.'); return; }
        const member = (who: { name: string; instrument: Instrument }, part: Part): Member => ({ name: who.name, instrument: who.instrument, part, ready: false });
        this.setup = { tempo: 75, mode: 'wait', members: [member(this.self, 'melody'), member(m, 'chords')] };
        this.publish(true);
        return;
      }
      case 'setup':
        if (this.host) return;
        this.setup = m.setup;
        if (m.song) this.song = m.song;
        this.events.onSetup();
        return;
      case 'change': if (this.host) this.apply(m.change, 1); return;
      case 'ping': this.send({ t: 'pong', a: m.a, b: this.now() }); return;
      case 'pong': {
        if (this.host) return;
        const t = this.now(), trip = t - m.a;
        this.samples = [...this.samples.slice(-19), { trip, offset: m.b + trip / 2 - t }];
        this.offset = this.samples.reduce((a, b) => (b.trip < a.trip ? b : a)).offset;
        return;
      }
      case 'progress': this.events.onProgress(m.progress); return;
      case 'beat': this.events.onBeat(m.beat, m.at); return;
      case 'stop': this.events.onStop(); this.reset(); return;
    }
  }

  private apply(change: Change, from: 0 | 1): void {
    const { setup } = this;
    if (!setup) return;
    if (change.ready !== undefined) {
      setup.members[from].ready = change.ready;
      setup.startAt = setup.members.every((m) => m.ready) ? this.now() + COUNTDOWN_MS : undefined;
      this.publish();
      return;
    }
    // Podczas grania ustalenia się nie zmieniają.
    if (setup.startAt !== undefined && this.now() >= setup.startAt) return;
    if (change.song) this.song = change.song;
    if (change.tempo) setup.tempo = change.tempo;
    if (change.mode) setup.mode = change.mode;
    if (change.member !== undefined) {
      const m = setup.members[change.member];
      if (change.instrument) m.instrument = change.instrument;
      if (change.part) m.part = change.part;
    }
    // Zmiana cofa zgodę: każdy ma wiedzieć, na co się zgadza.
    for (const m of setup.members) m.ready = false;
    setup.startAt = undefined;
    this.publish(!!change.song);
  }

  private publish(withSong = false): void {
    const setup = this.setup!;
    for (const m of setup.members) {
      const parts = partsFor(this.song, m.instrument);
      if (!parts.includes(m.part)) m.part = parts[0] ?? 'melody';
    }
    this.send({ t: 'setup', setup, ...(withSong ? { song: this.song } : {}) });
    this.events.onSetup();
  }

  private reset(): void {
    if (!this.host || !this.setup) return;
    for (const m of this.setup.members) m.ready = false;
    this.setup.startAt = undefined;
    this.publish();
  }

  private ping(): void { this.send({ t: 'ping', a: this.now() }); }
  private send(m: Message): void { this.sendText(JSON.stringify(m)); }
}
