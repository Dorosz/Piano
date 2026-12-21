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
}

const LEAD_IN_BEATS = 4;
const CATCH_UP = 4;

/** Tryb Czekaj: utwór płynie do najbliższego kroku i stoi, dopóki nie zagrasz wszystkich jego nut. */
export class WaitMode {
  readonly state: PracticeState;
  private lastDoneBeat = -Infinity;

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

  restart(): void {
    const s = this.state;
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
    if (s.finished) return;
    const step = this.steps[s.stepIndex];
    // Obie ręce mogą mieć tę samą nutę: jedno naciśnięcie zalicza obie.
    const hits = step.notes.filter((n) => n.midi === midi && !s.hitNoteIds.has(n.id));
    if (!hits.length) {
      // Ponowne naciśnięcie trafionej już nuty akordu nie jest błędem.
      if (!step.notes.some((n) => n.midi === midi)) this.events.onWrong?.(midi);
      return;
    }
    for (const note of hits) s.hitNoteIds.add(note.id);
    if (step.notes.every((n) => s.hitNoteIds.has(n.id))) {
      this.lastDoneBeat = step.beat;
      s.stepIndex++;
      s.finished = s.stepIndex >= this.steps.length;
    }
    this.updateExpected();
    for (const note of hits) this.events.onHit?.(note);
  }

  noteOff(midi: number): void { this.state.pressedKeys.delete(midi); }

  tick(dtMs: number): void {
    const s = this.state;
    const target = s.finished ? this.endBeat : this.steps[s.stepIndex].beat;
    let speed = this.bpm / 60000;
    if (s.playheadBeat < this.lastDoneBeat) speed *= CATCH_UP;
    s.playheadBeat = Math.min(s.playheadBeat + dtMs * speed, Math.max(target, s.playheadBeat));
  }

  private updateExpected(): void {
    const s = this.state;
    s.expectedKeys.clear();
    for (const n of this.steps[s.stepIndex]?.notes ?? []) {
      if (!s.hitNoteIds.has(n.id)) s.expectedKeys.add(n.midi);
    }
  }
}
