import { PitchDetector } from 'pitchy';

/** Tyle ostatnich próbek dostaje `process`. Najniższe E potrzebuje długiego okna. */
export const WINDOW = 4096;
const SHORT = 2048;
const LEVEL = 1024;

export interface Reading {
  /** Głośność (RMS) ostatnich 20 ms. */
  level: number;
  /** Głośność otoczenia. */
  noise: number;
  /** Wysokość w Hz; brak, gdy jest cicho albo dźwięk nie ma wysokości. */
  freq?: number;
}
/** Szarpnięcie struny. `delayMs` to czas od wykrycia uderzenia do rozpoznania dźwięku. */
export interface Pluck { freq: number; level: number; delayMs: number }

/** Szuka wysokości dźwięku i nowych uderzeń. Nie wie nic o mikrofonie, więc da się go sprawdzić na próbkach. */
export class PitchListener {
  private readonly long = PitchDetector.forFloat32Array(WINDOW);
  private readonly short = PitchDetector.forFloat32Array(SHORT);
  private noise = Infinity;
  private recent: { time: number; level: number }[] = [];
  private attack?: { time: number; last?: number };
  private quietUntil = 0;
  private lastTime?: number;

  constructor(private readonly sampleRate: number) {}

  reset(): void {
    this.recent = [];
    this.attack = undefined;
    this.lastTime = undefined;
  }

  /** @param samples ostatnie `WINDOW` próbek @param now czas w ms */
  process(samples: Float32Array, now: number): { reading: Reading; pluck?: Pluck } {
    const level = rms(samples, WINDOW - LEVEL);
    const dt = this.lastTime === undefined ? 0 : (now - this.lastTime) / 1000;
    this.lastTime = now;
    // Otoczenie: szybko w dół, powoli w górę, żeby brzmiąca struna nie została uznana za hałas.
    this.noise = Math.max(0.0005, Math.min(level, this.noise * Math.exp(0.25 * dt)));
    const gate = Math.max(0.0025, this.noise * 3);

    this.recent = this.recent.filter((r) => now - r.time <= 160);
    const before = this.recent.length ? Math.min(...this.recent.map((r) => r.level)) : Infinity;
    this.recent.push({ time: now, level });
    if (level > gate && level > before * 1.7 && now >= this.quietUntil) {
      this.attack = { time: now };
      this.quietUntil = now + 140;
    }

    const freq = level > gate ? this.find(this.long, samples, 0.9) : undefined;
    return { reading: { level, noise: this.noise, freq }, pluck: this.finishAttack(samples, now, level) };
  }

  /** Po uderzeniu czekamy, aż okno wypełni się nowym dźwiękiem, i na dwa zgodne odczyty. */
  private finishAttack(samples: Float32Array, now: number, level: number): Pluck | undefined {
    if (!this.attack) return undefined;
    const age = now - this.attack.time;
    if (age > 450) { this.attack = undefined; return undefined; }
    const ms = (n: number): number => (n / this.sampleRate) * 1000;
    let freq: number | undefined;
    if (age >= ms(SHORT)) {
      freq = this.find(this.short, samples.subarray(WINDOW - SHORT), 0.92);
      // W krótkim oknie mieszczą się tylko trzy okresy najniższych dźwięków; tam czekamy na długie.
      if (freq !== undefined && freq < 160) freq = undefined;
    }
    if (freq === undefined && age >= ms(WINDOW)) freq = this.find(this.long, samples, 0.88);
    if (freq === undefined) return undefined;
    const { last } = this.attack;
    this.attack.last = freq;
    if (last === undefined || Math.abs(1200 * Math.log2(freq / last)) > 30) return undefined;
    this.attack = undefined;
    return { freq, level, delayMs: age };
  }

  private find(detector: PitchDetector<Float32Array>, samples: Float32Array, minClarity: number): number | undefined {
    const [freq, clarity] = detector.findPitch(samples, this.sampleRate);
    // Zakres gitary z zapasem na mocno rozstrojone struny.
    return clarity >= minClarity && freq > 55 && freq < 1100 ? freq : undefined;
  }
}

function rms(samples: Float32Array, from: number): number {
  let sum = 0;
  for (let i = from; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (samples.length - from));
}
