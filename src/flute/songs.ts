import type { Melody } from '../kalimba/songs';

const NOTE: Record<string, number> = { C: 72, D: 74, E: 76, F: 77, G: 79, A: 81, H: 83, c: 84, d: 86, e: 88 };
const read = (text: string): Melody['notes'] => text.trim().split(/\s+/).map((t) => [NOTE[t[0]], Number(t.slice(1)) || 1]);

/** Melodie z domeny publicznej, od trzech dźwięków do całej oktawy. */
export const FLUTE_MELODIES: Melody[] = [
  { name: 'Gorące bułeczki', hint: 'Angielska melodia tradycyjna. Tylko trzy dźwięki: H, A, G.', bpm: 90, notes: read('H A G2 H A G2 G.5 G.5 G.5 G.5 A.5 A.5 A.5 A.5 H A G2') },
  { name: 'Mary i baranek', hint: 'Amerykańska piosenka dziecięca z XIX wieku. H, A, G i wysokie D.', bpm: 100, notes: read('H A G A H H H2 A A A2 H d d2 H A G A H H H H A A H A G4') },
  { name: 'Oda do radości', hint: 'Ludwig van Beethoven. Sama lewa ręka.', bpm: 100, notes: read('H H c d d c H A G G A H H1.5 A.5 A2 H H c d d c H A G G A H A1.5 G.5 G2') },
  { name: 'Wlazł kotek', hint: 'Melodia tradycyjna. Dochodzi prawa ręka: niskie dźwięki lubią lekki dech.', bpm: 95, notes: read('G E E F D D C.5 E.5 G2 G E E F D D C.5 E.5 C2') },
  { name: 'Gwiazdko, mrugaj', hint: 'Melodia tradycyjna. Uważaj na skok z C na G.', bpm: 90, notes: read('C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2') },
  { name: 'Panie Janie', hint: 'Melodia tradycyjna. Przy wysokim E kciuk tylko się uchyla.', bpm: 95, notes: read('G A H G G A H G H c d2 H c d2 d.5 e.5 d.5 c.5 H G d.5 e.5 d.5 c.5 H G G D G2 G D G2') },
];
