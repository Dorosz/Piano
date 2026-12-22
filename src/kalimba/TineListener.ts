import { WINDOW } from '../mic/PitchListener';
import { midiToFreq } from '../mic/pitch';
import { SCALE } from './tines';

/** Połowa okna: krócej, a więc szybciej, ale nadal rozróżnia C i D. */
const SIZE = 3072;
/** Języczek może być rozstrojony, dlatego sprawdzamy też tuż obok. */
const OFFSETS = [-35, 0, 35];

/**
 * Słyszy, które z 17 języczków właśnie szarpnięto. Porównuje siłę każdego ze znanych dźwięków z chwilą
 * przed uderzeniem, więc nie przeszkadza mu to, że poprzednie dźwięki nadal brzmią, i słyszy akordy.
 */
export class TineListener {
  private readonly window = new Float32Array(SIZE).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  private readonly steps: number[][];
  private recent: { time: number; power: number[] }[] = [];
  private readonly quietUntil = SCALE.map(() => 0);
  private noise = 0.01;
  private pending?: { time: number; tines: number[] };

  constructor(sampleRate: number) {
    this.steps = SCALE.map((midi) => OFFSETS.map((cents) => 2 * Math.cos((2 * Math.PI * midiToFreq(midi + cents / 100)) / sampleRate)));
  }

  /** @returns szarpnięte języczki (MIDI) albo pusta lista */
  process(samples: Float32Array, now: number): number[] {
    const part = samples.subarray(WINDOW - SIZE);
    const power = this.steps.map((row) => Math.max(...row.map((c) => this.amplitude(part, c))));
    const sorted = [...power].sort((a, b) => a - b);
    // Hałas otoczenia podnosi wszystkie dźwięki naraz.
    this.noise = Math.min(0.05, Math.max(0.0008, this.noise * 0.95 + sorted[5] * 0.05));
    this.recent = this.recent.filter((r) => now - r.time <= 170);
    const rise = power.map((p, i) => {
      const before = Math.min(...this.recent.map((r) => r.power[i]), p);
      return p > before * 1.6 ? p - before : 0;
    });
    this.recent.push({ time: now, power });
    const top = Math.max(...rise);
    const fresh = rise.some((r, i) => r === top && now >= this.quietUntil[i]);
    if (this.recent.length < 3 || !fresh || top < Math.max(0.004, this.noise * 4)) {
      this.pending = undefined;
      return [];
    }
    // Sąsiednie prążki i alikwoty są słabsze od prawdziwych uderzeń.
    const leaks = (i: number, j: number): boolean => rise[j] > rise[i] * 1.1 && Math.abs(SCALE[i] - SCALE[j]) <= 2;
    const tines = rise.flatMap((r, i) => now >= this.quietUntil[i] && r >= top * 0.45 && r >= Math.max(...power) * 0.12 && !leaks(i, i - 1) && !leaks(i, i + 1) ? [i] : []);
    this.pending ??= { time: now, tines: [] };
    // Uderzenie narasta przez całe okno; na początku stuk paznokcia zaciera wysokość.
    if (now - this.pending.time < 55 || !tines.length) return [];
    this.pending = undefined;
    for (const i of tines) this.quietUntil[i] = now + 190;
    return tines.map((i) => SCALE[i]);
  }

  reset(): void { this.recent = []; this.pending = undefined; }

  /** Siła jednego dźwięku (algorytm Goertzela). */
  private amplitude(samples: Float32Array, c: number): number {
    let a = 0, b = 0;
    for (let i = 0; i < SIZE; i++) {
      const next = samples[i] * this.window[i] + c * a - b;
      b = a;
      a = next;
    }
    return (Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) * 4) / SIZE;
  }
}
