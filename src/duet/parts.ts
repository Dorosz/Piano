import { FLUTE_NOTES } from '../flute/fingering';
import { TINES, digit } from '../kalimba/tines';
import { STRINGS } from '../guitar/strings';
import { midiName } from '../mic/pitch';
import { guitarShape } from '../guitar/shapes';
import { parseChord } from '../notation/sheet';
import { SAME_TIME } from '../score/steps';
import type { Hand, NoteEvent } from '../score/types';
import type { Instrument } from '../settings';
import type { DuetSong, Tone } from './songs';

export type Part = 'melody' | 'chords' | 'both';
export const PART_NAMES: Record<Part, string> = { melody: 'Melodia', chords: 'Akompaniament', both: 'Obie ręce' };

/** Nuta z miejscem na instrumencie: struna i próg, języczek albo chwyt. */
export interface PartNote extends NoteEvent { lane?: number; label?: string }

/** Chwyt od struny 6 do 1. Zamiast poprzeczki przez cały gryf F gra się na czterech strunach. */
export const chordShape = (root: number, minor: boolean): number[] =>
  root === 5 && !minor ? [-1, -1, 3, 2, 1, 1] : guitarShape({ root, suffix: minor ? 'm' : '' }).shape;
const read = (name: string): { root: number; minor: boolean } => parseChord(name, true)!;
const triad = (name: string): number[] => {
  const { root, minor } = read(name);
  return [root, root + (minor ? 3 : 4), root + 7];
};
const RANGE = { guitar: [40, 71], kalimba: [60, 88], flute: [72, 89] } as const;

/** Dźwięki partii na dany instrument; undefined, gdy nie da się jej na nim zagrać. */
export function arrange(song: DuetSong, instrument: Instrument, part: Part): PartNote[] | undefined {
  if (instrument === 'piano') {
    const left = song.left?.length ? song.left
      : (song.chords ?? []).flatMap(([name, at, beats]) => triad(name).map((t): Tone => [48 + t, at, beats]));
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
  // Melodię gitary najwygodniej grać i najlepiej słychać na cienkich strunach.
  const tones = intoRange(single, RANGE[instrument], instrument === 'guitar' && part === 'melody' ? 60 : undefined);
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
function intoRange(tones: Tone[], [low, high]: readonly [number, number], center = (low + high) / 2): Tone[] {
  const cost = (shift: number): number => tones.reduce((sum, [m]) => {
    const v = m + shift;
    return sum + (v < low || v > high ? 100 : Math.abs(v - center) / 10);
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
  Array.from({ length: Math.ceil(beats - SAME_TIME) }, (_, i): Tone => [from + triad(name)[[0, 1, 2, 1][i % 4]], at + i, Math.min(1, beats - i)]));

/** Kciuk gra bas, potem palce szarpią struny 3, 2, 1. */
function guitarChords(chords: NonNullable<DuetSong['chords']>): PartNote[] {
  return chords.flatMap(([name, at, beats]) => {
    const { root, minor } = read(name), shape = chordShape(root, minor), bass = shape.findIndex((f) => f >= 0);
    return Array.from({ length: Math.ceil(beats - SAME_TIME) }, (_, i) => {
      const s = i ? [3, 4, 5][(i - 1) % 3] : bass;
      return { midi: STRINGS[s].midi + shape[s], startBeat: at + i, durationBeats: Math.min(1, beats - i), hand: 'L' as const, lane: 5 - s, label: String(shape[s]) };
    });
  }).map((n, id) => ({ ...n, id, name: midiName(n.midi) }));
}
