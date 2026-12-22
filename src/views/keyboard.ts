import { drawReal, real, tint } from './real';
import { theme } from './theme';

export interface Key { midi: number; x: number; w: number; black: boolean }

const isBlack = (midi: number): boolean => [1, 3, 6, 8, 10].includes(midi % 12);
/** Czarne klawisze nie leżą dokładnie pośrodku między białymi. */
const BLACK_SHIFT: Record<number, number> = { 1: -0.1, 3: 0.1, 6: -0.13, 8: 0, 10: 0.13 };

/** Zakres od C do C obejmujący wszystkie nuty, najmniej 3 oktawy. */
export function keyRange(midis: number[]): [number, number] {
  let low = 60, high = 72;
  if (midis.length) {
    low = Math.floor(Math.min(...midis) / 12) * 12;
    high = Math.ceil(Math.max(...midis) / 12) * 12;
  }
  while (high - low < 36) {
    if ((low + high) / 2 > 60 || high >= 108) low -= 12;
    else high += 12;
  }
  return [Math.max(21, low), Math.min(108, high)];
}

export interface KeyStyle {
  /** Klawisze trafione i nadal trzymane. */
  lit: Set<number>;
  pressed: Set<number>;
  expected: Set<number>;
  /** Czas (ms), jaki został do końca czerwonego błysku. */
  wrong: Map<number, number>;
  timeMs: number;
}

export class Keyboard {
  readonly keys: Key[] = [];
  readonly whiteWidth: number;
  private byMidi = new Map<number, Key>();
  private white: CanvasGradient;
  private black: CanvasGradient;
  private litWhite: CanvasGradient;
  private litBlack: CanvasGradient;
  private spill: CanvasGradient;
  private blackH: number;

  constructor(private ctx: CanvasRenderingContext2D, low: number, high: number, width: number,
    private y: number, private h: number) {
    let whites = 0;
    for (let m = low; m <= high; m++) if (!isBlack(m)) whites++;
    this.whiteWidth = width / whites;
    let x = 0;
    for (let m = low; m <= high; m++) {
      const black = isBlack(m);
      const w = black ? this.whiteWidth * 0.6 : this.whiteWidth;
      const key: Key = black
        ? { midi: m, w, black, x: x - w / 2 + BLACK_SHIFT[m % 12] * this.whiteWidth }
        : { midi: m, w, black, x };
      if (!black) x += this.whiteWidth;
      this.keys.push(key);
      this.byMidi.set(m, key);
    }
    const k = theme.keyboard;
    this.blackH = h * 0.62;
    const gradient = (height: number, top: string, bottom: string): CanvasGradient => {
      const g = ctx.createLinearGradient(0, y, 0, y + height);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      return g;
    };
    this.white = gradient(h, k.whiteTop, k.whiteBottom);
    this.black = gradient(this.blackH, k.blackTop, k.blackBottom);
    this.litWhite = gradient(h, k.lit, k.litBottom);
    this.litBlack = gradient(this.blackH, k.lit, k.litBottom);
    this.spill = gradient(h, k.lit, 'rgba(0,0,0,0)');
  }

  /** Klawisz w tym miejscu. Im niżej na klawiszu, tym mocniejsze uderzenie. */
  at(x: number, y: number): { id: number; midi: number; velocity: number } | undefined {
    const down = y - this.y;
    if (down < 0) return undefined;
    const inside = (k: Key): boolean => x >= k.x && x < k.x + k.w;
    const key = (down < this.blackH ? this.keys.find((k) => k.black && inside(k)) : undefined) ?? this.keys.find((k) => !k.black && inside(k));
    if (!key) return undefined;
    const depth = Math.min(1, down / (key.black ? this.blackH : this.h));
    return { id: key.midi, midi: key.midi, velocity: Math.round(25 + 90 * depth) };
  }

  get(midi: number): Key | undefined { return this.byMidi.get(midi); }

  draw(style: KeyStyle): void {
    if (real.on) { this.drawRealistic(style); return; }
    const { ctx, y, h } = this;
    const k = theme.keyboard;
    ctx.fillStyle = k.whiteGap;
    ctx.fillRect(0, y, this.keys[this.keys.length - 1].x + this.whiteWidth, h);
    for (const key of this.keys) if (!key.black) this.drawKey(key, style);

    // Słaby odblask na sąsiednich białych klawiszach.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = this.spill;
    for (const midi of style.lit) {
      const key = this.byMidi.get(midi);
      if (key) ctx.fillRect(key.x - this.whiteWidth, y, key.w + this.whiteWidth * 2, h);
    }
    ctx.restore();

    if (this.whiteWidth > 14) {
      ctx.fillStyle = k.label;
      ctx.font = `600 ${Math.min(12, this.whiteWidth * 0.4)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const key of this.keys) {
        if (key.midi % 12 === 0) ctx.fillText(`C${key.midi / 12 - 1}`, key.x + key.w / 2, y + h - 7);
      }
    }
    for (const key of this.keys) if (key.black) this.drawKey(key, style);
  }

  /** Klawisze z renderu: wciśnięty jest niżej, a światło nuty barwi go i rozlewa się na sąsiednie. */
  private drawRealistic(style: KeyStyle): void {
    const { ctx, y, h, blackH } = this;
    const k = theme.keyboard, r = theme.real;
    const width = this.keys[this.keys.length - 1].x + this.whiteWidth;
    ctx.fillStyle = r.bed;
    ctx.fillRect(0, y, width, h);
    const down = (key: Key): boolean => style.lit.has(key.midi) || style.pressed.has(key.midi);
    const glow = (key: Key, x: number, w: number, tall: number): void => {
      if (style.lit.has(key.midi)) tint(ctx, k.lit, key.black ? 0.6 : 0.85, x, y, w, tall, key.black);
      if (style.expected.has(key.midi)) tint(ctx, k.expected, (key.black ? 0.45 : 0.6) * (0.7 + 0.3 * Math.sin(style.timeMs / 220)), x, y, w, tall, key.black);
      const wrong = style.wrong.get(key.midi);
      if (wrong !== undefined) tint(ctx, k.wrong, Math.max(0, wrong / k.wrongMs), x, y, w, tall, key.black);
    };
    for (const key of this.keys) {
      if (key.black) continue;
      const low = down(key) ? 3 : 0, x = key.x + 0.5, w = key.w - 1;
      drawReal(ctx, low ? 'whiteDown' : 'white', x, y - 2 + low, w, h - 2);
      glow(key, x, w, h - 4 + low);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = this.spill;
    for (const midi of style.lit) {
      const key = this.byMidi.get(midi);
      if (key) ctx.fillRect(key.x - this.whiteWidth, y, key.w + this.whiteWidth * 2, h);
    }
    ctx.restore();
    if (this.whiteWidth > 14) {
      ctx.fillStyle = k.label;
      ctx.font = `600 ${Math.min(12, this.whiteWidth * 0.4)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (const key of this.keys) if (key.midi % 12 === 0) ctx.fillText(`C${key.midi / 12 - 1}`, key.x + key.w / 2, y + h * 0.9 - 6);
    }
    for (const key of this.keys) {
      if (!key.black) continue;
      const low = down(key), cast = Math.min(low ? 1.5 : 4, this.whiteWidth * 0.12);
      ctx.fillStyle = r.blackShadow;
      ctx.fillRect(key.x + 1, y, key.w + cast - 1, blackH + cast);
      drawReal(ctx, low ? 'blackDown' : 'black', key.x, y - 1, key.w, blackH + (low ? 0 : 1));
      glow(key, key.x + 1, key.w - 2, blackH - 1);
    }
    // Cień klapy nad klawiszami.
    const shade = ctx.createLinearGradient(0, y, 0, y + h * 0.16);
    shade.addColorStop(0, r.keyShade);
    shade.addColorStop(1, r.clear);
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, width, h * 0.16);
  }

  private drawKey(key: Key, style: KeyStyle): void {
    const { ctx, y } = this;
    const k = theme.keyboard;
    const x = key.black ? key.x : key.x + 0.5;
    const w = key.black ? key.w : key.w - 1;
    const h = key.black ? this.blackH : this.h - 1;
    ctx.fillStyle = key.black ? this.black : this.white;
    if (style.lit.has(key.midi)) ctx.fillStyle = key.black ? this.litBlack : this.litWhite;
    else if (style.pressed.has(key.midi)) ctx.fillStyle = k.pressed;
    ctx.fillRect(x, y, w, h);

    if (style.expected.has(key.midi)) {
      ctx.globalAlpha = k.expectedAlpha * (0.6 + 0.4 * Math.sin(style.timeMs / 220));
      ctx.fillStyle = k.expected;
      ctx.fillRect(x, y, w, h);
    }
    const wrong = style.wrong.get(key.midi);
    if (wrong !== undefined) {
      ctx.globalAlpha = Math.max(0, wrong / k.wrongMs);
      ctx.fillStyle = k.wrong;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }
}

/** Dopasowuje canvas do jego rozmiaru na ekranie i zwraca wymiary w pikselach CSS. */
export function fitCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
