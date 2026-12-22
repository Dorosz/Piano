import type { Step } from '../score/types';
import { measureAt } from './sections';

/** Trudne takty utworu: numer taktu i punkty z ostatnich gier. */
export type Trouble = Record<number, number>;

/** Tyle punktów (pomyłek i długich czekań) znaczy, że takt warto poćwiczyć. */
const HARD = 2;
const LONGEST = 4;
/** Tempo powtarzanego fragmentu: po czystym przejściu szybciej, po pomyłce wolniej. */
export const SPEEDS = [0.6, 0.8, 1];

/**
 * Dolicza jedną grę. Takty zagrane tym razem tracą połowę dawnych punktów, więc to, co już wychodzi, znika z listy.
 * @param points punkty na krok, @param reached ile kroków zagrano
 */
export function addPlay(old: Trouble, points: ReadonlyMap<number, number>, reached: number, steps: Step[], measureBeats: number[]): Trouble {
  const next: Trouble = { ...old };
  const measure = (i: number): number => measureAt(measureBeats, steps[i].beat);
  for (const m of new Set(steps.slice(0, reached).map((_, i) => measure(i)))) if (next[m]) next[m] /= 2;
  for (const [i, count] of points) if (steps[i]) next[measure(i)] = (next[measure(i)] ?? 0) + Math.min(count, 5);
  for (const m of Object.keys(next)) if (next[Number(m)] < 0.5) delete next[Number(m)];
  return next;
}

/** Najtrudniejszy fragment: najgorszy takt z trudnymi sąsiadami i taktem przed nimi, żeby ćwiczyć też wejście. */
export function hardest(trouble: Trouble): [number, number] | undefined {
  const at = (m: number): number => trouble[m] ?? 0;
  const worst = Object.keys(trouble).map(Number).filter((m) => at(m) >= HARD).sort((a, b) => at(b) - at(a) || a - b)[0];
  if (worst === undefined) return undefined;
  let from = worst, to = worst;
  while (to - from + 2 < LONGEST && at(to + 1) >= HARD) to++;
  while (to - from + 2 < LONGEST && at(from - 1) >= HARD) from--;
  return [Math.max(0, from - 1), to];
}

/** Fragment opanowany: zdejmuje go z listy. */
export function mastered(trouble: Trouble, from: number, to: number): Trouble {
  return Object.fromEntries(Object.entries(trouble).filter(([m]) => Number(m) < from || Number(m) > to));
}
