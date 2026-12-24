import type { Instrument } from '../settings';
import { partsFor, type Part } from './parts';
import type { DuetMode, Progress } from './Together';
import type { DuetSong } from './songs';

export interface Member { name: string; instrument: Instrument; part: Part; ready: boolean }
export interface Setup {
  tempo: 50 | 75 | 100;
  mode: DuetMode;
  /** Pierwszy jest ten, kto zaprosił. */
  members: Member[];
  /** Chwila startu na zegarze zapraszającego; jest tylko podczas odliczania i gry. */
  startAt?: number;
}
export type Change = { tempo?: Setup['tempo']; mode?: DuetMode; song?: DuetSong; member?: number; instrument?: Instrument; part?: Part; ready?: boolean };

type Message =
  | { t: 'hello'; v: number; name: string; instrument: Instrument }
  /** `you` to miejsce odbiorcy na liście osób. */
  | { t: 'setup'; setup: Setup; you: number; song?: DuetSong }
  /** Zapraszający odmawia: brak miejsca, trwa gra albo inna wersja aplikacji. */
  | { t: 'no'; text: string }
  | { t: 'change'; change: Change }
  | { t: 'ping'; a: number } | { t: 'pong'; a: number; b: number }
  | { t: 'progress'; progress: Progress; from: number } | { t: 'beat'; beat: number; at: number }
  | { t: 'stop'; name: string };

export interface RoomEvents {
  /** Nowe ustalenia; `setup.startAt` oznacza odliczanie. */
  onSetup(): void;
  onProgress(p: Progress, from: number): void;
  onBeat(beat: number, at: number): void;
  /** @param name kto zakończył */
  onStop(name: string): void;
  /** Tylko u zapraszającego: ktoś się rozłączył albo nie mógł dołączyć, a pozostali zostają. */
  onNotice?(text: string): void;
  onProblem(text: string): void;
}

const VERSION = 3;
/** Najwięcej osób naraz. */
export const MAX_MEMBERS = 4;
export const COUNTDOWN_MS = 10_000;
/** Tyle ciszy oznacza zerwane połączenie. Wolny telefon wczytujący nuty albo słabe Wi‑Fi milczą krócej i wracają same. */
const LOST_MS = 15_000;
const TICK_MS = 1000;

/**
 * Wspólne ustalenia wszystkich telefonów i wspólny zegar. Ustalenia trzyma telefon, który zaprosił;
 * goście rozmawiają tylko z nim, a on przekazuje wiadomości pozostałym.
 */
export class Room {
  setup?: Setup;
  song: DuetSong;
  /** Miejsce tej osoby na liście. */
  me = 0;
  private offset = 0;
  private samples: { trip: number; offset: number }[] = [];
  private heard: number;
  /** U zapraszającego: połączenia gości, w kolejności osób od drugiej. */
  private guests: { peer: number; heard: number }[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  /** Ostatnie wywołanie zegara. */
  private ticked: number;

  constructor(private readonly host: boolean, private readonly self: { name: string; instrument: Instrument }, song: DuetSong,
    private readonly sendText: (text: string, peer?: number) => void, private readonly events: RoomEvents, private readonly now = (): number => performance.now()) {
    this.song = song;
    this.heard = this.ticked = now();
    if (host) this.setup = { tempo: 75, mode: 'wait', members: [this.member(self, 'melody')] };
    else {
      this.send({ t: 'hello', v: VERSION, ...self });
      for (let i = 0; i < 6; i++) setTimeout(() => this.ping(), i * 150);
    }
    this.timers.push(setInterval(() => {
      this.ping();
      // Gdy przyciął się ten telefon, wiadomości innych dopiero czekają na odbiór: to nie ich cisza.
      const late = this.now() - this.ticked - TICK_MS;
      this.ticked = this.now();
      if (late > TICK_MS) { this.heard += late; for (const g of this.guests) g.heard += late; }
      if (host) for (const g of [...this.guests]) { if (this.now() - g.heard > LOST_MS) this.left(g.peer); }
      else if (this.now() - this.heard > LOST_MS) this.events.onProblem('Połączenie zostało przerwane.');
    }, TICK_MS));
  }

  close(): void { this.timers.forEach(clearInterval); }

  /** Wspólny zegar: czas telefonu, który zaprosił. */
  hostNow(): number { return this.now() + this.offset; }
  get mine(): Member | undefined { return this.setup?.members[this.me]; }
  /** Pozostałe osoby z ich miejscami na liście. */
  get others(): { id: number; member: Member }[] {
    return (this.setup?.members ?? []).flatMap((member, id) => id === this.me ? [] : [{ id, member }]);
  }

  change(change: Change): void {
    if (this.host) this.apply(change, 0);
    else this.send({ t: 'change', change });
  }
  progress(progress: Progress): void { this.send({ t: 'progress', progress, from: this.me }); }
  beat(beat: number): void { if (this.host) this.send({ t: 'beat', beat, at: this.now() }); }
  /** Koniec grania: wszyscy wracają do ustaleń. */
  stop(): void {
    this.send({ t: 'stop', name: this.self.name });
    this.reset();
  }

  /** Zapraszający: gość się rozłączył. Reszta wraca do ustaleń. */
  left(peer: number): void {
    const at = this.guests.findIndex((g) => g.peer === peer);
    if (at < 0) return;
    this.guests.splice(at, 1);
    const [gone] = this.setup!.members.splice(at + 1, 1);
    if (this.setup!.startAt !== undefined) this.send({ t: 'stop', name: gone.name });
    this.events.onNotice?.(`${gone.name}: rozłączono.`);
    this.reset();
  }

  receive(text: string, peer = 0): void {
    let m: Message;
    try { m = JSON.parse(text); } catch { return; }
    this.heard = this.now();
    if (!this.host) { this.fromHost(m); return; }
    if (m.t === 'hello') { this.join(m, peer); return; }
    const at = this.guests.findIndex((g) => g.peer === peer);
    if (at < 0) return;
    this.guests[at].heard = this.now();
    switch (m.t) {
      case 'change': this.apply(m.change, at + 1); return;
      case 'ping': this.send({ t: 'pong', a: m.a, b: this.now() }, peer); return;
      case 'progress': {
        const from = at + 1;
        this.relay({ ...m, from }, peer);
        this.events.onProgress(m.progress, from);
        return;
      }
      case 'stop': {
        const { name } = this.setup!.members[at + 1];
        this.relay({ t: 'stop', name }, peer);
        this.events.onStop(name);
        this.reset();
      }
    }
  }

  private fromHost(m: Message): void {
    switch (m.t) {
      case 'setup':
        this.setup = m.setup;
        this.me = m.you;
        if (m.song) this.song = m.song;
        this.events.onSetup();
        return;
      case 'no': this.events.onProblem(m.text); return;
      case 'ping': this.send({ t: 'pong', a: m.a, b: this.now() }); return;
      case 'pong': {
        const t = this.now(), trip = t - m.a;
        this.samples = [...this.samples.slice(-19), { trip, offset: m.b + trip / 2 - t }];
        this.offset = this.samples.reduce((a, b) => (b.trip < a.trip ? b : a)).offset;
        return;
      }
      case 'progress': this.events.onProgress(m.progress, m.from); return;
      case 'beat': this.events.onBeat(m.beat, m.at); return;
      case 'stop': this.events.onStop(m.name);
    }
  }

  private join(who: { v: number; name: string; instrument: Instrument }, peer: number): void {
    const { members, startAt } = this.setup!;
    const problem = who.v !== VERSION ? 'Na telefonach są różne wersje aplikacji. Zainstaluj na wszystkich najnowszą.'
      : members.length >= MAX_MEMBERS ? `Komplet: grają już ${MAX_MEMBERS} osoby.`
        : startAt !== undefined ? 'Właśnie grają. Dołącz, gdy skończą.' : '';
    if (problem) {
      this.send({ t: 'no', text: problem }, peer);
      if (who.v !== VERSION) this.events.onNotice?.(problem);
      return;
    }
    // Melodia i akompaniament na zmianę, żeby każda partia miała swoją osobę.
    this.guests.push({ peer, heard: this.now() });
    // Dwa telefony z tą samą nazwą trzeba odróżnić, gdy utwór na kogoś czeka.
    let { name } = who;
    for (let i = 2; members.some((m) => m.name === name); i++) name = `${who.name} (${i})`;
    members.push(this.member({ ...who, name }, members.length % 2 ? 'chords' : 'melody'));
    for (const m of members) m.ready = false;
    this.publish(true);
  }

  private member(who: { name: string; instrument: Instrument }, part: Part): Member {
    return { name: who.name, instrument: who.instrument, part, ready: false };
  }

  private apply(change: Change, from: number): void {
    const { setup } = this;
    if (!setup) return;
    if (change.ready !== undefined) {
      setup.members[from].ready = change.ready;
      setup.startAt = setup.members.length > 1 && setup.members.every((m) => m.ready) ? this.now() + COUNTDOWN_MS : undefined;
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
      if (m && change.instrument) m.instrument = change.instrument;
      if (m && change.part) m.part = change.part;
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
    this.guests.forEach(({ peer }, i) => this.send({ t: 'setup', setup, you: i + 1, ...(withSong ? { song: this.song } : {}) }, peer));
    this.events.onSetup();
  }

  private reset(): void {
    if (!this.host || !this.setup) return;
    for (const m of this.setup.members) m.ready = false;
    this.setup.startAt = undefined;
    this.publish();
  }

  private ping(): void { this.send({ t: 'ping', a: this.now() }); }
  private send(m: Message, peer?: number): void { this.sendText(JSON.stringify(m), peer); }
  private relay(m: Message, except: number): void { for (const g of this.guests) if (g.peer !== except) this.send(m, g.peer); }
}
