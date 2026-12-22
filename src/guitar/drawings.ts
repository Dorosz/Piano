import { theme } from '../views/theme';
import { STRINGS } from './strings';

const C = theme.guitar;
const NS = 'http://www.w3.org/2000/svg';

/** Rysunek SVG z tekstu. Treść pochodzi wyłącznie z tego pliku. */
function svg(width: number, height: number, label: string, body: string): SVGSVGElement {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', `0 0 ${width} ${height}`);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', label);
  node.innerHTML = body;
  return node;
}
const text = (x: number, y: number, s: string, size = 15, extra = ''): string =>
  `<text x="${x}" y="${y}" fill="${C.text}" font-size="${size}" text-anchor="middle" ${extra}>${s}</text>`;
/** Grubość struny: 6 najgrubsza. */
const thick = (no: number): number => 1 + no * 0.45;

export type Part = 'główka' | 'klucze' | 'siodełko' | 'gryf' | 'progi' | 'pudło' | 'otwór' | 'mostek';

/** Cała gitara, główka po lewej: najcieńsza struna u góry, tak jak w tabulaturze. */
export function guitarDrawing(labels: boolean, onPick?: (part: Part) => void): SVGSVGElement {
  const y = (no: number): number => 103 + no * 5;
  const pegs = [30, 52, 74].map((x) => `<rect x="${x}" y="78" width="7" height="16" rx="3"/><rect x="${x}" y="146" width="7" height="16" rx="3"/>`).join('');
  const frets = Array.from({ length: 12 }, (_, i) => 108 + 212 * (1 - 2 ** (-(i + 1) / 12)) * 1.9);
  const label = (x: number, ly: number, s: string, tx: number, ty: number): string => labels
    ? `<line x1="${x}" y1="${ly < 120 ? ly + 5 : ly - 14}" x2="${tx}" y2="${ty}" stroke="${C.muted}"/>${text(x, ly, s)}` : '';
  const node = svg(600, 240, 'Gitara klasyczna', `
    <g data-part="pudło"><path d="M318 120 C318 62 352 48 390 60 C418 69 432 66 456 48 C510 14 582 48 582 120 C582 192 510 226 456 192 C432 174 418 171 390 180 C352 192 318 178 318 120Z" fill="${C.wood}" stroke="${C.woodEdge}" stroke-width="3"/></g>
    <g data-part="otwór"><circle cx="396" cy="120" r="34" fill="${C.hole}" stroke="${C.woodEdge}" stroke-width="5"/></g>
    <g data-part="mostek"><rect x="500" y="84" width="17" height="72" rx="3" fill="${C.neck}"/><rect x="505" y="98" width="3" height="44" fill="${C.nut}"/></g>
    <g data-part="klucze" fill="${C.nut}"><rect x="22" y="70" width="70" height="28" fill="transparent"/><rect x="22" y="142" width="70" height="28" fill="transparent"/>${pegs}</g>
    <g data-part="główka"><path d="M16 96 H92 L106 104 V136 L92 144 H16 L10 120Z" fill="${C.woodEdge}"/><rect x="26" y="106" width="60" height="8" rx="4" fill="${C.hole}"/><rect x="26" y="126" width="60" height="8" rx="4" fill="${C.hole}"/></g>
    <g data-part="gryf"><rect x="106" y="102" width="262" height="36" fill="${C.neck}"/></g>
    <g data-part="progi" stroke="${C.fret}" stroke-width="2">${frets.filter((x) => x < 366).map((x) => `<line x1="${x}" y1="102" x2="${x}" y2="138"/>`).join('')}</g>
    <g data-part="siodełko"><rect x="98" y="92" width="16" height="56" fill="transparent"/><rect x="104" y="101" width="5" height="38" fill="${C.nut}"/></g>
    <g stroke="${C.string}" pointer-events="none">${STRINGS.map((s) => `<line x1="106" y1="${y(s.no)}" x2="507" y2="${y(s.no)}" stroke-width="${thick(s.no) * 0.55}"/>`).join('')}</g>
    ${label(60, 200, 'klucze', 56, 164)}${label(50, 40, 'główka', 50, 96)}${label(118, 64, 'siodełko', 107, 100)}
    ${label(190, 40, 'gryf', 190, 101)}${label(230, 200, 'progi', 214, 139)}${label(396, 32, 'otwór', 396, 86)}
    ${label(540, 232, 'mostek', 510, 157)}${label(340, 226, 'pudło', 366, 178)}`);
  if (onPick) {
    node.addEventListener('click', (e) => {
      const part = (e.target as Element).closest('[data-part]')?.getAttribute('data-part');
      if (part) onPick(part as Part);
    });
  }
  return node;
}

/** Miejsce klucza na główce: po trzy z każdej strony, najbliżej gryfu skrajne struny. */
const pegX = (no: number): number => ({ 6: 190, 5: 130, 4: 70, 1: 190, 2: 130, 3: 70 })[no]!;

/** Główka z zaznaczonym kluczem jednej struny. */
export function headDrawing(active?: number, tuned: ReadonlySet<number> = new Set()): SVGSVGElement {
  const color = (no: number): string => no === active ? C.active : tuned.has(no) ? C.good : C.string;
  return svg(330, 200, active ? `Klucz struny ${active}` : 'Główka gitary', `
    <path d="M30 50 H222 L252 66 V134 L222 150 H30 L20 100Z" fill="${C.woodEdge}"/>
    <rect x="48" y="68" width="164" height="18" rx="9" fill="${C.hole}"/><rect x="48" y="114" width="164" height="18" rx="9" fill="${C.hole}"/>
    <rect x="252" y="64" width="78" height="72" fill="${C.neck}"/><rect x="249" y="62" width="8" height="76" fill="${C.nut}"/>
    ${STRINGS.map((s) => {
      const top = s.no <= 3, x = pegX(s.no), y = 62 + s.no * 11;
      const on = s.no === active;
      return `<path d="M330 ${y} H253 L${x} ${top ? 77 : 123}" fill="none" stroke="${color(s.no)}" stroke-width="${thick(s.no) * (on ? 1.3 : 0.8)}"/>
        <rect x="${x - 4}" y="${top ? 24 : 150}" width="8" height="26" fill="${color(s.no)}"/>
        <rect x="${x - 13}" y="${top ? 6 : 164}" width="26" height="24" rx="9" fill="${color(s.no)}" ${on ? `stroke="${C.text}" stroke-width="2"` : ''}/>
        <text x="${x}" y="${top ? 23 : 181}" fill="${C.hole}" font-size="15" font-weight="700" text-anchor="middle">${s.name}</text>`;
    }).join('')}`);
}

export interface Dot { string: number; fret: number; finger?: number }

/** Początek gryfu. Struna 1 u góry; `dot` to miejsce docisku, próg 0 to struna pusta. */
export function fretboardDrawing(options: { dot?: Dot; frets?: number; names?: boolean; lit?: ReadonlySet<number> } = {}): SVGSVGElement {
  const { dot, frets = 4, names = true, lit = new Set() } = options;
  const left = 62, step = 82, width = left + frets * step + 12;
  const y = (no: number): number => 6 + no * 24;
  const color = (no: number): string => lit.has(no) ? C.good : no === dot?.string ? C.active : C.string;
  return svg(width, 186, dot ? `Struna ${dot.string}, próg ${dot.fret}` : 'Gryf', `
    <rect x="${left}" y="18" width="${frets * step}" height="144" fill="${C.neck}"/><rect x="${left - 5}" y="16" width="7" height="148" fill="${C.nut}"/>
    ${Array.from({ length: frets }, (_, i) => `<line x1="${left + (i + 1) * step}" y1="18" x2="${left + (i + 1) * step}" y2="162" stroke="${C.fret}" stroke-width="3"/>${text(left + (i + 0.5) * step, 181, String(i + 1), 14)}`).join('')}
    ${STRINGS.map((s) => `<line x1="${left}" y1="${y(s.no)}" x2="${width - 12}" y2="${y(s.no)}" stroke="${color(s.no)}" stroke-width="${thick(s.no)}"/>
      ${names ? text(18, y(s.no) + 5, `${s.no} ${s.name}`, 14) : ''}`).join('')}
    ${dot ? `<circle cx="${dot.fret ? left + (dot.fret - 0.35) * step : left - 20}" cy="${y(dot.string)}" r="11" fill="${dot.fret ? C.active : 'none'}" stroke="${C.active}" stroke-width="3"/>
      ${dot.finger ? `<text x="${left + (dot.fret - 0.35) * step}" y="${y(dot.string) + 5}" fill="${C.hole}" font-size="15" font-weight="700" text-anchor="middle">${dot.finger}</text>` : ''}` : ''}`);
}

/** Tabulatura: linia to struna (najcieńsza u góry), cyfra to próg. */
export function tabDrawing(notes: Dot[], done: number): SVGSVGElement {
  const y = (no: number): number => 10 + no * 22;
  return svg(400, 160, 'Tabulatura', `
    ${STRINGS.map((s) => `<line x1="40" y1="${y(s.no)}" x2="390" y2="${y(s.no)}" stroke="${C.muted}"/>${text(20, y(s.no) + 5, s.name, 14)}`).join('')}
    ${notes.map((n, i) => {
      const x = 100 + i * 100;
      return `<circle cx="${x}" cy="${y(n.string)}" r="13" fill="${i < done ? C.good : i === done ? C.active : C.hole}" stroke="${C.muted}"/>
        <text x="${x}" y="${y(n.string) + 6}" fill="${i <= done ? C.hole : C.text}" font-size="17" font-weight="700" text-anchor="middle">${n.fret}</text>`;
    }).join('')}`);
}

/** Dłoń z podpisanymi palcami; `left` to odbicie z numerami 1–4. */
export function handDrawing(left: boolean): SVGSVGElement {
  // Prawa dłoń od grzbietu, palcami w górę: kciuk po lewej. Lewa jest jej odbiciem.
  const fingers: [number, number, number, string][] = [[96, 34, 96, '1'], [126, 20, 110, '2'], [156, 32, 98, '3'], [186, 60, 70, '4']];
  const right = ['i', 'm', 'a', ''];
  const mx = (x: number): number => left ? 280 - x : x;
  return svg(280, 220, left ? 'Lewa dłoń' : 'Prawa dłoń', `
    <g fill="${C.skin}">
      <rect x="${left ? 280 - 206 : 82}" y="112" width="124" height="92" rx="30"/>
      ${fingers.map(([x, top, h]) => `<rect x="${mx(x) - 12}" y="${top}" width="24" height="${h + 30}" rx="12"/>`).join('')}
      <rect x="${mx(62) - 13}" y="92" width="26" height="92" rx="13" transform="rotate(${left ? 38 : -38} ${mx(62)} 150)"/>
    </g>
    ${fingers.map(([x, top, , n], i) => {
      const s = left ? n : right[i];
      return s ? `<circle cx="${mx(x)}" cy="${top + 14}" r="11" fill="${C.active}"/><text x="${mx(x)}" y="${top + 19}" fill="${C.hole}" font-size="15" font-weight="700" text-anchor="middle">${s}</text>` : '';
    }).join('')}
    ${left ? '' : `<circle cx="34" cy="112" r="11" fill="${C.active}"/><text x="34" y="117" fill="${C.hole}" font-size="15" font-weight="700" text-anchor="middle">p</text>`}`);
}

/** Postawa: schematyczna postać z gitarą na lewym udzie i stopą na podnóżku. Patrzymy od przodu. */
export function postureDrawing(): SVGSVGElement {
  const limb = `fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  return svg(320, 260, 'Jak siedzieć z gitarą', `
    <rect x="96" y="158" width="104" height="12" rx="4" fill="${C.woodEdge}"/><path d="M104 170 V244 M192 170 V244" stroke="${C.woodEdge}" stroke-width="7"/>
    <circle cx="148" cy="34" r="21" fill="${C.skin}"/>
    <path d="M148 58 V152" stroke="${C.cloth}" stroke-width="44" ${limb}/>
    <path d="M136 156 L92 172 L88 236" stroke="${C.trousers}" stroke-width="22" ${limb}/><path d="M160 156 L212 154 L214 214" stroke="${C.trousers}" stroke-width="22" ${limb}/>
    <path d="M78 242 H104" stroke="${C.nut}" stroke-width="10" ${limb}/><path d="M206 220 H232" stroke="${C.nut}" stroke-width="10" ${limb}/>
    <path d="M194 230 H246 M202 230 V246 M238 230 V246" stroke="${C.fret}" stroke-width="6" ${limb}/>
    <g transform="rotate(-32 150 124)"><path d="M84 124 C84 92 112 88 130 98 C142 104 150 102 160 98 C178 92 192 102 192 124 C192 146 178 156 160 150 C150 146 142 144 130 150 C112 160 84 156 84 124Z" fill="${C.wood}" stroke="${C.woodEdge}" stroke-width="3"/>
      <circle cx="160" cy="124" r="12" fill="${C.hole}"/><rect x="170" y="118" width="106" height="12" fill="${C.neck}"/><rect x="276" y="114" width="26" height="20" rx="3" fill="${C.woodEdge}"/></g>
    <path d="M128 72 L96 112 L140 126" stroke="${C.skin}" stroke-width="13" ${limb}/><path d="M168 72 L222 104 L224 78" stroke="${C.skin}" stroke-width="13" ${limb}/>
    <path d="M46 34 H122" stroke="${C.active}" stroke-dasharray="5 5"/><path d="M174 34 H300" stroke="${C.active}" stroke-dasharray="5 5"/>`);
}
