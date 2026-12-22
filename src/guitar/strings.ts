/** Strój standardowy, od najgrubszej struny. */
export const STRINGS = [
  { no: 6, name: 'E', midi: 40 },
  { no: 5, name: 'A', midi: 45 },
  { no: 4, name: 'D', midi: 50 },
  { no: 3, name: 'G', midi: 55 },
  { no: 2, name: 'H', midi: 59 },
  { no: 1, name: 'e', midi: 64 },
];
export type GuitarString = (typeof STRINGS)[number];

const NAMES = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];

export const midiName = (midi: number): string => NAMES[midi % 12];
export const midiToFreq = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
/** Odległość w centach (setnych półtonu); dodatnia, gdy dźwięk jest za wysoki. */
export const centsFrom = (freq: number, midi: number): number => 1200 * Math.log2(freq / midiToFreq(midi));

export const stringByNo = (no: number): GuitarString => STRINGS[6 - no];

export function nearestString(freq: number): GuitarString {
  return STRINGS.reduce((a, b) => Math.abs(centsFrom(freq, b.midi)) < Math.abs(centsFrom(freq, a.midi)) ? b : a);
}

/**
 * Odchylenie od struny dla stroika. Telefon słabo słyszy najniższe dźwięki i czasem podaje oktawę wyżej;
 * żadna pusta struna nie leży dokładnie oktawę nad inną poza parą e–E (dwie oktawy), więc to bezpieczne.
 */
export function tuningCents(freq: number, midi: number): number {
  const cents = centsFrom(freq, midi);
  return Math.abs(cents - 1200) < 100 ? cents - 1200 : cents;
}

/** Początkujący dociskają krzywo, więc w lekcjach zaliczamy z zapasem. */
const TOLERANCE = 40;
export type Match = 'hit' | 'octave' | 'miss';

export function matchNote(freq: number, midi: number): Match {
  const cents = centsFrom(freq, midi);
  if (Math.abs(cents) <= TOLERANCE) return 'hit';
  // Pomyłka o oktawę to zwykle błąd rozpoznania, a nie grającego.
  return Math.abs(Math.abs(cents) - 1200) <= TOLERANCE ? 'octave' : 'miss';
}
