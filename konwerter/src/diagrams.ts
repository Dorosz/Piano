import { chordName, type Chord, type Naming } from './chords';

/** Progi strun od 6 do 1; -1 to struna, której się nie gra. */
export type Shape = number[];

const OPEN: Record<string, string> = {
  C: 'x32010', D: 'xx0232', E: '022100', G: '320003', A: 'x02220', Am: 'x02210', Dm: 'xx0231', Em: '022000',
  C7: 'x32310', D7: 'xx0212', E7: '020100', G7: '320001', A7: 'x02020', B7: 'x21202', Am7: 'x02010', Dm7: 'xx0211', Em7: '020000',
  Cmaj7: 'x32000', Dmaj7: 'xx0222', Emaj7: '021100', Fmaj7: 'xx3210', Gmaj7: '320002', Amaj7: 'x02120',
  Dsus2: 'xx0230', Dsus4: 'xx0233', Asus2: 'x02200', Asus4: 'x02230', Esus4: '022200', Gsus4: '330013', Cadd9: 'x32030', Gadd9: '320203',
};
const X = -9;
/** Chwyty przesuwane: progi względem podstawy na strunie 6 albo 5. */
const MOVABLE: Record<string, { six?: number[]; five?: number[] }> = {
  '': { six: [0, 2, 2, 1, 0, 0], five: [X, 0, 2, 2, 2, 0] }, m: { six: [0, 2, 2, 0, 0, 0], five: [X, 0, 2, 2, 1, 0] },
  7: { six: [0, 2, 0, 1, 0, 0], five: [X, 0, 2, 0, 2, 0] }, m7: { six: [0, 2, 0, 0, 0, 0], five: [X, 0, 2, 0, 1, 0] },
  maj7: { six: [0, X, 1, 1, 0, X], five: [X, 0, 2, 1, 2, 0] }, 6: { five: [X, 0, 2, 2, 2, 2] }, m6: { five: [X, 0, 2, X, 1, 2] },
  9: { five: [X, 0, -1, 0, 0, 0] }, sus2: { five: [X, 0, 2, 2, 0, 0] }, sus4: { six: [0, 2, 2, 2, 0, 0], five: [X, 0, 2, 2, 3, 0] },
  '7sus4': { six: [0, 2, 0, 2, 0, 0], five: [X, 0, 2, 0, 3, 0] }, dim: { five: [X, 0, 1, 2, 1, X] }, dim7: { five: [X, 0, 1, -1, 1, X] },
  m7b5: { five: [X, 0, 1, 0, 1, X] }, aug: { five: [X, 0, -1, -2, -2, X] }, 5: { six: [0, 2, 2, X, X, X], five: [X, 0, 2, 2, X, X] },
};
/** Rzadkie akordy pokazujemy prostszym chwytem, który do nich pasuje. */
const SIMPLER: Record<string, string> = { add9: '', madd9: 'm', m9: 'm7', maj9: 'maj7', 11: '7sus4', 13: '7', mmaj7: 'm' };

export function guitarShape(chord: Chord): { shape: Shape; simplified: boolean } {
  const open = OPEN[chordName({ ...chord, bass: undefined }, 'en')];
  if (open) return { shape: [...open].map((c) => c === 'x' ? -1 : Number(c)), simplified: false };
  const suffix = chord.suffix in MOVABLE ? chord.suffix : SIMPLER[chord.suffix];
  const { six, five } = MOVABLE[suffix];
  const at = (offsets: number[] | undefined, open: number): Shape | undefined => {
    if (!offsets) return undefined;
    let fret = (chord.root - open + 12) % 12;
    if (Math.min(...offsets.filter((o) => o !== X)) + fret < 0) fret += 12;
    return offsets.map((o) => o === X ? -1 : o + fret);
  };
  const options = [at(six, 4), at(five, 9)].filter((s): s is Shape => !!s);
  const shape = options.reduce((a, b) => Math.max(...b) < Math.max(...a) ? b : a);
  return { shape, simplified: suffix !== chord.suffix };
}

const text = (x: number, y: number, s: string, size: number, weight = 400): string =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="#111">${s}</text>`;

/** Diagram chwytu: struna 6 po lewej, jak w śpiewnikach. */
export function guitarDiagram(chord: Chord, naming: Naming): string {
  const { shape, simplified } = guitarShape(chord);
  const pressed = shape.filter((f) => f > 0);
  const start = Math.max(...pressed, 0) <= 4 ? 1 : Math.min(...pressed);
  const x = (i: number): number => 16 + i * 12, y = (fret: number): number => 34 + (fret - start + 0.5) * 16;
  const low = Math.min(...pressed), barre = shape.indexOf(low);
  const count = shape.filter((f) => f === low).length;
  // Poprzeczka: ten sam najniższy próg na co najmniej trzech strunach, bez pustych strun.
  const isBarre = count >= 2 && !shape.includes(0) && shape.lastIndexOf(low) - barre >= 4;
  return `<svg viewBox="0 0 92 112" width="92" height="112" role="img" aria-label="Chwyt ${chordName(chord, naming)}">
    ${text(46, 13, chordName(chord, naming) + (simplified ? '*' : ''), 14, 700)}
    ${start === 1 ? '<rect x="15" y="31" width="62" height="3.5" fill="#111"/>' : text(6, y(start) + 4, String(start), 10)}
    ${[0, 1, 2, 3, 4].map((i) => `<line x1="16" y1="${34 + i * 16}" x2="76" y2="${34 + i * 16}" stroke="#777"/>`).join('')}
    ${shape.map((f, i) => `<line x1="${x(i)}" y1="34" x2="${x(i)}" y2="98" stroke="#777"/>${f < 0 ? text(x(i), 28, '×', 11) : f === 0 ? `<circle cx="${x(i)}" cy="24.5" r="3" fill="none" stroke="#111"/>` : `<circle cx="${x(i)}" cy="${y(f)}" r="4.8" fill="#111"/>`}`).join('')}
    ${isBarre ? `<rect x="${x(barre) - 4.8}" y="${y(low) - 4.8}" width="${x(shape.lastIndexOf(low)) - x(barre) + 9.6}" height="9.6" rx="4.8" fill="#111"/>` : ''}</svg>`;
}

/** Dźwięki akordu na klawiaturze, od podstawy. */
export function pianoDiagram(chord: Chord, naming: Naming): string {
  const tones = new Set(chord.tones.map((t) => chord.root + t));
  const last = Math.max(...tones), isBlack = (m: number): boolean => [1, 3, 6, 8, 10].includes(m % 12);
  const from = Math.max(0, chord.root - (isBlack(chord.root) ? 1 : 0)), to = isBlack(last) ? last + 1 : last;
  const whites: string[] = [], blacks: string[] = [];
  let x = 1;
  for (let m = from; m <= to; m++) {
    const on = tones.has(m);
    if (isBlack(m)) blacks.push(`<rect x="${x - 4}" y="20" width="8" height="34" fill="${on ? '#0f9d8f' : '#111'}" stroke="#111"/>`);
    else { whites.push(`<rect x="${x}" y="20" width="12" height="54" fill="${on ? '#5fd3c6' : '#fff'}" stroke="#111"/>`); x += 12; }
  }
  const width = Math.max(48, x + 1);
  return `<svg viewBox="0 0 ${width} 78" width="${width}" height="78" role="img" aria-label="Klawisze ${chordName(chord, naming)}">
    ${text(width / 2, 13, chordName(chord, naming), 14, 700)}<g transform="translate(${(width - x) / 2} 0)">${whites.join('')}${blacks.join('')}</g></svg>`;
}
