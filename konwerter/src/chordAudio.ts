import { findDownbeat, type Beats } from '../../src/notation/rhythm';
import type { Heard } from '../../src/notation/types';
import { chordName, type Chord, type Naming } from './chords';
import type { Activity } from './transcribe';

/** Klatki na sekundę w wyniku Basic Pitch i najniższy dźwięk. */
const FPS = 22050 / 256;
const LOWEST = 21;
const TYPES: [suffix: string, tones: number[], penalty: number][] = [
  ['', [0, 4, 7], 0], ['m', [0, 3, 7], 0], ['7', [0, 4, 7, 10], 0.05], ['m7', [0, 3, 7, 10], 0.05], ['maj7', [0, 4, 7, 11], 0.06],
];

/** Rozpoznaje akordy nagrania i zapisuje je jako takty: | Am | F G |. */
export function hearChords(activity: Activity, heard: Heard[], beats: Beats, options: { meter: number; from: number; to: number; naming: Naming; barShift: number }): string {
  const { meter, from, to, naming } = options;
  // Siatka co uderzenie, zaczynając od początku taktu (findDownbeat liczy w ósemkach).
  const down = findDownbeat(heard, beats.times, meter) / 2 + options.barShift;
  const time = (beat: number): number => at(beats.times, beat);
  let first = down;
  while (time(first) > from + 0.05) first -= meter;
  while (time(first + meter) <= from + 0.05) first += meter;
  let count = 0;
  while (time(first + count) < to - 0.1) count++;
  if (!count) return '';

  const chords: Chord[] = [];
  for (let root = 0; root < 12; root++) for (const [suffix, tones] of TYPES) chords.push({ root, suffix, tones });
  const scores: number[][] = [];
  for (let b = 0; b < count; b++) {
    const { chroma, bass } = energy(activity.frames, time(first + b), time(first + b + 1));
    const norm = Math.hypot(...chroma) || 1, low = Math.max(...bass) || 1;
    scores.push(chords.map(({ root, tones }, i) => {
      // Kosinus między barwą uderzenia a akordem; bas zwykle gra podstawę.
      const inside = tones.reduce((s, t) => s + chroma[(root + t) % 12], 0) / (norm * Math.sqrt(tones.length));
      return inside + 0.15 * (bass[root] / low) - TYPES[i % TYPES.length][2];
    }));
  }
  // Viterbi: akord zmienia się rzadko, najchętniej na początku taktu.
  let total = scores[0].slice();
  const back: number[][] = [];
  for (let b = 1; b < count; b++) {
    const cost = b % meter === 0 ? 0.12 : meter === 4 && b % 2 === 0 ? 0.3 : 0.6;
    const best = total.indexOf(Math.max(...total));
    const from = total.map((v, i) => v >= total[best] - cost ? i : best);
    back.push(from);
    total = scores[b].map((s, i) => s + (from[i] === i ? total[i] : total[best] - cost));
  }
  const path = [total.indexOf(Math.max(...total))];
  for (let b = count - 2; b >= 0; b--) path.unshift(back[b][path[0]]);

  const measures: string[] = [];
  for (let b = 0; b < count; b += meter) {
    const inside = Array.from({ length: meter }, (_, i) => path[Math.min(count - 1, b + i)]);
    const names = inside.map((c) => chordName(chords[c], naming));
    // Takt z jednym akordem albo z równymi połowami zapisujemy krótko, inaczej każde uderzenie osobno.
    const half = meter / 2;
    measures.push(names.every((n) => n === names[0]) ? names[0]
      : meter === 4 && names[0] === names[1] && names[2] === names[3] ? `${names[0]} ${names[half]}` : names.join(' '));
  }
  const rows: string[] = [];
  for (let i = 0; i < measures.length; i += 4) rows.push(`| ${measures.slice(i, i + 4).join(' | ')} |`);
  return rows.join('\n');
}

/** Czas uderzenia, także przed pierwszym i po ostatnim. */
function at(times: number[], beat: number): number {
  const last = times.length - 1, i = Math.max(0, Math.min(last - 1, Math.floor(beat)));
  return times[i] + (beat - i) * (times[i + 1] - times[i]);
}

function energy(frames: number[][], from: number, to: number): { chroma: number[]; bass: number[] } {
  const chroma = new Array<number>(12).fill(0), bass = new Array<number>(12).fill(0);
  const end = Math.min(frames.length, Math.round(to * FPS));
  for (let f = Math.max(0, Math.round(from * FPS)); f < end; f++) {
    frames[f].forEach((v, k) => {
      if (v < 0.15) return;
      const midi = k + LOWEST;
      // Bardzo wysokie dźwięki to głównie melodia i alikwoty.
      chroma[midi % 12] += v * (midi > 76 ? 0.4 : 1);
      if (midi < 53) bass[midi % 12] += v;
    });
  }
  return { chroma, bass };
}
