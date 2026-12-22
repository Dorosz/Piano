/** Punkty i serie. Zabawa bez kar: pomyłka przerywa serię, ale nie zabiera punktów. */
export interface GameState {
  points: number;
  /** Kroki zaliczone pod rząd bez pomyłki. */
  streak: number;
  bestStreak: number;
  /** Mnożnik punktów 1–4; rośnie z serią i wzmacnia efekty. */
  level: 1 | 2 | 3 | 4;
}
export interface GameResult { stars: 1 | 2 | 3; points: number; bestStreak: number; accuracy: number }

/** Od tylu kroków pod rząd zaczyna się kolejny poziom. */
const LEVELS = [0, 8, 20, 40];
/** Krok zagrany w tym czasie od zatrzymania utworu jest płynny. */
const FLUENT_MS = 450;

export class Game {
  readonly state: GameState = { points: 0, streak: 0, bestStreak: 0, level: 1 };
  private steps = 0;
  private fluent = 0;
  private wrong = 0;

  restart(): void {
    Object.assign(this.state, { points: 0, streak: 0, bestStreak: 0, level: 1 });
    this.steps = this.fluent = this.wrong = 0;
  }

  /** @param waitedMs ile utwór czekał na ten krok @returns true, gdy właśnie wzrósł poziom */
  step(noteCount: number, waitedMs: number): boolean {
    const s = this.state;
    this.steps++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    const before = s.level;
    s.level = LEVELS.filter((from) => s.streak >= from).length as GameState['level'];
    const smooth = waitedMs <= FLUENT_MS;
    if (smooth) this.fluent++;
    s.points += (noteCount * 10 + (smooth ? 5 : 0)) * s.level;
    return s.level > before;
  }

  miss(): void {
    this.wrong++;
    this.state.streak = 0;
    this.state.level = 1;
  }

  result(): GameResult {
    const accuracy = this.steps / (this.steps + this.wrong || 1);
    const stars = accuracy >= 0.97 && this.fluent >= this.steps * 0.7 ? 3 : accuracy >= 0.9 ? 2 : 1;
    return { stars, points: this.state.points, bestStreak: this.state.bestStreak, accuracy };
  }
}
