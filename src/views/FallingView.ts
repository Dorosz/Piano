import type { PracticeState } from '../practice/WaitMode';
import type { Hand, NoteEvent } from '../score/types';
import { Keyboard, fitCanvas, keyRange, type Key } from './keyboard';
import { theme } from './theme';
import { KeyLights, type Lesson, type View } from './View';

export class FallingView implements View {
  private canvas = document.createElement('canvas');
  private resize = new ResizeObserver(() => this.layout());
  private lights = new KeyLights();
  private lesson!: Lesson;
  private longest = 0;

  private ctx!: CanvasRenderingContext2D;
  private keyboard!: Keyboard;
  private width = 0;
  private lineY = 0;
  private bars!: Record<Hand, CanvasGradient>;

  async mount(el: HTMLElement, lesson: Lesson): Promise<void> {
    this.lesson = lesson;
    this.longest = Math.max(...lesson.score.notes.map((n) => n.durationBeats));
    this.canvas.className = 'falling';
    el.append(this.canvas);
    this.layout();
    this.resize.observe(this.canvas);
  }

  unmount(): void {
    this.resize.disconnect();
    this.canvas.remove();
  }

  onHit(note: NoteEvent): void { this.lights.hit(note.midi); }
  onWrong(midi: number): void { this.lights.miss(midi); }

  private layout(): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    const keysH = Math.round(h * theme.keyboard.heightRatio);
    this.ctx = ctx;
    this.width = w;
    this.lineY = h - keysH;
    const [low, high] = keyRange(this.lesson.score.notes.map((n) => n.midi));
    this.keyboard = new Keyboard(ctx, low, high, w, this.lineY, keysH);
    const gradient = (hand: Hand): CanvasGradient => {
      const g = ctx.createLinearGradient(0, 0, 0, this.lineY);
      for (const [offset, color] of theme.bar[hand]) g.addColorStop(offset, color);
      return g;
    };
    this.bars = { R: gradient('R'), L: gradient('L') };
  }

  render(state: PracticeState, dtMs: number): void {
    const { ctx, width, lineY } = this;
    this.lights.update(state, dtMs);

    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, width, lineY);
    ctx.fillStyle = theme.octaveLine;
    for (const key of this.keyboard.keys) {
      if (key.midi % 12 === 0 && key.x > 0) ctx.fillRect(Math.round(key.x), 0, 1, lineY);
    }

    this.drawBars(state);
    this.keyboard.draw(this.lights);

    ctx.globalAlpha = theme.hitLineAlpha;
    ctx.fillStyle = theme.hitLine;
    ctx.fillRect(0, lineY - 1, width, 1.5);
    ctx.globalAlpha = 1;
  }

  private drawBars(state: PracticeState): void {
    const { ctx, width, lineY } = this;
    const { notes } = this.lesson.score;
    const pxPerBeat = lineY / theme.beatsVisible;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, lineY);
    ctx.clip();
    const until = state.playheadBeat + theme.beatsVisible;
    // Nuty są posortowane po czasie; zaczynamy od najwcześniejszej, która może być jeszcze widoczna.
    for (let i = firstFrom(notes, state.playheadBeat - this.longest); i < notes.length; i++) {
      const note = notes[i];
      if (note.startBeat > until) break;
      if (note.startBeat + note.durationBeats < state.playheadBeat) continue;
      const key = this.keyboard.get(note.midi);
      if (!key) continue;
      const bottom = lineY - (note.startBeat - state.playheadBeat) * pxPerBeat;
      const height = Math.max(4, note.durationBeats * pxPerBeat - 3);
      const w = barWidth(key, this.keyboard.whiteWidth);
      const x = key.x + (key.w - w) / 2;
      ctx.globalAlpha = this.isRequired(note) ? 1 : theme.barOtherHandAlpha;
      ctx.fillStyle = this.bars[note.hand];
      fillRound(ctx, x, bottom - height, w, height, Math.min(theme.barRadius, w / 3));
    }
    ctx.restore();
  }

  private isRequired(note: NoteEvent): boolean {
    return this.lesson.hand === 'both' || note.hand === this.lesson.hand;
  }
}

function barWidth(key: Key, whiteWidth: number): number {
  const white = whiteWidth * 0.92;
  return key.black ? white * 0.65 : white;
}

function firstFrom(notes: NoteEvent[], beat: number): number {
  let low = 0, high = notes.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (notes[mid].startBeat < beat) low = mid + 1;
    else high = mid;
  }
  return low;
}

function fillRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  // roundRect jest w Safari od iOS 16.
  if (!ctx.roundRect) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2));
  ctx.fill();
}
