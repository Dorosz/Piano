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
export interface Score {
  title: string;
  bpm: number;
  notes: NoteEvent[];
  measureBeats: number[];
  /** Źródłowy MusicXML: z niego rysuje się pięciolinia. */
  xml: string;
}
