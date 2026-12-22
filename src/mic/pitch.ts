const NAMES = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];

export const midiName = (midi: number): string => NAMES[midi % 12];
export const midiToFreq = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
/** Odległość w centach (setnych półtonu); dodatnia, gdy dźwięk jest za wysoki. */
export const centsFrom = (freq: number, midi: number): number => 1200 * Math.log2(freq / midiToFreq(midi));

/** Początkujący dociskają krzywo, więc w lekcjach zaliczamy z zapasem. */
const TOLERANCE = 40;
export type Match = 'hit' | 'octave' | 'miss';

export function matchNote(freq: number, midi: number): Match {
  const cents = centsFrom(freq, midi);
  if (Math.abs(cents) <= TOLERANCE) return 'hit';
  // Pomyłka o oktawę to zwykle błąd rozpoznania, a nie grającego.
  return Math.abs(Math.abs(cents) - 1200) <= TOLERANCE ? 'octave' : 'miss';
}
