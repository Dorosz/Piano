import type { NoteEvent, Step } from '../score/types';

export interface PracticeState {
  playheadBeat: number;
  stepIndex: number;
  hitNoteIds: Set<number>;
  pressedKeys: Set<number>;
  /** Klawisze, na które utwór teraz czeka. */
  expectedKeys: Set<number>;
  /** Wszystkie kroki zaliczone (utwór może jeszcze dopływać do końca). */
  finished: boolean;
}

export interface WaitModeEvents {
  onHit?(note: NoteEvent): void;
  onWrong?(midi: number): void;
  /** Wszystkie nuty kroku zagrane. `waitedMs`: ile utwór na nie czekał. */
  onStep?(step: Step, waitedMs: number): void;
  /** Koniec jednego przejścia powtarzanego fragmentu; `clean`, gdy bez pomyłki. */
  onLoop?(clean: boolean): void;
}

const LEAD_IN_BEATS = 4;
const LOOP_LEAD_IN_BEATS = 2;
const CATCH_UP = 4;

/** Tryb Czekaj: utwór płynie do najbliższego kroku i stoi, dopóki nie zagrasz wszystkich jego nut. */
export class WaitMode {
  readonly state: PracticeState;
  private lastDoneBeat = -Infinity;
  private waitedMs = 0;
  /** Część tempa, z którą płynie ćwiczony fragment. */
  speed = 1;
  private loop?: { first: number; last: number; clean: boolean };
  /** Koniec przejścia: utwór dopływa do tego miejsca i wraca na początek fragmentu. */
  private turnAt?: number;

  /**
   * @param endBeat koniec utworu w ćwierćnutach
   * @param bpm tempo po uwzględnieniu ustawienia 50/75/100%
   */
  constructor(readonly steps: Step[], readonly endBeat: number, private bpm: number,
    private events: WaitModeEvents = {}) {
    this.state = {
      playheadBeat: 0, stepIndex: 0, finished: false,
      hitNoteIds: new Set(), pressedKeys: new Set(), expectedKeys: new Set(),
    };
    this.restart();
  }

  /** Utwór dopłynął do końca. */
  get ended(): boolean { return this.state.finished && this.state.playheadBeat >= this.endBeat; }

  /** Powtarza kroki od `first` do `last`; bez argumentów wraca do zwykłej gry od bieżącego miejsca. */
  setLoop(first?: number, last?: number): void {
    const begin = this.loop?.first;
    this.loop = first === undefined || last === undefined ? undefined : { first, last, clean: true };
    if (this.loop) this.jumpTo(this.loop.first);
    else if (this.turnAt !== undefined) this.jumpTo(begin!);
  }

  restart(): void {
    const s = this.state;
    this.loop = undefined;
    this.turnAt = undefined;
    this.waitedMs = 0;
    s.playheadBeat = (this.steps[0]?.beat ?? 0) - LEAD_IN_BEATS;
    s.stepIndex = 0;
    s.hitNoteIds.clear();
    s.finished = this.steps.length === 0;
    this.lastDoneBeat = -Infinity;
    this.updateExpected();
  }

  noteOn(midi: number): void {
    const s = this.state;
    s.pressedKeys.add(midi);
    if (s.finished || this.turnAt !== undefined) return;
    const step = this.steps[s.stepIndex];
    // Obie ręce mogą mieć tę samą nutę: jedno naciśnięcie zalicza obie.
    const hits = step.notes.filter((n) => n.midi === midi && !s.hitNoteIds.has(n.id));
    if (!hits.length) {
      // Ponowne naciśnięcie trafionej już nuty akordu nie jest błędem.
      if (!step.notes.some((n) => n.midi === midi)) {
        if (this.loop) this.loop.clean = false;
        this.events.onWrong?.(midi);
      }
      return;
    }
    for (const note of hits) s.hitNoteIds.add(note.id);
    const done = step.notes.every((n) => s.hitNoteIds.has(n.id));
    if (done) {
      this.lastDoneBeat = step.beat;
      if (this.loop && s.stepIndex === this.loop.last) {
        const length = Math.max(...step.notes.map((n) => n.durationBeats));
        this.turnAt = Math.min(step.beat + Math.min(length, 2), this.steps[s.stepIndex + 1]?.beat ?? Infinity);
      } else {
        s.stepIndex++;
        s.finished = s.stepIndex >= this.steps.length;
      }
    }
    this.updateExpected();
    for (const note of hits) this.events.onHit?.(note);
    if (done) {
      const waited = this.waitedMs;
      this.waitedMs = 0;
      this.events.onStep?.(step, waited);
    }
  }

  /** Zalicza czekający krok bez grania: ratunek, gdy mikrofon czegoś nie słyszy. */
  pass(): void {
    const { state } = this;
    if (state.finished || this.turnAt !== undefined || state.playheadBeat < this.steps[state.stepIndex].beat - 0.01) return;
    for (const midi of [...state.expectedKeys]) { this.noteOn(midi); this.noteOff(midi); }
  }

  noteOff(midi: number): void { this.state.pressedKeys.delete(midi); }

  tick(dtMs: number): void {
    const s = this.state;
    const target = this.turnAt ?? (s.finished ? this.endBeat : this.steps[s.stepIndex].beat);
    if (this.turnAt === undefined && !s.finished && s.playheadBeat >= target) this.waitedMs += dtMs;
    let speed = (this.bpm * this.speed) / 60000;
    if (s.playheadBeat < this.lastDoneBeat) speed *= CATCH_UP;
    s.playheadBeat = Math.min(s.playheadBeat + dtMs * speed, Math.max(target, s.playheadBeat));
    if (this.turnAt !== undefined && s.playheadBeat >= this.turnAt && this.loop) {
      const { clean, first } = this.loop;
      this.loop.clean = true;
      this.jumpTo(first);
      this.events.onLoop?.(clean);
    }
  }

  private jumpTo(index: number): void {
    const s = this.state;
    this.turnAt = undefined;
    this.waitedMs = 0;
    s.stepIndex = index;
    s.finished = false;
    for (const step of this.steps.slice(index)) for (const n of step.notes) s.hitNoteIds.delete(n.id);
    // Wcześniejsze kroki uznajemy za zagrane, żeby pięciolinia i paski wyglądały spójnie.
    for (const step of this.steps.slice(0, index)) for (const n of step.notes) s.hitNoteIds.add(n.id);
    this.lastDoneBeat = -Infinity;
    s.playheadBeat = this.steps[index].beat - LOOP_LEAD_IN_BEATS;
    this.updateExpected();
  }

  private updateExpected(): void {
    const s = this.state;
    s.expectedKeys.clear();
    if (this.turnAt !== undefined) return;
    for (const n of this.steps[s.stepIndex]?.notes ?? []) {
      if (!s.hitNoteIds.has(n.id)) s.expectedKeys.add(n.midi);
    }
  }
}
