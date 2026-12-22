import { arrange, chordShape, type Part, type PartNote } from '../duet/parts';
import { fromScore } from '../duet/songs';
import { STRINGS } from '../guitar/strings';
import { midiName } from '../mic/pitch';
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

/** Co gra gitara: melodia, akordy struna po strunie albo całe uderzenia. */
export type FitPart = Part | 'strum';

/** Uderzenie przy każdej zmianie akordu i na początku każdego taktu. */
function strums(score: Score): PartNote[] | undefined {
  const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats));
  const hits = (score.chords ?? []).flatMap((c, i, all) => {
    const to = all[i + 1]?.beat ?? end;
    const at = [c.beat, ...score.measureBeats.filter((b) => b > c.beat + 0.1 && b < to - 0.1)];
    return at.map((beat, k) => ({ beat, beats: (at[k + 1] ?? to) - beat, shape: chordShape(c.root, c.minor) }));
  }).filter((h) => h.beats > 0.05);
  if (!hits.length) return undefined;
  return hits.flatMap(({ beat, beats, shape }) => shape.flatMap((fret, i) => fret < 0 ? [] : [{ fret, i, midi: STRINGS[i].midi + fret, beat, beats }]))
    .map(({ fret, i, midi, beat, beats }, id) => ({ id, midi, startBeat: beat, durationBeats: beats, hand: 'L', name: midiName(midi), lane: 5 - i, label: String(fret) }));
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
export function fitTo(score: Score, instrument: Exclude<Instrument, 'piano'>, part: FitPart = 'melody'): Fitted | undefined {
  const shifts = instrument === 'guitar' ? [guitarShift(score)] : NEAREST;
  for (const shift of shifts) {
    const moved = shifted(score, shift), song = fromScore(moved);
    if (part !== 'melody' && !song.chords) return undefined;
    const notes = part === 'strum' ? strums(moved) : arrange(song, instrument, part);
    if (notes) return { score: { ...moved, notes }, notes, shift };
  }
  return undefined;
}
