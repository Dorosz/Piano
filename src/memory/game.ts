export type Answer = 'good' | 'round' | 'wrong' | 'over';

const LIVES = 3;

/** Dźwiękowe memory: melodia rośnie o jeden dźwięk po każdym udanym powtórzeniu. */
export class Memory {
  readonly melody: number[] = [];
  /** Ile dźwięków już powtórzono w tej rundzie. */
  at = 0;
  lives = LIVES;
  /** Najdłuższa melodia powtórzona w tej grze. */
  best = 0;

  /** @param pool dźwięki poziomu, od najniższego; @param leap największy skok w tej liście */
  constructor(private readonly pool: number[], private readonly leap: number, private readonly random: () => number = Math.random) {
    this.grow();
    this.grow();
  }

  private grow(): void {
    const { melody, pool } = this;
    const last = pool.indexOf(melody[melody.length - 1]);
    const [a, b] = melody.slice(-2);
    const options = pool.filter((m, i) => (last < 0 || Math.abs(i - last) <= this.leap) && !(a === b && m === b));
    melody.push(options[Math.floor(this.random() * options.length)]);
  }

  get wanted(): number { return this.melody[this.at]; }

  play(midi: number): Answer {
    if (midi !== this.wanted) {
      this.lives--;
      this.at = 0;
      return this.lives ? 'wrong' : 'over';
    }
    this.at++;
    if (this.at < this.melody.length) return 'good';
    this.best = this.melody.length;
    this.at = 0;
    this.grow();
    return 'round';
  }
}

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: [Level, string][] = [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']];

const TRIAD = [60, 64, 67], FIVE = [60, 62, 64, 65, 67], SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
/** Dźwięki na poziom. Gitara zaczyna od pustych strun, flet od pierwszych chwytów. */
export const POOLS = {
  piano: { easy: TRIAD, medium: FIVE, hard: SCALE },
  kalimba: { easy: TRIAD, medium: FIVE, hard: SCALE },
  guitar: { easy: [55, 59, 64], medium: [59, 60, 62, 64, 65, 67], hard: [55, 57, 59, 60, 62, 64, 65, 67] },
  flute: { easy: [79, 81, 83], medium: [79, 81, 83, 84, 86], hard: [72, 74, 76, 77, 79, 81, 83, 84] },
};
export const LEAPS: Record<Level, number> = { easy: 2, medium: 2, hard: 4 };
