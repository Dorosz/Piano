import { midiName } from '../mic/pitch';

/** 17 języczków od lewej do prawej, strój C-dur (C4–E6). Najdłuższy, C, jest pośrodku. */
export const TINES = [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88];
/** Od najniższego: na zmianę środek, lewo, prawo, lewo… */
export const SCALE = [...TINES].sort((a, b) => a - b);

const DEGREE: Record<number, number> = { 0: 1, 2: 2, 4: 3, 5: 4, 7: 5, 9: 6, 11: 7 };
/** Numer wybity na języczku: 1 to C, 2 to D itd. Kropka to oktawa wyżej. */
export const digit = (midi: number): string => `${DEGREE[midi % 12]}${midi >= 84 ? '¨' : midi >= 72 ? '˙' : ''}`;
export const side = (midi: number): 'środkowy' | 'lewy' | 'prawy' => {
  const i = TINES.indexOf(midi);
  return i === 8 ? 'środkowy' : i < 8 ? 'lewy' : 'prawy';
};
/** Nazwa z opisem oktawy, np. „C wysokie”. */
export const tineName = (midi: number): string => midiName(midi) + (midi >= 84 ? ' najwyższe' : midi >= 72 ? ' wysokie' : '');
