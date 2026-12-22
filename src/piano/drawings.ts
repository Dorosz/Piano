import { midiName } from '../mic/pitch';
import { svg, text } from '../ui/drawing';
import { theme } from '../views/theme';
import { BASS, TREBLE } from './clefs';

const C = theme.drawing;
const isBlack = (midi: number): boolean => [1, 3, 6, 8, 10].includes(midi % 12);

export type Part = 'białe' | 'czarne' | 'pulpit' | 'przyciski' | 'pedał';

/** Pianino cyfrowe na statywie, widziane od strony grającego. */
export function pianoDrawing(labels: boolean, onPick?: (part: Part) => void): SVGSVGElement {
  const whites = Array.from({ length: 28 }, (_, i) => 62 + i * 17);
  const blacks = whites.slice(0, -1).filter((_, i) => ![2, 6].includes(i % 7));
  const label = (x: number, y: number, s: string, tx: number, ty: number): string => labels
    ? `<line x1="${x}" y1="${y < ty ? y + 5 : y - 13}" x2="${tx}" y2="${ty}" stroke="${C.muted}"/>${text(x, y, s)}` : '';
  const node = svg(600, 300, 'Pianino cyfrowe', `
    <path d="M90 196 L78 286 M510 196 L522 286" stroke="${C.trousers}" stroke-width="12"/><rect x="82" y="232" width="436" height="8" fill="${C.trousers}"/>
    <g data-part="pulpit"><path d="M190 88 L206 22 H394 L410 88Z" fill="${C.neck}" stroke="${C.fret}" stroke-width="2"/><rect x="232" y="34" width="62" height="50" fill="${C.nut}"/><rect x="300" y="34" width="62" height="50" fill="${C.nut}"/>
      <path d="M240 46 H286 M240 56 H286 M240 66 H286 M308 46 H354 M308 56 H354 M308 66 H354" stroke="${C.fret}" stroke-width="2"/></g>
    <rect x="40" y="88" width="520" height="112" rx="6" fill="${C.blackKey}" stroke="${C.muted}" stroke-width="2"/>
    <g data-part="przyciski"><rect x="58" y="92" width="150" height="24" fill="transparent"/>${[70, 92, 114, 136, 158, 180].map((x) => `<rect x="${x}" y="99" width="14" height="8" rx="3" fill="${C.fret}"/>`).join('')}</g>
    <g data-part="białe">${whites.map((x) => `<rect x="${x}" y="120" width="16" height="72" rx="2" fill="${C.whiteKey}"/>`).join('')}</g>
    <g data-part="czarne">${blacks.map((x) => `<rect x="${x + 11.5}" y="120" width="10" height="44" rx="2" fill="${C.blackKey}" stroke="${C.muted}"/>`).join('')}</g>
    <g data-part="pedał"><rect x="262" y="246" width="76" height="46" fill="transparent"/><rect x="276" y="272" width="48" height="16" rx="4" fill="${C.blackKey}" stroke="${C.fret}" stroke-width="2"/><rect x="288" y="250" width="24" height="26" rx="7" fill="${C.string}"/></g>
    ${label(84, 66, 'przyciski', 100, 97)}${label(470, 40, 'pulpit na nuty', 400, 52)}${label(180, 262, 'białe klawisze', 172, 186)}
    ${label(440, 262, 'czarne klawisze', 428, 160)}${label(380, 294, 'pedał', 328, 280)}`);
  if (onPick) {
    node.addEventListener('click', (e) => {
      const part = (e.target as Element).closest('[data-part]')?.getAttribute('data-part');
      if (part) onPick(part as Part);
    });
  }
  return node;
}

export interface Mark { midi: number; label?: string; color?: 'active' | 'good' | 'warn' }

/** Kawałek klawiatury z zaznaczonymi klawiszami. Wciśnięte klawisze podświetla CSS po `data-midi`. */
export function keysDrawing(low: number, high: number, marks: Mark[] = [], names = false): SVGSVGElement {
  const w = 40, h = 150;
  const byMidi = new Map(marks.map((m) => [m.midi, m]));
  const whites: string[] = [], blacks: string[] = [];
  let x = 4;
  for (let midi = low; midi <= high; midi++) {
    const black = isBlack(midi), mark = byMidi.get(midi);
    const kw = black ? 24 : w - 2, kx = black ? x - 13 : x, kh = black ? 94 : h;
    const fill = mark ? C[mark.color ?? 'active'] : black ? C.blackKey : C.whiteKey;
    const label = mark?.label ?? (names && !black ? midiName(midi) : '');
    (black ? blacks : whites).push(`<rect data-midi="${midi}" x="${kx}" y="4" width="${kw}" height="${kh}" rx="3" fill="${fill}" stroke="${black ? C.muted : C.hole}"/>`
      + (label ? `<text x="${kx + kw / 2}" y="${black ? 86 : h - 8}" fill="${black && !mark ? C.text : C.hole}" font-size="${black ? 12 : 18}" font-weight="700" text-anchor="middle" pointer-events="none">${label}</text>` : ''));
    if (!black) x += w;
  }
  return svg(x + 4, h + 10, 'Klawisze', whites.join('') + blacks.join(''));
}

/** Cała klawiatura 88 klawiszy z podpisanymi C. */
export function wholeKeyboard(target: number): SVGSVGElement {
  const w = 12;
  const whites: string[] = [], blacks: string[] = [];
  let x = 2;
  for (let midi = 21; midi <= 108; midi++) {
    if (isBlack(midi)) {
      blacks.push(`<rect data-midi="${midi}" x="${x - 4}" y="30" width="7" height="44" fill="${C.blackKey}"/>`);
      continue;
    }
    const isC = midi % 12 === 0;
    whites.push(`<rect data-midi="${midi}" x="${x}" y="30" width="${w - 1}" height="72" fill="${midi === target ? C.active : isC ? C.string : C.whiteKey}"/>`
      + (isC ? `<text x="${x + w / 2}" y="${midi === target ? 24 : 122}" fill="${midi === target ? C.active : C.muted}" font-size="${midi === target ? 20 : 13}" font-weight="700" text-anchor="middle">${midi === target ? 'środkowe C' : 'C'}</text>` : ''));
    x += w;
  }
  return svg(x + 2, 130, 'Cała klawiatura', whites.join('') + blacks.join(''));
}

const STEPS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

/** Pięciolinia z białymi klawiszami jako nutami. */
export function staffDrawing(clef: 'treble' | 'bass', midis: number[], done: number, fingers?: number[]): SVGSVGElement {
  const top = 46;
  // Dolna linia: E4 w kluczu wiolinowym, G2 w basowym.
  const base = clef === 'treble' ? 30 : 18;
  const y = (midi: number): number => top + 40 - (Math.floor(midi / 12 - 1) * 7 + STEPS[midi % 12] - base) * 5;
  const width = 76 + midis.length * 46;
  return svg(width, 140, clef === 'treble' ? 'Klucz wiolinowy' : 'Klucz basowy', `
    <rect width="${width}" height="140" rx="8" fill="${theme.sheet.background}"/>
    ${[0, 1, 2, 3, 4].map((i) => `<line x1="10" y1="${top + i * 10}" x2="${width - 10}" y2="${top + i * 10}" stroke="${C.muted}"/>`).join('')}
    <path transform="translate(18 ${top})" d="${clef === 'treble' ? TREBLE : BASS}" fill="${C.hole}"/>
    ${midis.map((midi, i) => {
      const x = 84 + i * 46, ny = y(midi), up = ny > top + 20;
      const color = i < done ? theme.sheet.done : i === done ? theme.sheet.cursor : C.hole;
      const ledger = ny >= top + 50 ? `<line x1="${x - 13}" y1="${top + 50}" x2="${x + 13}" y2="${top + 50}" stroke="${C.muted}"/>`
        : ny <= top - 10 ? `<line x1="${x - 13}" y1="${top - 10}" x2="${x + 13}" y2="${top - 10}" stroke="${C.muted}"/>` : '';
      return `${ledger}<ellipse cx="${x}" cy="${ny}" rx="6.8" ry="4.9" transform="rotate(-20 ${x} ${ny})" fill="${color}"/>
        <line x1="${up ? x + 6.2 : x - 6.2}" y1="${ny + (up ? -2 : 2)}" x2="${up ? x + 6.2 : x - 6.2}" y2="${ny + (up ? -33 : 33)}" stroke="${color}" stroke-width="1.6"/>
        <text x="${x}" y="132" fill="${color}" font-size="15" font-weight="700" text-anchor="middle">${fingers ? fingers[i] : midiName(midi)}</text>`;
    }).join('')}`);
}

/** Wartości nut: kształt, nazwa i liczba uderzeń. */
export function valuesDrawing(active: number): SVGSVGElement {
  const values: [string, string, string][] = [['cała nuta', '4', 'o'], ['półnuta', '2', 'o|'], ['ćwierćnuta', '1', '.|'], ['ósemka', '½', '.|>']];
  return svg(440, 150, 'Wartości nut', `<rect width="440" height="150" rx="8" fill="${theme.sheet.background}"/>${values.map(([name, beats, shape], i) => {
    const x = 58 + i * 108, color = i === active ? theme.sheet.cursor : C.hole, hollow = shape[0] === 'o';
    return `<ellipse cx="${x}" cy="72" rx="12" ry="8.5" transform="rotate(-18 ${x} 72)" fill="${hollow ? 'none' : color}" stroke="${color}" stroke-width="3.5"/>
      ${shape.includes('|') ? `<line x1="${x + 11.5}" y1="69" x2="${x + 11.5}" y2="18" stroke="${color}" stroke-width="3"/>` : ''}
      ${shape.includes('>') ? `<path d="M${x + 12} 18 C${x + 14} 34 ${x + 32} 36 ${x + 25} 56" fill="none" stroke="${color}" stroke-width="4"/>` : ''}
      <text x="${x}" y="110" fill="${color}" font-size="16" font-weight="600" text-anchor="middle">${name}</text><text x="${x}" y="134" fill="${color}" font-size="17" font-weight="700" text-anchor="middle">${beats}</text>`;
  }).join('')}`);
}

/** Postawa przy pianinie, widok z boku. */
export function postureDrawing(): SVGSVGElement {
  const limb = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  return svg(340, 260, 'Jak siedzieć przy pianinie', `
    <rect x="196" y="122" width="120" height="26" rx="3" fill="${C.blackKey}" stroke="${C.muted}" stroke-width="2"/><rect x="198" y="116" width="62" height="7" fill="${C.whiteKey}"/>
    <path d="M288 116 L306 62" stroke="${C.fret}" stroke-width="5"/><path d="M296 148 V244 M276 244 H318" stroke="${C.trousers}" stroke-width="9"/>
    <rect x="56" y="170" width="74" height="13" rx="5" fill="${C.woodEdge}"/><path d="M66 183 L60 244 M120 183 L126 244" stroke="${C.woodEdge}" stroke-width="7"/>
    <circle cx="112" cy="38" r="20" fill="${C.skin}"/>
    <path d="M106 66 L102 154" stroke="${C.cloth}" stroke-width="38" ${limb}/>
    <path d="M106 160 L184 164 L180 232" stroke="${C.trousers}" stroke-width="21" ${limb}/><path d="M176 240 H206" stroke="${C.nut}" stroke-width="10" ${limb}/>
    <path d="M108 78 L128 116 L190 114" stroke="${C.skin}" stroke-width="13" ${limb}/><path d="M190 113 C200 102 212 104 214 114" stroke="${C.skin}" stroke-width="8" ${limb}/>
    <path d="M72 58 V160" stroke="${C.active}" stroke-width="2.5" stroke-dasharray="6 5"/><path d="M128 131 H192" stroke="${C.active}" stroke-width="2.5" stroke-dasharray="6 5"/>
    ${text(42, 52, 'plecy')}${text(42, 68, 'proste')}${text(222, 26, 'łokieć na wysokości')}${text(222, 44, 'klawiszy')}<path d="M196 50 L134 112" stroke="${C.muted}"/>`);
}

/** Pedał z boku: puszczony albo wciśnięty. */
export function pedalDrawing(down: boolean): SVGSVGElement {
  return svg(320, 180, down ? 'Pedał wciśnięty' : 'Pedał puszczony', `
    <rect x="30" y="150" width="260" height="8" fill="${C.muted}"/><rect x="176" y="112" width="96" height="38" rx="6" fill="${C.blackKey}" stroke="${C.fret}" stroke-width="2"/>
    <g transform="rotate(${down ? -4 : 8} 190 128)"><rect x="92" y="121" width="100" height="12" rx="6" fill="${down ? C.good : C.string}"/>
      <path d="M44 122 C44 104 60 100 78 102 L128 112 V121 H44Z" fill="${C.trousers}"/><path d="M50 106 L46 44" stroke="${C.trousers}" stroke-width="26" stroke-linecap="round"/></g>
    ${text(224, 92, down ? 'wciśnięty: dźwięki trwają' : 'puszczony', 15)}`);
}
