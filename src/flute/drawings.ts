import { midiName } from '../mic/pitch';
import { svg, text } from '../ui/drawing';
import { drawReal, real, tint } from '../views/real';
import { theme } from '../views/theme';
import { fingering } from './fingering';

const C = theme.drawing;

export type Part = 'ustnik' | 'okienko' | 'kciuk' | 'otwory' | 'stopka';
const HOLES = [176, 206, 236, 276, 306, 336, 372];

/** Flet od przodu, ustnik po lewej. Otwór kciuka jest z tyłu, więc rysujemy go pod spodem. */
export function fluteDrawing(options: { midi?: number; labels?: boolean; onPick?(part: Part): void } = {}): SVGSVGElement {
  const { midi, labels = false, onPick } = options;
  const grip = midi === undefined ? undefined : fingering(midi);
  const hole = (x: number, y: number, n: string, state: 'closed' | 'half' | 'open', r = 11): string => `
    <circle cx="${x}" cy="${y}" r="${r}" fill="${state === 'closed' ? C.active : C.hole}" stroke="${grip && state !== 'open' ? C.active : C.muted}" stroke-width="2"/>
    ${state === 'half' ? `<path d="M${x - r} ${y} A${r} ${r} 0 0 0 ${x + r} ${y}Z" fill="${C.active}"/>` : ''}
    ${grip ? `<text x="${x}" y="${y + 5}" fill="${state === 'closed' ? C.hole : C.text}" font-size="14" font-weight="700" text-anchor="middle">${n}</text>` : ''}`;
  const label = (s: string, x: number, y: number, tx: number, ty: number): string => labels
    ? `<line x1="${x}" y1="${y < 80 ? y + 5 : y - 13}" x2="${tx}" y2="${ty}" stroke="${C.text}"/>${text(x, y, s, 14)}` : '';
  const node = svg(440, 180, midi === undefined ? 'Flet prosty' : `Chwyt na ${midiName(midi)}`, `
    <g data-part="ustnik"><path d="M8 84 Q8 74 26 72 L70 66 V104 L26 98 Q8 96 8 90Z" fill="${C.nut}" stroke="${C.woodEdge}" stroke-width="2"/></g>
    <rect x="68" y="62" width="76" height="46" rx="8" fill="${C.nut}" stroke="${C.woodEdge}" stroke-width="2"/>
    <g data-part="okienko"><rect x="76" y="66" width="34" height="38" fill="transparent"/><path d="M82 76 h16 v18 h-16z" fill="${C.hole}"/><path d="M98 76 l12 4 v10 l-12 4z" fill="${C.wood}"/></g>
    <rect x="142" y="66" width="214" height="38" fill="${C.nut}" stroke="${C.woodEdge}" stroke-width="2"/>
    <g data-part="stopka"><path d="M354 60 h40 l34 -4 v58 l-34 -4 h-40z" fill="${C.nut}" stroke="${C.woodEdge}" stroke-width="2"/></g>
    <g data-part="otwory">${HOLES.map((x, i) => hole(x, 85, String(i + 1), !grip ? 'open' : grip.holes.includes(String(i + 1)) ? 'closed' : 'open')).join('')}</g>
    <g data-part="kciuk"><path d="M160 104 V122" stroke="${C.muted}" stroke-dasharray="3 3"/>${hole(160, 134, 'K', grip?.thumb ?? 'open')}</g>
    ${grip ? `${text(205, 50, 'lewa ręka', 14)}${text(322, 50, 'prawa ręka', 14)}${text(245, 139, 'kciuk, z tyłu fletu', 13)}
      ${text(400, 160, midiName(midi!), 34, 'font-weight="700"')}` : ''}
    ${label('ustnik', 34, 30, 34, 72)}${label('okienko', 96, 146, 94, 96)}${label('otwory na palce', 262, 30, 262, 72)}${label('stopka', 398, 30, 398, 58)}
    ${labels ? text(262, 139, 'otwór na kciuk, z tyłu', 14) : ''}`);
  if (onPick) {
    node.addEventListener('click', (e) => {
      const part = (e.target as Element).closest('[data-part]')?.getAttribute('data-part');
      if (part) onPick(part as Part);
    });
  }
  return node;
}

/** Klawisz fletu na ekranie: nazwa dźwięku i chwyt, który trzeba by złapać na prawdziwym flecie. */
export function drawFluteKey(ctx: CanvasRenderingContext2D, midi: number, x: number, y: number, w: number, h: number, color: string): void {
  const { thumb, holes } = fingering(midi);
  if (real.on) {
    drawReal(ctx, 'tube', x, y, w, h);
    if (color !== C.nut) tint(ctx, color, 0.75, x, y, w, h);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  const name = 20, step = (h - name - 6) / 7, r = Math.min(step * 0.42, w * 0.16);
  const dot = (cx: number, cy: number, state: 'closed' | 'half' | 'open'): void => {
    if (real.on) {
      // Zakryty otwór ma na sobie opuszek palca; przy połówce widać pół otworu.
      const size = r * 1.25;
      if (state !== 'closed') drawReal(ctx, 'hole', cx - size, cy - size, size * 2, size * 2);
      if (state !== 'open') drawReal(ctx, 'finger', cx - size, cy - size + (state === 'half' ? size : 0), size * 2, size * 2);
      return;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 7);
    ctx.strokeStyle = C.hole;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    if (state === 'open') return;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, state === 'half' ? Math.PI : 7);
    ctx.fillStyle = C.hole;
    ctx.fill();
  };
  dot(x + w * 0.24, y + 6 + step * 0.5, thumb);
  for (let i = 0; i < 7; i++) dot(x + w * 0.6, y + 6 + step * (i + 0.5), holes.includes(String(i + 1)) ? 'closed' : 'open');
  ctx.font = `700 ${Math.min(15, w * 0.36)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.hole;
  ctx.fillText(midiName(midi) + (midi >= 84 ? '˙' : ''), x + w / 2, y + h - name / 2);
}
