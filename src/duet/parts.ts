import { FLUTE_NOTES } from '../flute/fingering';
import { TINES, digit } from '../kalimba/tines';
import { STRINGS } from '../guitar/strings';
import { midiName } from '../mic/pitch';
import { SAME_TIME } from '../score/steps';
import type { Hand, NoteEvent } from '../score/types';
import type { Instrument } from '../settings';
import type { DuetSong, Tone } from './songs';

export type Part = 'melody' | 'chords' | 'both';
export const PART_NAMES: Record<Part, string> = { melody: 'Melodia', chords: 'Akompaniament', both: 'Obie ręce' };

/** Nuta z miejscem na instrumencie: struna i próg, języczek albo chwyt. */
export interface PartNote extends NoteEvent { lane?: number; label?: string }

/** Chwyty od struny 6 do 1; -1 to struna, której się nie gra. */
const SHAPES: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0], F: [-1, -1, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3],
  Am: [-1, 0, 2, 2, 1, 0], Dm: [-1, -1, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0],
};
const ROOTS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9 };
const triad = (name: string): number[] => {
  const root = ROOTS[name[0]];
  return [root, root + (name.endsWith('m') ? 3 : 4), root + 7];
};
const RANGE = { guitar: [40, 71], kalimba: [60, 88], flute: [72, 89] } as const;

/** Dźwięki partii na dany instrument; undefined, gdy nie da się jej na nim zagrać. */
export function arrange(song: DuetSong, instrument: Instrument, part: Part): PartNote[] | undefined {
  if (instrument === 'piano') {
    const left = song.chords
      ? song.chords.flatMap(([name, at, beats]) => triad(name).map((t): Tone => [48 + t, at, beats]))
      : song.left ?? [];
    if (part === 'chords' && !left.length) return undefined;
    if (part === 'both' && !left.length) return undefined;
    return notes([...(part !== 'chords' ? song.melody.map((t) => [t, 'R'] as const) : []), ...(part !== 'melody' ? left.map((t) => [t, 'L'] as const) : [])]);
  }
  if (part === 'both') return undefined;
  if (part === 'chords' && song.chords) {
    return instrument === 'guitar' ? guitarChords(song.chords)
      : notes(broken(song.chords, instrument === 'flute' ? 72 : 60).map((t) => [t, 'L'])).map(PLACE[instrument]);
  }
  const single = oneVoice(part === 'melody' ? song.melody : song.left ?? [], part === 'melody');
  if (!single.length) return undefined;
  const tones = intoRange(single, RANGE[instrument]);
  const known = instrument === 'kalimba' ? TINES : instrument === 'flute' ? FLUTE_NOTES : undefined;
  if (known && tones.some(([m]) => !known.includes(m))) return undefined;
  return notes(tones.map((t) => [t, part === 'melody' ? 'R' : 'L'])).map(PLACE[instrument]);
}

export const partsFor = (song: DuetSong, instrument: Instrument): Part[] =>
  (['melody', 'chords', 'both'] as const).filter((p) => arrange(song, instrument, p));

function notes(list: (readonly [Tone, Hand])[]): PartNote[] {
  return [...list].sort(([a], [b]) => a[1] - b[1] || a[0] - b[0])
    .map(([[midi, startBeat, durationBeats], hand], id) => ({ id, midi, startBeat, durationBeats, hand, name: midiName(midi) }));
}

/** Z akordów zostaje najwyższy (melodia) albo najniższy dźwięk (bas). */
function oneVoice(tones: Tone[], top: boolean): Tone[] {
  const out: Tone[] = [];
  for (const t of [...tones].sort((a, b) => a[1] - b[1])) {
    const last = out[out.length - 1];
    if (!last || t[1] - last[1] > SAME_TIME) out.push(t);
    else if (top ? t[0] > last[0] : t[0] < last[0]) out[out.length - 1] = t;
  }
  return out;
}

/** Przenosi całość o oktawy, a pojedyncze dźwięki spoza skali osobno. */
function intoRange(tones: Tone[], [low, high]: readonly [number, number]): Tone[] {
  const cost = (shift: number): number => tones.reduce((sum, [m]) => {
    const v = m + shift;
    return sum + (v < low || v > high ? 100 : Math.abs(v - (low + high) / 2) / 10);
  }, 0);
  const shift = [-36, -24, -12, 0, 12, 24, 36].reduce((a, b) => (cost(b) < cost(a) ? b : a));
  return tones.map(([m, at, beats]) => {
    let v = m + shift;
    while (v < low) v += 12;
    while (v > high) v -= 12;
    return [v, at, beats];
  });
}

/** Najniższy możliwy próg: lewa ręka zostaje przy główce gryfu. */
function onGuitar(note: PartNote): PartNote {
  const string = [...STRINGS].reverse().find((s) => s.midi <= note.midi)!;
  return { ...note, lane: string.no - 1, label: String(note.midi - string.midi) };
}
const onKalimba = (note: PartNote): PartNote => ({ ...note, lane: TINES.indexOf(note.midi), label: digit(note.midi) });

const onFlute = (note: PartNote): PartNote => ({ ...note, lane: FLUTE_NOTES.indexOf(note.midi), label: note.name });
const PLACE = { guitar: onGuitar, kalimba: onKalimba, flute: onFlute };

/** Akord po jednym dźwięku na uderzenie. */
const broken = (chords: NonNullable<DuetSong['chords']>, from: number): Tone[] => chords.flatMap(([name, at, beats]) =>
  Array.from({ length: beats }, (_, i): Tone => [from + triad(name)[[0, 1, 2, 1][i % 4]], at + i, 1]));

/** Kciuk gra bas, potem palce szarpią struny 3, 2, 1. */
function guitarChords(chords: NonNullable<DuetSong['chords']>): PartNote[] {
  return chords.flatMap(([name, at, beats]) => {
    const shape = SHAPES[name], bass = shape.findIndex((f) => f >= 0);
    return Array.from({ length: beats }, (_, i) => {
      const s = i ? [3, 4, 5][(i - 1) % 3] : bass;
      return { midi: STRINGS[s].midi + shape[s], startBeat: at + i, durationBeats: 1, hand: 'L' as const, lane: 5 - s, label: String(shape[s]) };
    });
  }).map((n, id) => ({ ...n, id, name: midiName(n.midi) }));
}
