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
