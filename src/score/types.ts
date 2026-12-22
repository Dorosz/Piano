export type Hand = 'R' | 'L';
export type HandChoice = Hand | 'both';

/** Czas w całej aplikacji liczymy w ćwierćnutach (beat). */
export interface NoteEvent {
  id: number;
  midi: number;
  startBeat: number;
  durationBeats: number;
  hand: Hand;
  /** Polska nazwa: C, Cis, Es, B, H… */
  name: string;
}
/** Nuty zaczynające się razem. */
export interface Step { index: number; beat: number; notes: NoteEvent[] }
/** Sylaby, które śpiewa się od danej chwili: po jednej na zwrotkę, z „-” na końcu, gdy słowo trwa dalej. */
export interface Syllable { beat: number; texts: string[] }
export interface ScoreChord { beat: number; root: number; minor: boolean; seven?: boolean }
export interface Score {
  title: string;
  bpm: number;
  notes: NoteEvent[];
  measureBeats: number[];
  /** Źródłowy MusicXML: z niego rysuje się pięciolinia. */
  xml: string;
  words?: Syllable[];
  chords?: ScoreChord[];
  /** Dalsze zwrotki, których nie ma pod nutami. */
  verses?: string[];
}
