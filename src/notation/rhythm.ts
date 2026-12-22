import type { Heard } from './types';

const FPS = 100;

/** Czasy kolejnych uderzeń (ćwierćnut) w sekundach. */
export interface Beats { times: number[]; bpm: number }

/** Siła początków nut w czasie, wygładzona do kilkunastu milisekund. */
function onsetCurve(notes: Heard[]): Float32Array {
  const end = Math.max(...notes.map((n) => n.time)) + 1;
  const curve = new Float32Array(Math.ceil(end * FPS) + 1);
  for (const n of notes) {
    const center = n.time * FPS;
    for (let i = Math.max(0, Math.floor(center - 6)); i <= center + 6 && i < curve.length; i++) {
      curve[i] += n.loudness * Math.exp(-((i - center) ** 2) / 8);
    }
  }
  const mean = curve.reduce((a, b) => a + b, 0) / curve.length;
  const spread = Math.sqrt(curve.reduce((a, b) => a + (b - mean) ** 2, 0) / curve.length) || 1;
  return curve.map((v) => v / spread);
}

/** Odstępy między kolejnymi uderzeniami; dźwięki jednego akordu liczą się razem. */
function onsetGaps(notes: Heard[]): number[] {
  const gaps: number[] = [];
  let last = notes[0].time;
  for (const n of notes) {
    if (n.time - last < 0.06) continue;
    if (n.time - last < 1.5) gaps.push(n.time - last);
    last = n.time;
  }
  return gaps;
}

/**
 * Na ile odstępy są wielokrotnością szesnastki, 0–1. Przy równych ósemkach odrzuca uderzenie co trzy nuty,
 * które inaczej jest tak samo dobre jak co dwie albo cztery.
 */
function binaryFit(gaps: number[], period: number): number {
  if (!gaps.length) return 1;
  let sum = 0;
  for (const gap of gaps) {
    const slots = (gap / period) * 4;
    sum += Math.exp(-(((slots - Math.max(1, Math.round(slots))) / 0.25) ** 2));
  }
  return 0.05 + sum / gaps.length;
}

/** Najlepszy odstęp między uderzeniami; najchętniej ok. 80 na minutę. */
function findPeriod(curve: Float32Array, notes: Heard[]): number {
  const gaps = onsetGaps(notes);
  let best = 0.75, bestScore = -Infinity;
  for (let lag = Math.round(0.36 * FPS); lag <= 1.3 * FPS; lag++) {
    let sum = 0;
    for (let i = lag; i < curve.length; i++) sum += curve[i] * curve[i - lag];
    const score = (sum / (curve.length - lag || 1)) * Math.exp(-0.5 * (Math.log2(lag / FPS / 0.75) / 0.6) ** 2);
    const fitted = score * binaryFit(gaps, lag / FPS);
    if (fitted > bestScore) { bestScore = fitted; best = lag / FPS; }
  }
  return best;
}

/** @param speed 1 = tempo wykryte, 2 = dwa razy więcej uderzeń, 0.5 = dwa razy mniej */
export function findBeats(notes: Heard[], speed = 1): Beats {
  const curve = onsetCurve(notes);
  const period = findPeriod(curve, notes) / speed;
  // Programowanie dynamiczne: uderzenia mają trafiać w nuty i trzymać równy odstęp.
  const step = period * FPS;
  const score = new Float32Array(curve.length);
  const from = new Int32Array(curve.length).fill(-1);
  for (let i = 0; i < curve.length; i++) {
    let best = 0;
    for (let j = Math.max(0, Math.round(i - step * 1.6)); j <= i - step * 0.6; j++) {
      const s = score[j] - 60 * Math.log((i - j) / step) ** 2;
      if (s > best) { best = s; from[i] = j; }
    }
    score[i] = curve[i] + best;
  }
  let last = curve.length - 1;
  for (let i = Math.max(0, Math.floor(curve.length - step)); i < curve.length; i++) if (score[i] > score[last]) last = i;
  const times: number[] = [];
  for (let i = last; i >= 0; i = from[i]) times.unshift(i / FPS);
  while (times.length < 2) times.push((times[times.length - 1] ?? 0) + period);

  for (let round = 0; round < 3; round++) settle(times, notes);
  const first = notes[0].time;
  while (times[0] > first - period) times.unshift(times[0] - period);
  const end = Math.max(...notes.map((n) => n.time + n.duration));
  while (times[times.length - 1] < end + period) times.push(times[times.length - 1] + period);
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  return { times, bpm: Math.round(60 / gaps[gaps.length >> 1]) };
}

/** Dosuwa uderzenia do nut, które padają tuż obok. Średnia z sąsiadów chroni przed pojedynczą spóźnioną nutą. */
function settle(times: number[], notes: Heard[]): void {
  const sum = times.map(() => 0), weight = times.map(() => 0);
  for (const n of notes) {
    const p = position(times, n.time);
    const i = Math.round(p);
    if (i < 0 || i >= times.length || Math.abs(p - i) > 0.15) continue;
    sum[i] += (n.time - times[i]) * n.loudness;
    weight[i] += n.loudness;
  }
  const shift = times.map((_, i) => {
    let s = 0, w = 1e-6;
    for (let k = -2; k <= 2; k++) {
      const part = 1 / (1 + Math.abs(k));
      s += (sum[i + k] ?? 0) * part;
      w += (weight[i + k] ?? 0) * part;
    }
    return s / w;
  });
  shift.forEach((s, i) => { times[i] += s; });
}

/** Zamienia sekundy na numer uderzenia (z ułamkiem). */
export function position(times: number[], t: number): number {
  let low = 0, high = times.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (times[mid] <= t) low = mid; else high = mid;
  }
  return low + (t - times[low]) / (times[high] - times[low]);
}

/** Odwrotność `position`. */
export function timeAt(times: number[], beat: number): number {
  const i = Math.min(times.length - 2, Math.max(0, Math.floor(beat)));
  return times[i] + (beat - i) * (times[i + 1] - times[i]);
}

/**
 * Zgaduje, która ósemka zaczyna takt: tam zmienia się akord i wchodzi niski bas.
 * Zwraca jej numer (0 = pierwsze uderzenie, 1 = ósemka po nim itd.).
 */
export function findDownbeat(notes: Heard[], beats: number[], meter: number): number {
  const times = beats.flatMap((t, i) => i + 1 < beats.length ? [t, (t + beats[i + 1]) / 2] : [t]);
  const chroma = times.map(() => new Float32Array(12));
  const bass = new Float32Array(times.length);
  for (const n of notes) {
    const i = Math.round(position(times, n.time) - 0.2);
    if (!chroma[i]) continue;
    const last = Math.max(i, Math.round(position(times, n.time + n.duration) - 0.6));
    for (let k = i; k <= last && k < times.length; k++) chroma[k][n.midi % 12] += n.loudness;
    if (n.midi < 55) bass[i] = Math.max(bass[i], n.loudness * (55 - n.midi) / 20);
  }
  const cycle = meter * 2, around = 3;
  const score = new Float32Array(cycle);
  for (let i = around; i < times.length - around; i++) {
    const before = new Float32Array(12), after = new Float32Array(12);
    for (let d = 0; d < around; d++) for (let k = 0; k < 12; k++) {
      before[k] += chroma[i - 1 - d][k];
      after[k] += chroma[i + d][k];
    }
    score[i % cycle] += 1 - cosine(before, after) + bass[i];
  }
  // Między uderzeniami takt zaczyna się rzadko, więc wymaga to wyraźnej przewagi.
  for (let i = 1; i < cycle; i += 2) score[i] *= 0.85;
  return score.indexOf(Math.max(...score));
}

function cosine(a: Float32Array, b: Float32Array): number {
  let ab = 0, aa = 1e-6, bb = 1e-6;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
  return ab / Math.sqrt(aa * bb);
}
