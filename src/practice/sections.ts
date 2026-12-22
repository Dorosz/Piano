import type { Step } from '../score/types';

/** Kroki z taktów od `from` do `to` włącznie (liczonych od 0). Zwraca undefined, gdy nie ma tam nut. */
export function stepsInMeasures(steps: Step[], measureBeats: number[], from: number, to: number): [number, number] | undefined {
  const begin = measureBeats[from] ?? 0, end = measureBeats[to + 1] ?? Infinity;
  const first = steps.findIndex((s) => s.beat >= begin - 1e-6 && s.beat < end - 1e-6);
  if (first < 0) return undefined;
  let last = first;
  while (last + 1 < steps.length && steps[last + 1].beat < end - 1e-6) last++;
  return [first, last];
}

export function measureAt(measureBeats: number[], beat: number): number {
  let m = 0;
  while (m + 1 < measureBeats.length && measureBeats[m + 1] <= beat + 1e-6) m++;
  return m;
}

/** Takt z największą liczbą pomyłek razem z poprzednim, żeby poćwiczyć też wejście w trudne miejsce. */
export function hardestMeasures(errors: ReadonlyMap<number, number>, steps: Step[], measureBeats: number[]): [number, number] | undefined {
  const perMeasure = new Map<number, number>();
  for (const [step, count] of errors) {
    const m = measureAt(measureBeats, steps[step].beat);
    perMeasure.set(m, (perMeasure.get(m) ?? 0) + count);
  }
  let worst: number | undefined;
  for (const [m, count] of perMeasure) {
    if (worst === undefined || count > perMeasure.get(worst)! || (count === perMeasure.get(worst) && m < worst)) worst = m;
  }
  return worst === undefined ? undefined : [Math.max(0, worst - 1), worst];
}
