import { STRINGS } from './strings';

/** Dźwięki chwytu od najgrubszej struny. Próg -1 to struna, której się nie gra. */
export const chordMidis = (shape: number[]): number[] => shape.flatMap((fret, i) => fret < 0 ? [] : [STRINGS[i].midi + fret]);
