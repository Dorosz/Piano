import { midiName } from '../mic/pitch';
import { svg, text } from '../ui/drawing';
import { theme } from '../views/theme';
import { digit, TINES } from './tines';

const C = theme.drawing;

export type Part = 'języczki' | 'mostek' | 'pudło' | 'otwór';

/** Kalimba tak, jak widzi ją grający: końce języczków, którymi się gra, są na dole. */
export function kalimbaDrawing(options: {
  now?: ReadonlySet<number>; done?: ReadonlySet<number>; marks?: 'names' | 'digits'; labels?: boolean; onPick?(part: Part): void;
} = {}): SVGSVGElement {
  const { now = new Set(), done = new Set(), marks = 'names', labels = false, onPick } = options;
  const tines = TINES.map((midi, i) => {
    // Długość rośnie do środka: im dłuższy, tym niższy dźwięk.
    const x = 47 + i * 19, end = 222 - Math.abs(i - 8) * 9.5;
    const color = now.has(midi) ? C.active : done.has(midi) ? C.good : C.string;
    return `<g><rect x="${x}" y="34" width="15" height="${end - 34}" rx="6" fill="${color}" stroke="${C.hole}"/>
      ${text(x + 7.5, end - 9, marks === 'digits' ? digit(midi)[0] : midiName(midi), 13, `style="fill:${C.hole};font-weight:700"`)}
      ${marks === 'digits' ? [...digit(midi).slice(1)].flatMap((d) => d === '¨' ? [-2.5, 2.5] : [0]).map((dx) => `<circle cx="${x + 7.5 + dx}" cy="${end - 23}" r="1.6" fill="${C.hole}"/>`).join('') : ''}
      ${now.has(midi) ? `<path d="M${x + 7.5} ${end + 5} l-7 11 h14z" fill="${C.active}"/>` : ''}</g>`;
  }).join('');
  const label = (x: number, y: number, s: string, tx: number, ty: number): string => labels
    ? `<line x1="${x}" y1="${y - 5}" x2="${tx}" y2="${ty}" stroke="${C.text}"/>${text(x + (x < 200 ? -30 : 34), y, s)}` : '';
  const node = svg(labels ? 580 : 420, 290, 'Kalimba, 17 języczków', `<g transform="translate(${labels ? 82 : 0} 0)">
    <g data-part="pudło"><path d="M46 14 H374 C394 14 402 26 401 44 L392 206 C388 250 330 282 210 282 C90 282 32 250 28 206 L19 44 C18 26 26 14 46 14Z" fill="${C.wood}" stroke="${C.woodEdge}" stroke-width="4"/></g>
    <g data-part="otwór"><circle cx="210" cy="${labels || onPick ? 254 : 258}" r="17" fill="${C.hole}" stroke="${C.woodEdge}" stroke-width="3"/></g>
    <g data-part="języczki">${tines}</g>
    <g data-part="mostek"><rect x="36" y="46" width="348" height="9" rx="4" fill="${C.nut}"/><rect x="36" y="64" width="348" height="6" rx="3" fill="${C.fret}"/><rect x="36" y="38" width="348" height="38" fill="transparent"/></g>
    ${label(-14, 60, 'mostek', 36, 52)}${label(-14, 150, 'języczki', 70, 130)}${label(424, 254, 'otwór', 228, 252)}${label(424, 190, 'pudło', 388, 196)}</g>`);
  if (onPick) {
    node.addEventListener('click', (e) => {
      const part = (e.target as Element).closest('[data-part]')?.getAttribute('data-part');
      if (part) onPick(part as Part);
    });
  }
  return node;
}

/** Trzymanie: dłonie po bokach, kciuki nad języczkami. */
export function holdDrawing(): SVGSVGElement {
  const hand = (flip: string): string => `<g transform="${flip}" fill="${C.skin}"><rect x="-6" y="96" width="58" height="124" rx="28"/>
    <rect x="22" y="92" width="26" height="92" rx="13" transform="rotate(62 35 128)" stroke="${C.wood}" stroke-width="2"/></g>`;
  return svg(420, 290, 'Jak trzymać kalimbę', `
    <g transform="translate(50 10) scale(.76)">${kalimbaDrawing({ marks: 'names' }).innerHTML}</g>
    ${hand('translate(14 20)')}${hand('translate(406 20) scale(-1 1)')}
    ${text(210, 280, 'kciuki grają, pozostałe palce trzymają z tyłu', 15)}`);
}
