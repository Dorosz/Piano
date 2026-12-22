import type { PracticeState } from '../practice/WaitMode';
import type { NoteEvent, Step } from '../score/types';

export type DuetMode = 'wait' | 'flow';
export interface Progress {
  /** Miejsce następnej niezagranej nuty; null, gdy wszystko zagrane. */
  next: number | null;
  hits: number;
}

export const LEAD_IN_BEATS = 4;
/** O tyle wcześniej (w ćwierćnutach) można zagrać nutę, na którą utwór jeszcze nie doszedł. */
const EARLY_BEATS = 1;
/** Równe tempo: dopuszczalne spóźnienie i pośpiech w ms. Mikrofon rozpoznaje dźwięk z opóźnieniem. */
const LATE_MS = 400, HURRY_MS = 300;

/** Jedna partia wspólnego utworu. Pozycja nie mija nuty, na którą czeka ktokolwiek z grających. */
export class Together {
  readonly state: PracticeState = {
    playheadBeat: -LEAD_IN_BEATS, stepIndex: 0, finished: false,
    hitNoteIds: new Set(), pressedKeys: new Set(), expectedKeys: new Set(),
  };
  hits = 0;
  readonly total: number;
  /** Następne nuty pozostałych osób. */
  private readonly partners = new Map<number, number>();

  constructor(readonly steps: Step[], readonly endBeat: number, readonly bpm: number, readonly mode: DuetMode,
    private readonly events: { onHit?(note: NoteEvent): void; onWrong?(midi: number): void; onProgress?(p: Progress): void } = {}) {
    this.total = steps.reduce((n, s) => n + s.notes.length, 0);
    this.refresh();
  }

  get progress(): Progress { return { next: this.steps[this.state.stepIndex]?.beat ?? null, hits: this.hits }; }
  get ended(): boolean { return this.state.playheadBeat >= this.endBeat && (this.mode === 'flow' || this.state.finished); }
  /** Na kogo utwór teraz czeka. */
  get waiting(): 'me' | 'partner' | undefined {
    const { playheadBeat } = this.state;
    if (this.mode === 'flow') return undefined;
    if (playheadBeat >= (this.progress.next ?? Infinity)) return 'me';
    return playheadBeat >= this.partnerNext ? 'partner' : undefined;
  }
  /** Numery osób, na które utwór teraz czeka. */
  get late(): number[] { return [...this.partners].filter(([, next]) => this.state.playheadBeat >= next).map(([id]) => id); }
  private get partnerNext(): number { return Math.min(...this.partners.values()); }

  partner(id: number, p: Progress): void { if (this.mode === 'wait') this.partners.set(id, p.next ?? Infinity); }

  /** Tryb czekania: płynie we własnym tempie do najbliższej niezagranej nuty. */
  tick(dtMs: number): void { this.moveTo(this.state.playheadBeat + (dtMs * this.bpm) / 60000); }

  /** Wyrównanie do pozycji telefonu, który zaprosił: duża różnica od razu, mała łagodnie. */
  align(beat: number): void {
    const diff = beat - this.state.playheadBeat;
    this.moveTo(this.state.playheadBeat + (Math.abs(diff) > 1 ? diff : diff * 0.3), true);
  }

  moveTo(beat: number, back = false): void {
    const s = this.state;
    const gate = Math.min(this.mode === 'wait' ? this.progress.next ?? Infinity : Infinity, this.partnerNext, this.endBeat);
    s.playheadBeat = Math.min(back ? beat : Math.max(beat, s.playheadBeat), Math.max(gate, back ? gate : s.playheadBeat));
    if (this.mode === 'flow') this.skipMissed();
  }

  noteOn(midi: number): boolean {
    const s = this.state;
    s.pressedKeys.add(midi);
    const from = s.playheadBeat, reach = this.mode === 'wait' ? EARLY_BEATS : this.beats(HURRY_MS);
    // W równym tempie nuta może należeć do następnego kroku, gdy poprzedni jeszcze czeka na spóźnialskich.
    const near = this.mode === 'wait' ? this.steps.slice(s.stepIndex, s.stepIndex + 1) : this.steps.slice(s.stepIndex, s.stepIndex + 4);
    const open = near.filter((step) => step.beat - from <= reach);
    const step = open.find((x) => x.notes.some((n) => n.midi === midi && !s.hitNoteIds.has(n.id)));
    if (!step) {
      if (open.length && !open.some((x) => x.notes.some((n) => n.midi === midi))) this.events.onWrong?.(midi);
      return false;
    }
    for (const note of step.notes) {
      if (note.midi !== midi || s.hitNoteIds.has(note.id)) continue;
      s.hitNoteIds.add(note.id);
      this.hits++;
      this.events.onHit?.(note);
    }
    this.advance();
    return true;
  }

  noteOff(midi: number): void { this.state.pressedKeys.delete(midi); }

  /** Puszcza utwór dalej, gdy mikrofon nie usłyszał nuty. */
  pass(): void {
    const s = this.state;
    if (this.waiting !== 'me') return;
    for (const n of this.steps[s.stepIndex].notes) s.hitNoteIds.add(n.id);
    this.advance();
  }

  private readonly beats = (ms: number): number => (ms * this.bpm) / 60000;

  private advance(): void {
    const s = this.state, before = s.stepIndex;
    while (this.steps[s.stepIndex]?.notes.every((n) => s.hitNoteIds.has(n.id))) s.stepIndex++;
    this.refresh();
    if (s.stepIndex !== before) this.events.onProgress?.(this.progress);
  }

  private skipMissed(): void {
    const s = this.state, before = s.stepIndex;
    while (s.stepIndex < this.steps.length && s.playheadBeat - this.steps[s.stepIndex].beat > this.beats(LATE_MS)) s.stepIndex++;
    if (s.stepIndex === before) return;
    this.refresh();
    this.events.onProgress?.(this.progress);
  }

  private refresh(): void {
    const s = this.state;
    s.finished = s.stepIndex >= this.steps.length;
    s.expectedKeys.clear();
    for (const n of this.steps[s.stepIndex]?.notes ?? []) if (!s.hitNoteIds.has(n.id)) s.expectedKeys.add(n.midi);
  }
}
