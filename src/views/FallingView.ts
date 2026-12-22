import type { PracticeState } from '../practice/WaitMode';
import type { Hand, NoteEvent } from '../score/types';
import type { Spot } from '../emulator/touch';
import { Keyboard, fitCanvas, keyRange, type Key } from './keyboard';
import { Particles } from './particles';
import { real } from './real';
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
  /** Maska poświaty: słaba u góry, najmocniejsza przy linii. */
  private glows!: Record<Hand, CanvasGradient>;
  private flashSprite!: HTMLCanvasElement;
  private room!: CanvasGradient;

  private sparks = new Particles();
  /** Trafione nuty, których klawisz jest nadal trzymany: id -> ułamek zaległej iskry. */
  private held = new Map<NoteEvent, number>();
  private flashes: { x: number; left: number }[] = [];
  /** Klawisze fali, które mają dopiero błysnąć. */
  private wave: { x: number; w: number; delay: number }[] = [];

  async mount(el: HTMLElement, lesson: Lesson): Promise<void> {
    this.lesson = lesson;
    this.longest = Math.max(...lesson.score.notes.map((n) => n.durationBeats));
    this.canvas.className = 'falling';
    el.append(this.canvas);
    this.layout();
    this.resize.observe(this.canvas);
  }

  spotAt(x: number, y: number): Spot | undefined {
    const box = this.canvas.getBoundingClientRect();
    return this.keyboard.at(x - box.left, y - box.top);
  }

  unmount(): void {
    this.resize.disconnect();
    this.canvas.remove();
  }

  onHit(note: NoteEvent, level = 1): void {
    this.lights.hit(note.midi);
    const key = this.keyboard.get(note.midi);
    if (!key) return;
    this.held.set(note, 0);
    const x = key.x + key.w / 2;
    this.flashes.push({ x, left: theme.flash.ms });
    this.sparks.color = theme.game.sparkColors[level - 1];
    for (let i = 0; i < theme.sparks.perHit * theme.game.sparkBoost[level - 1]; i++) this.sparks.spawn(x, this.lineY, key.w);
  }

  onWrong(midi: number): void {
    this.lights.miss(midi);
    this.sparks.color = theme.sparks.color;
  }

  celebrate(): void {
    const { keys } = this.keyboard;
    this.wave = keys.filter((k) => !k.black)
      .map(({ x, w }) => ({ x: x + w / 2, w, delay: (x / this.width) * theme.game.waveMs }));
  }

  private layout(): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    const keysH = Math.round(h * theme.keyboard.heightRatio);
    this.ctx = ctx;
    this.width = w;
    this.lineY = h - keysH;
    const [low, high] = keyRange(this.lesson.score.notes.map((n) => n.midi));
    this.keyboard = new Keyboard(ctx, low, high, w, this.lineY, keysH);
    const gradient = (hand: Hand, alpha: (offset: number) => number): CanvasGradient => {
      const g = ctx.createLinearGradient(0, 0, 0, this.lineY);
      for (const [offset, color] of theme.bar[hand]) g.addColorStop(offset, withAlpha(color, alpha(offset)));
      return g;
    };
    const solid = (): number => 1;
    // Warstwy poświaty nakładają się, więc każda ma tylko część krycia.
    const glow = (offset: number): number => (theme.glow.alpha / theme.glow.layers) * (0.5 + offset);
    this.bars = { R: gradient('R', solid), L: gradient('L', solid) };
    this.glows = { R: gradient('R', glow), L: gradient('L', glow) };
    this.flashSprite = makeFlash();
    this.room = ctx.createLinearGradient(0, 0, 0, this.lineY);
    for (const [offset, color] of theme.real.room) this.room.addColorStop(offset, color);
  }

  render(state: PracticeState, dtMs: number): void {
    const { ctx, width, lineY } = this;
    this.lights.update(state, dtMs);
    this.updateEffects(state, dtMs);

    ctx.fillStyle = real.on ? this.room : theme.background;
    ctx.fillRect(0, 0, width, lineY);
    ctx.fillStyle = theme.octaveLine;
    for (const key of this.keyboard.keys) {
      if (key.midi % 12 === 0 && key.x > 0) ctx.fillRect(Math.round(key.x), 0, 1, lineY);
    }

    this.drawBars(state);
    if (real.on) this.drawFallboard();
    this.keyboard.draw(this.lights);

    ctx.globalAlpha = theme.hitLineAlpha;
    ctx.fillStyle = theme.hitLine;
    ctx.fillRect(0, lineY - 1, width, 1.5);
    ctx.globalAlpha = 1;
    this.drawEffects();
  }

  /** Lakierowana listwa z filcem nad klawiszami; odbija światło trzymanych nut. */
  private drawFallboard(): void {
    const { ctx, width, lineY } = this, { lacquer, felt, fallboardPx: tall } = theme.real;
    const g = ctx.createLinearGradient(0, lineY - tall, 0, lineY);
    lacquer.forEach((c, i) => g.addColorStop(i / (lacquer.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, lineY - tall, width, tall);
    ctx.fillStyle = felt;
    ctx.fillRect(0, lineY - 2.5, width, 2.5);
    for (const note of this.held.keys()) {
      const key = this.keyboard.get(note.midi)!, x = key.x + key.w / 2, r = this.keyboard.whiteWidth * 2.2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7;
      ctx.drawImage(this.flashSprite, x - r, lineY - tall, r * 2, tall * 2);
      ctx.restore();
    }
  }

  private updateEffects(state: PracticeState, dtMs: number): void {
    for (const [note, rest] of this.held) {
      const ended = note.startBeat + note.durationBeats <= state.playheadBeat;
      const key = this.keyboard.get(note.midi);
      if (!key || ended || !state.pressedKeys.has(note.midi) || !state.hitNoteIds.has(note.id)) {
        this.held.delete(note);
        continue;
      }
      let due = rest + (theme.sparks.perSecondHeld * dtMs) / 1000;
      for (; due >= 1; due--) this.sparks.spawn(key.x + key.w / 2, this.lineY, key.w);
      this.held.set(note, due);
    }
    if (this.wave.length) {
      for (const k of this.wave) k.delay -= dtMs;
      for (const { x, w } of this.wave.filter((k) => k.delay <= 0)) {
        this.flashes.push({ x, left: theme.flash.ms });
        for (let i = 0; i < 12; i++) this.sparks.spawn(x, this.lineY, w);
      }
      this.wave = this.wave.filter((k) => k.delay > 0);
    }
    for (const flash of this.flashes) flash.left -= dtMs;
    this.flashes = this.flashes.filter((f) => f.left > 0);
    this.sparks.update(dtMs);
  }

  private drawEffects(): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const note of this.held.keys()) {
      const key = this.keyboard.get(note.midi)!;
      this.drawFlash(key.x + key.w / 2, theme.flash.holdAlpha, 0.8);
    }
    for (const { x, left } of this.flashes) {
      const t = left / theme.flash.ms;
      this.drawFlash(x, t, 1.15 - 0.3 * t);
    }
    this.sparks.draw(ctx);
    ctx.restore();
  }

  private drawFlash(x: number, alpha: number, scale: number): void {
    const r = theme.flash.radiusKeys * this.keyboard.whiteWidth * scale;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.flashSprite, x - r, this.lineY - r, r * 2, r * 2);
    this.ctx.globalAlpha = 1;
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
      const radius = Math.min(theme.barRadius, w / 3);
      const required = this.isRequired(note);
      if (required) {
        ctx.fillStyle = this.glows[note.hand];
        const { sizePx, layers } = theme.glow;
        for (let layer = 1; layer <= layers; layer++) {
          const g = (sizePx * layer) / layers;
          fillRound(ctx, x - g, bottom - height - g, w + g * 2, height + g * 2, radius + g);
        }
      }
      ctx.globalAlpha = required ? 1 : theme.barOtherHandAlpha;
      ctx.fillStyle = this.bars[note.hand];
      fillRound(ctx, x, bottom - height, w, height, radius);
      if (real.on) this.drawGlass(x, bottom - height, w, height, radius);
      if (this.lesson.noteNames) this.drawName(note.name, key.x + key.w / 2, bottom, w, height);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /** Szklany pasek: połysk z lewej, cień z prawej i jasna krawędź u dołu. */
  private drawGlass(x: number, y: number, w: number, h: number, radius: number): void {
    const { ctx } = this, { glassLight, glassDark, clear } = theme.real;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, clear);
    g.addColorStop(0.14, glassLight);
    g.addColorStop(0.32, clear);
    g.addColorStop(0.6, clear);
    g.addColorStop(1, glassDark);
    ctx.fillStyle = g;
    fillRound(ctx, x, y, w, h, radius);
    ctx.fillStyle = glassLight;
    fillRound(ctx, x + 2, y + h - 3, w - 4, 2, 1);
  }

  /** Litera na dole paska. Obrys sprawia, że widać ją na jasnym i ciemnym tle. */
  private drawName(name: string, x: number, bottom: number, w: number, height: number): void {
    const { ctx } = this;
    const size = Math.max(10, Math.min(15, w * 0.55));
    // Gdy pasek stoi na linii lub ją mija, litera zostaje nad klawiaturą.
    const floor = this.lineY - (real.on ? theme.real.fallboardPx : 0);
    const y = Math.min(bottom, floor) - Math.min(height, size + 8) / 2;
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = theme.noteName.outline;
    ctx.fillStyle = theme.noteName.color;
    ctx.strokeText(name, x, y);
    ctx.fillText(name, x, y);
  }

  private isRequired(note: NoteEvent): boolean {
    return this.lesson.hand === 'both' || note.hand === this.lesson.hand;
  }
}

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Rozbłysk rysujemy raz, a potem tylko skalujemy obrazek. */
function makeFlash(): HTMLCanvasElement {
  const size = 256;
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const ctx = sprite.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const { color, halo } = theme.flash;
  g.addColorStop(0, withAlpha(color, 1));
  g.addColorStop(0.12, withAlpha(color, 0.85));
  g.addColorStop(0.3, withAlpha(halo, 0.32));
  g.addColorStop(0.6, withAlpha(halo, 0.09));
  g.addColorStop(1, withAlpha(halo, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return sprite;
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
