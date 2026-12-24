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
  private recent: { time: number; level: number; gap: number }[] = [];
  private attack?: { time: number; last?: number };
  private quietUntil = 0;
  /** Chwila ostatniego uderzenia. */
  private struck = -Infinity;
  /** Wysokość ostatniego szarpnięcia i kandydat na nowe, rozpoznane po samej zmianie wysokości. */
  private sounding?: number;
  private loudness = 0;
  private change?: { freq: number; time: number };
  private lastTime?: number;

  /** @param maxFreq najwyższy dźwięk; domyślnie zakres gitary z zapasem na rozstrojone struny */
  constructor(private readonly sampleRate: number, private readonly maxFreq = 1100) {}

  reset(): void {
    this.recent = [];
    this.attack = this.sounding = this.change = undefined;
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
    // Palec wycisza strunę tuż przed powtórzeniem dźwięku, czasem na krócej niż odstęp odczytów, więc szukamy też przerwy pomiędzy nimi.
    // Cisza sprzed ostatniego uderzenia nie może zapowiadać następnego.
    const gap = now - this.struck < 50 ? Infinity : Math.min(rms(samples, WINDOW - LEVEL * 1.5, LEVEL), rms(samples, WINDOW - LEVEL * 2, LEVEL));
    const again = this.recent.length > 0 && level > gate * 2 && level > Math.min(gap, ...this.recent.map((r) => r.gap)) * 2;
    this.recent.push({ time: now, level, gap });
    if (level > gate && (level > before * 1.7 || again) && now >= this.quietUntil) {
      this.attack = { time: now };
      this.struck = now;
      for (const r of this.recent) r.gap = Infinity;
      this.quietUntil = now + 140;
    }

    const freq = level > gate ? this.find(this.long, samples, 0.9) : undefined;
    const pluck = this.finishAttack(samples, now, level) ?? this.findChange(freq, now, level);
    if (pluck) { this.sounding = pluck.freq; this.loudness = pluck.level; this.change = undefined; }
    return { reading: { level, noise: this.noise, freq }, pluck };
  }

  /**
   * Szybka gra: nowy dźwięk bywa tak głośny jak poprzedni i nie widać uderzenia, ale zmienia się wysokość.
   * Dźwięk dużo cichszy od ostatniego szarpnięcia to raczej inna, dawniej szarpnięta struna, więc go pomijamy.
   */
  private findChange(freq: number | undefined, now: number, level: number): Pluck | undefined {
    const cents = freq && this.sounding ? Math.abs(1200 * Math.log2(freq / this.sounding)) : 0;
    if (!freq || this.attack || cents < 70 || Math.abs(cents - 1200) < 50 || level < this.loudness * 0.5) {
      this.change = undefined;
      return undefined;
    }
    if (!this.change || Math.abs(1200 * Math.log2(freq / this.change.freq)) > 25) { this.change = { freq, time: now }; return undefined; }
    if (now - this.change.time < 25) return undefined;
    // Okno wypełniało się nowym dźwiękiem, zanim wysokość się ustaliła.
    this.quietUntil = now + 80;
    return { freq, level, delayMs: now - this.change.time + (WINDOW / this.sampleRate) * 1000 };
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
    return clarity >= minClarity && freq > 55 && freq < this.maxFreq ? freq : undefined;
  }
}

function rms(samples: Float32Array, from: number, count = samples.length - from): number {
  let sum = 0;
  for (let i = from; i < from + count; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / count);
}
