import { chordName, type Chord, type Naming } from './chords';

const text = (x: number, y: number, s: string, size: number, weight = 400): string =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="#111">${s}</text>`;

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
