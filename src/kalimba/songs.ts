/** Melodie z domeny publicznej. Dźwięk i długość w uderzeniach; powtórzenia rozpisane. */
export interface Melody { name: string; hint: string; bpm: number; notes: [midi: number, beats: number][] }

const NOTE: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, H: 71, c: 72, d: 74, e: 76 };
/** „C D2 E.5”: litera, a po niej długość; bez niej jedno uderzenie. Małe litery to oktawa wyżej. */
const read = (text: string): Melody['notes'] => text.trim().split(/\s+/).map((t) => [NOTE[t[0]], Number(t.slice(1)) || 1]);

export const MELODIES: Melody[] = [
  { name: 'Wlazł kotek', hint: 'Melodia tradycyjna. Same dźwięki pośrodku kalimby.', bpm: 100, notes: read('G E E F D D C.5 E.5 G2 G E E F D D C.5 E.5 C2') },
  { name: 'Panie Janie', hint: 'Melodia tradycyjna. Każdy kawałek powtarza się dwa razy.', bpm: 100, notes: read('C D E C C D E C E F G2 E F G2 G.5 A.5 G.5 F.5 E C G.5 A.5 G.5 F.5 E C C G C2 C G C2') },
  { name: 'Oda do radości', hint: 'Ludwig van Beethoven. Kciuki często grają na zmianę.', bpm: 100, notes: read('E E F G G F E D C C D E E1.5 D.5 D2 E E F G G F E D C C D E D1.5 C.5 C2') },
  { name: 'Gwiazdko, mrugaj', hint: 'Melodia tradycyjna. Uważaj na skok z C na G.', bpm: 95, notes: read('C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2') },
];
