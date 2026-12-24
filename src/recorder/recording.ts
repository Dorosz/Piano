import type { Heard } from '../notation/types';
import type { Instrument } from '../settings';

/** Czasy w milisekundach od pierwszego klawisza. */
export type PlayedNote = [time: number, duration: number, midi: number, velocity: number];
export type PedalMove = [time: number, value: number];

export interface Recording {
  id: string;
  title: string;
  /** Data nagrania (ms od 1970). */
  date: number;
  length: number;
  notes: PlayedNote[];
  pedal: PedalMove[];
  /** Poprawki zapisu nutowego. */
  speed: 0.5 | 1 | 2;
  meter: 3 | 4;
  barShift: number;
  /** Brak oznacza pianino. */
  instrument?: Exclude<Instrument, 'piano'>;
}

/** Zbiera klawisze podczas swobodnej gry. Zegar rusza od pierwszego klawisza. */
export class Recorder {
  readonly notes: PlayedNote[] = [];
  readonly pedal: PedalMove[] = [];
  private readonly held = new Map<number, PlayedNote>();
  private begin?: number;
  private pedalNow = 0;

  noteOn(midi: number, velocity: number, now: number): void {
    if (this.begin === undefined) {
      this.begin = now;
      // Pedał mógł być wciśnięty jeszcze przed pierwszą nutą.
      if (this.pedalNow) this.pedal.push([0, this.pedalNow]);
    }
    this.noteOff(midi, now);
    const note: PlayedNote = [this.at(now), 0, midi, velocity];
    this.notes.push(note);
    this.held.set(midi, note);
  }

  noteOff(midi: number, now: number): void {
    const note = this.held.get(midi);
    if (!note) return;
    note[1] = Math.max(20, this.at(now) - note[0]);
    this.held.delete(midi);
  }

  pedalMove(value: number, now: number): void {
    this.pedalNow = value;
    if (this.begin !== undefined) this.pedal.push([this.at(now), value]);
  }

  releaseAll(now: number): void {
    for (const midi of [...this.held.keys()]) this.noteOff(midi, now);
  }

  elapsed(now: number): number { return this.begin === undefined ? 0 : this.at(now); }

  /** Zwraca undefined, gdy nic nie zagrano. */
  finish(now: number, title: string): Recording | undefined {
    this.releaseAll(now);
    if (!this.notes.length) return undefined;
    const length = Math.max(...this.notes.map(([t, d]) => t + d));
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title, date: Date.now(), length, notes: this.notes,
      pedal: this.pedal.filter(([t]) => t <= length), speed: 1, meter: 4, barShift: 0,
    };
  }

  private at(now: number): number { return Math.round(now - this.begin!); }
}

export const toHeard = (r: Recording): Heard[] => r.notes.map(([time, duration, midi, velocity], i) => ({
  id: String(i), time: time / 1000, duration: duration / 1000, midi, loudness: velocity / 127,
}));

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const key = (profileId: string): string => `pianotrainer.nagrania.${profileId}`;

/** Nagrania jednej osoby. */
export class Recordings {
  readonly list: Recording[];

  constructor(private readonly profileId: string) {
    let saved: unknown;
    try { saved = JSON.parse(localStorage.getItem(key(profileId)) ?? '[]'); } catch { /* uszkodzony zapis */ }
    this.list = Array.isArray(saved) ? saved : [];
  }

  add(r: Recording): void {
    this.list.unshift(r);
    this.save();
  }

  remove(r: Recording): void {
    this.list.splice(this.list.indexOf(r), 1);
    this.save();
  }

  /** Gdy brakuje miejsca, poprzedni zapis zostaje nietknięty. */
  save(): void {
    try {
      localStorage.setItem(key(this.profileId), JSON.stringify(this.list));
    } catch {
      throw new Error('Brak miejsca na zapis. Udostępnij nagranie jako plik MIDI, a potem usuń stare nagrania.');
    }
  }

  static removeAll(profileId: string): void { localStorage.removeItem(key(profileId)); }
}
