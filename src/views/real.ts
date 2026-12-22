import { theme } from './theme';

/** Obrazki z `public/real/`, wyrenderowane w Blenderze. */
const NAMES = ['neck', 'wood', 'ebony', 'white', 'whiteDown', 'black', 'blackDown', 'tine', 'rod', 'tube', 'hole', 'finger'] as const;
export type RealName = typeof NAMES[number];

const images = new Map<RealName, HTMLImageElement>();
/** Obrazki w docelowym rozmiarze: rysowanie klatki to wtedy zwykłe kopiowanie. */
const scaled = new Map<string, HTMLCanvasElement>();
let wanted = false, loading = false, loaded = false;

/** Realistyczny wygląd instrumentów. Zanim obrazki się wczytają, zostaje prosty. */
export const real = {
  get on(): boolean { return wanted && loaded; },
  set(on: boolean): void {
    wanted = on;
    if (!on || loading) return;
    loading = true;
    Promise.all(NAMES.map(async (name) => {
      const img = new Image();
      img.src = `real/${name}.webp`;
      await img.decode();
      images.set(name, img);
    })).then(() => { loaded = true; }, (e: unknown) => { loading = false; console.error('PianoTrainer: obrazki instrumentów', e); });
  },
};

export function drawReal(ctx: CanvasRenderingContext2D, name: RealName, x: number, y: number, w: number, h: number): void {
  const scale = ctx.getTransform().a || 1;
  const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
  const key = `${name} ${pw} ${ph}`;
  let small = scaled.get(key);
  if (!small) {
    if (scaled.size > 80) scaled.clear();
    small = document.createElement('canvas');
    small.width = pw;
    small.height = ph;
    const g = small.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(images.get(name)!, 0, 0, pw, ph);
    scaled.set(key, small);
  }
  ctx.drawImage(small, x, y, w, h);
}

/** Barwi to, co już narysowane: jasne części przyjmują kolor, a cienie zostają. */
export function tint(ctx: CanvasRenderingContext2D, color: string, alpha: number, x: number, y: number, w: number, h: number, light = false): void {
  ctx.save();
  ctx.globalCompositeOperation = light ? 'screen' : 'multiply';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** Struna z połyskiem i cieniem na drewnie. Basowe (4–6) są owijane metalem. */
export function drawString(ctx: CanvasRenderingContext2D, no: number, x: number, y: number, w: number, active = false): void {
  const thick = 1.4 + no * 0.55, { stringShadow, nylon, wound } = theme.real;
  ctx.fillStyle = stringShadow;
  ctx.fillRect(x, y + thick * 0.5 + 1, w, thick);
  const g = ctx.createLinearGradient(0, y - thick / 2, 0, y + thick / 2);
  const [edge, shine] = no > 3 ? wound : nylon;
  g.addColorStop(0, edge);
  g.addColorStop(0.35, active ? theme.keyboard.lit : shine);
  g.addColorStop(1, edge);
  ctx.fillStyle = g;
  ctx.fillRect(x, y - thick / 2, w, thick);
}
