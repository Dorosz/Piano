import { arrange, chordShape, type Part, type PartNote } from '../duet/parts';
import { fromScore } from '../duet/songs';
import type { Score } from '../score/types';
import type { Instrument } from '../settings';

/** Utwór przygotowany na gitarę, kalimbę albo flet. */
export interface Fitted { score: Score; notes: PartNote[]; /** O ile półtonów przeniesiony. */ shift: number }

/** Przenosi nuty i akordy o podaną liczbę półtonów. Zapis w `xml` zostaje w tonacji pliku. */
export function shifted(score: Score, by: number): Score {
  if (!by) return score;
  return {
    ...score,
    notes: score.notes.map((n) => ({ ...n, midi: n.midi + by })),
    chords: score.chords?.map((c) => ({ ...c, root: (c.root + by + 12) % 12 })),
  };
}

const NEAREST = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6];

/** Trudność chwytów: puste struny są łatwe, poprzeczka trudna. */
const effort = (root: number, minor: boolean): number => {
  const shape = chordShape(root, minor);
  if (root === 5 && !minor) return 3;
  return shape.includes(0) ? (Math.max(...shape) > 3 ? 2 : 0.2) : 8;
};

/** Tonacja z najłatwiejszymi chwytami; bez akordów zostaje tonacja utworu. */
export function guitarShift(score: Score): number {
  const { chords } = score;
  if (!chords?.length) return 0;
  const cost = (by: number): number => chords.reduce((sum, c) => sum + effort((c.root + by + 12) % 12, c.minor), Math.abs(by) * 0.05);
  return NEAREST.reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a));
}

/** Układa utwór na instrument. Kalimba i flet nie mają wszystkich dźwięków, więc szukamy dla nich tonacji. */
export function fitTo(score: Score, instrument: Exclude<Instrument, 'piano'>, part: Part = 'melody'): Fitted | undefined {
  const shifts = instrument === 'guitar' ? [guitarShift(score)] : NEAREST;
  for (const shift of shifts) {
    const moved = shifted(score, shift), song = fromScore(moved);
    if (part === 'chords' && !song.chords) return undefined;
    const notes = arrange(song, instrument, part);
    if (notes) return { score: { ...moved, notes }, notes, shift };
  }
  return undefined;
}
