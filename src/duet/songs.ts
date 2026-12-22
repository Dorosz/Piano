import { chordLabel } from '../score/text';
import type { Score } from '../score/types';

export type Tone = [midi: number, beat: number, beats: number];
/** Utwór do wspólnego grania. Cały wędruje do pozostałych telefonów, więc zawiera tylko dźwięki. */
export interface DuetSong {
  title: string;
  bpm: number;
  bars: number[];
  end: number;
  melody: Tone[];
  /** Akordy, z których powstaje akompaniament. */
  chords?: [name: string, beat: number, beats: number][];
  /** Lewa ręka z własnego pliku. */
  left?: Tone[];
  /** Własny plik jako MusicXML: każdy telefon zapisuje go na liście utworów. */
  xml?: string;
}

const NOTE: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, H: 71, c: 72, d: 74, e: 76, f: 77 };

/** Melodia: „G1.5” to G na półtorej ćwierćnuty, mała litera to oktawa wyżej. Akordy: „C:3”. */
function song(title: string, bpm: number, bar: number, melody: string, chords: string, pickup = 0): DuetSong {
  let at = 0;
  const notes = melody.trim().split(/\s+/).map((t): Tone => {
    const beats = Number(t.slice(1)) || 1, tone: Tone = [NOTE[t[0]], at, beats];
    at += beats;
    return tone;
  });
  let beat = pickup;
  const harmony = chords.trim().split(/\s+/).map((t): [string, number, number] => {
    const [name, beats] = t.split(':'), from = beat;
    beat += Number(beats);
    return [name, from, Number(beats)];
  });
  const bars = pickup ? [0] : [];
  for (let b = pickup; b < at; b += bar) bars.push(b);
  return { title, bpm, bars, end: at, melody: notes, chords: harmony };
}

/** Tylko melodie z domeny publicznej. */
export const DUET_SONGS: DuetSong[] = [
  song('Cicha noc', 90, 3,
    `G1.5 A.5 G E3 G1.5 A.5 G E3 d2 d H3 c2 c G3 A2 A c1.5 H.5 A G1.5 A.5 G E3 A2 A c1.5 H.5 A G1.5 A.5 G E3
     d2 d f1.5 d.5 H c3 e3 c G E G1.5 F.5 D C3`,
    'C:3 C:3 C:3 C:3 G:3 G:3 C:3 C:3 F:3 F:3 C:3 C:3 F:3 F:3 C:3 C:3 G:3 G:3 C:3 C:3 C:3 G:3 C:3'),
  song('Pada śnieg (Jingle Bells)', 120, 4,
    `E E E2 E E E2 E G C1.5 D.5 E4 F F F1.5 F.5 F E E E.5 E.5 E D D E D2 G2
     E E E2 E E E2 E G C1.5 D.5 E4 F F F1.5 F.5 F E E E.5 E.5 G G F D C4`,
    'C:4 C:4 C:4 C:4 F:4 C:4 G:4 G:4 C:4 C:4 C:4 C:4 F:4 C:4 G:4 C:4'),
  song('We Wish You a Merry Christmas', 110, 3,
    `G c c.5 d.5 c.5 H.5 A A A d d.5 e.5 d.5 c.5 H G G e e.5 f.5 e.5 d.5 c A G.5 G.5 A d H c2`,
    'C:3 F:3 Dm:3 G:3 C:3 F:3 G:3 C:2', 1),
  song('Oda do radości', 100, 4,
    'E E F G G F E D C C D E E1.5 D.5 D2 E E F G G F E D C C D E D1.5 C.5 C2',
    'C:4 G:4 C:4 G:4 C:4 G:4 C:4 G:2 C:2'),
];

/** Akordy utworu z czasem trwania: każdy brzmi do następnego. */
function harmony(score: Score, end: number): DuetSong['chords'] {
  return score.chords?.map((c, i, all) => [chordLabel({ root: c.root, minor: c.minor }), c.beat, (all[i + 1]?.beat ?? end) - c.beat] as [string, number, number]).filter(([, , beats]) => beats > 0.01);
}

export function fromScore(score: Score): DuetSong {
  const tones = (hand: 'R' | 'L'): Tone[] => score.notes.filter((n) => n.hand === hand).map((n) => [n.midi, n.startBeat, n.durationBeats]);
  const right = tones('R'), left = tones('L');
  const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats));
  const chords = harmony(score, end);
  return {
    title: score.title, bpm: score.bpm, bars: score.measureBeats, end,
    melody: right.length ? right : left, left: right.length ? left : [],
    ...(chords?.length ? { chords } : {}),
    ...(score.xml ? { xml: score.xml } : {}),
  };
}
