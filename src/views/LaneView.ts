import type { PracticeState } from '../practice/WaitMode';
import type { PartNote } from '../duet/parts';
import { drawFluteKey } from '../flute/drawings';
import { FLUTE_NOTES } from '../flute/fingering';
import { TINES, digit } from '../kalimba/tines';
import { midiName } from '../mic/pitch';
import { STRINGS } from '../guitar/strings';
import type { Spot } from '../emulator/touch';
import type { NoteEvent } from '../score/types';
import { fitCanvas } from './keyboard';
import { Particles } from './particles';
import { drawReal, drawString, real, tint } from './real';
import { theme } from './theme';
import type { Lesson, View } from './View';

/** Gitara: tabulatura płynąca w lewo. Kalimba i flet: dźwięki spadające na języczki albo na chwyty. */
export class LaneView implements View {
  private readonly canvas = document.createElement('canvas');
  private readonly resize = new ResizeObserver(() => { this.size = fitCanvas(this.canvas); });
  private readonly sparks = new Particles();
  private size!: { ctx: CanvasRenderingContext2D; w: number; h: number };
  private lesson!: Lesson;
  private flash = new Map<number, number>();
  private time = 0;

  constructor(private readonly instrument: 'guitar' | 'kalimba' | 'flute', private readonly chords: [name: string, beat: number, beats: number][] = []) {}

  async mount(el: HTMLElement, lesson: Lesson): Promise<void> {
    this.lesson = lesson;
    this.canvas.className = 'falling';
    el.append(this.canvas);
    this.size = fitCanvas(this.canvas);
    this.resize.observe(this.canvas);
  }
  /** Kolumny kalimby i fletu. */
  private get lanes(): number[] { return this.instrument === 'flute' ? FLUTE_NOTES : TINES; }
  private get col(): number { return Math.min(this.size.w / this.lanes.length, 54); }

  /** Gitary nie ma: na tabulaturze nie widać progów, więc gitara ma osobny gryf. */
  spotAt(x: number, y: number): Spot | undefined {
    if (this.instrument === 'guitar') return undefined;
    const box = this.canvas.getBoundingClientRect(), { lanes } = this;
    const midi = lanes[Math.round((x - box.left - this.size.w / 2) / this.col + (lanes.length - 1) / 2)];
    return midi === undefined || y - box.top < this.target(0)[1] - 12 ? undefined : { id: midi, midi };
  }
  unmount(): void { this.resize.disconnect(); this.canvas.remove(); }
  onWrong(): void { /* Mikrofon słyszy też drugą osobę, więc pomyłek nie pokazujemy. */ }
  onHit(note: NoteEvent): void {
    const { lane = 0 } = note as PartNote, [x, y] = this.target(lane);
    this.flash.set(lane, theme.flash.ms);
    for (let i = 0; i < theme.sparks.perHit; i++) this.sparks.spawn(x, y, 24);
  }

  render(state: PracticeState, dtMs: number): void {
    const { ctx, w, h } = this.size;
    this.time += dtMs;
    this.sparks.update(dtMs);
    for (const [lane, left] of this.flash) { if (left > dtMs) this.flash.set(lane, left - dtMs); else this.flash.delete(lane); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.drawInstrument(state);
    const visible = this.instrument === 'guitar' ? theme.lanes.guitarBeats : theme.beatsVisible;
    // Od końca, żeby najbliższa nuta była na wierzchu.
    const notes = (this.lesson.score.notes as PartNote[]).filter((n) => n.startBeat < state.playheadBeat + visible && n.startBeat + n.durationBeats > state.playheadBeat - 0.5);
    for (const n of notes.reverse()) this.drawNote(n, state, visible);
    if (this.instrument === 'guitar') this.drawChords(state, visible);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.sparks.draw(ctx);
    ctx.restore();
  }

  /** Miejsce, w którym nuta ma zabrzmieć. */
  private target(lane: number): [number, number] {
    const { w, h } = this.size;
    if (this.instrument === 'guitar') return [Math.max(90, w * 0.16), h * 0.3 + (lane * h * 0.6) / 5];
    return [w / 2 + (lane - (this.lanes.length - 1) / 2) * this.col, h * (this.instrument === 'flute' ? 0.64 : 0.72)];
  }

  private drawInstrument(state: PracticeState): void {
    const { ctx, w, h } = this.size, { lanes, drawing } = theme;
    if (this.instrument === 'guitar') {
      if (real.on) {
        const [, top] = this.target(0), [, bottom] = this.target(5), edge = (bottom - top) / 10;
        drawReal(ctx, 'ebony', 0, top - edge, w, bottom - top + edge * 2);
      }
      for (const s of STRINGS) {
        const lane = s.no - 1, [x, y] = this.target(lane);
        if (real.on) {
          drawString(ctx, s.no, x - 40, y, w, this.flash.has(lane));
          this.text(s.name, x - 58, y, 16, drawing.text);
          continue;
        }
        ctx.fillStyle = this.flash.has(lane) ? drawing.active : lanes.line;
        ctx.fillRect(x - 40, y - s.no * 0.3, w, 1 + s.no * 0.6);
        this.text(s.name, x - 58, y, 16, drawing.text);
      }
      const [x, top] = this.target(0), [, bottom] = this.target(5);
      ctx.fillStyle = theme.hitLine;
      ctx.fillRect(x - 1, top - 20, 2, bottom - top + 40);
      return;
    }
    const { col } = this, flute = this.instrument === 'flute';
    if (real.on && !flute) {
      const [left, top] = this.target(0), wide = col * this.lanes.length;
      drawReal(ctx, 'wood', left - col / 2, top - 14, wide, h - top + 14);
    }
    this.lanes.forEach((midi, lane) => {
      const [x, y] = this.target(lane), end = flute ? h - 6 : h - 12 - Math.abs(lane - 8) * h * 0.012;
      ctx.fillStyle = lanes.guide;
      ctx.fillRect(x, 0, 1, y);
      const wait = state.expectedKeys.has(midi);
      const color = this.flash.has(lane) ? drawing.good : wait ? drawing.active : flute ? drawing.nut : drawing.string;
      ctx.globalAlpha = wait ? 0.75 + 0.25 * Math.sin(this.time / 220) : 1;
      if (flute) { drawFluteKey(ctx, midi, x - col * 0.46, y, col * 0.92, end - y, color); ctx.globalAlpha = 1; return; }
      if (real.on) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = theme.real.stringShadow;
        ctx.fillRect(x - col * 0.36 + 3, y, col * 0.76, end - y - 4);
        drawReal(ctx, 'tine', x - col * 0.4, y - 6, col * 0.8, end - y + 6);
        if (color !== drawing.string) tint(ctx, color, wait ? 0.7 + 0.25 * Math.sin(this.time / 220) : 0.9, x - col * 0.4, y - 5, col * 0.8, end - y + 3);
      } else {
        ctx.fillStyle = color;
        this.round(x - col * 0.4, y, col * 0.8, end - y, 6);
        ctx.globalAlpha = 1;
      }
      this.text(midiName(midi), x, end - 14, 13, drawing.hole);
      this.text(digit(midi), x, end - 32, 13, drawing.hole);
    });
    if (real.on && !flute) drawReal(ctx, 'rod', this.target(0)[0] - col / 2, this.target(0)[1] - 5, col * this.lanes.length, 8);
  }

  private drawNote(n: PartNote, state: PracticeState, visible: number): void {
    const { ctx, w } = this.size, { drawing } = theme;
    const [x0, y0] = this.target(n.lane!), ahead = n.startBeat - state.playheadBeat, hit = state.hitNoteIds.has(n.id);
    if (hit && ahead < 0) return;
    const guitar = this.instrument === 'guitar';
    const perBeat = guitar ? (w - x0) / visible : y0 / visible;
    const x = guitar ? x0 + ahead * perBeat : x0, y = guitar ? y0 : y0 - ahead * perBeat - 14;
    const size = guitar ? 15 : this.col * 0.4, length = Math.max(0, n.durationBeats * perBeat - size * 2);
    ctx.fillStyle = hit ? drawing.good : drawing.active;
    ctx.globalAlpha = 0.3;
    if (guitar) this.round(x, y - 5, size + length, 10, 5); else this.round(x - 5, y - size - length, 10, size + length, 5);
    ctx.globalAlpha = ahead < -0.2 && !state.expectedKeys.has(n.midi) ? 0.35 : 1;
    if (real.on) {
      // Szklany kamyk: światło pada z lewej od góry.
      const g = ctx.createRadialGradient(x - size * 0.4, y - size * 0.5, 0, x, y, size * 1.5);
      (hit ? theme.real.pearlDone : theme.real.pearl).forEach((c, i) => g.addColorStop([0, 0.45, 1][i], c));
      ctx.fillStyle = g;
    }
    this.round(x - size, y - size, size * 2, size * 2, size * 0.6);
    this.text(n.label ?? '', x, y + 1, size * 1.25, theme.lanes.label);
    ctx.globalAlpha = 1;
  }

  private drawChords(state: PracticeState, visible: number): void {
    const { w, h } = this.size, [x0] = this.target(0), perBeat = (w - x0) / visible;
    for (const [name, beat, beats] of this.chords) {
      const ahead = beat - state.playheadBeat;
      if (ahead + beats <= 0 || ahead > visible) continue;
      this.text(name, Math.max(x0, x0 + ahead * perBeat), h * 0.19, 20, ahead <= 0 ? theme.drawing.warn : theme.drawing.muted);
    }
  }

  private text(s: string, x: number, y: number, size: number, color: string): void {
    const { ctx } = this.size;
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }
  private round(x: number, y: number, w: number, h: number, r: number): void {
    const { ctx } = this.size;
    if (!ctx.roundRect) { ctx.fillRect(x, y, w, h); return; }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    ctx.fill();
  }
}
