import { midiToFreq } from './pitch';
import { WINDOW } from './PitchListener';

/** Niskie dźwięki leżą blisko siebie, więc akord oceniamy z dłuższego fragmentu. */
const LONG_S = 0.34;
/** Po uderzeniu palce muszą jeszcze przejść przez wszystkie struny. */
const SWEEP_MS = 70;
const TAIL = 48;
/** Grubsze struny brzmią w telefonie za słabo, żeby je oceniać osobno. */
const LOWEST_JUDGED = 50;
const CENTS = [-30, -15, 0, 15, 30];

export interface Strum {
  ok: boolean;
  /** Dźwięki akordu, zamiast których słychać inny: zły próg albo zły chwyt. */
  wrong: number[];
  /** Dźwięki akordu, których prawie nie słychać: stłumiona struna. */
  weak: number[];
}

/**
 * Ocenia uderzenie w struny. Wie, jaki akord ma zabrzmieć, więc przy każdej strunie porównuje
 * jej dźwięk z sąsiednimi półtonami. Dzięki temu odróżnia np. e-moll od E-dur.
 */
export class ChordListener {
  private readonly buffer: Float32Array;
  private readonly window: Float32Array;
  private recent: { time: number; level: number }[] = [];
  private noise = Infinity;
  private last?: number;
  private due?: number;

  constructor(private readonly sampleRate: number) {
    const size = Math.round(sampleRate * LONG_S);
    this.buffer = new Float32Array(size);
    this.window = new Float32Array(size).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  }

  /** @param samples ostatnie `WINDOW` próbek @param midis dźwięki oczekiwanego akordu */
  process(samples: Float32Array, now: number, midis: number[] | undefined): Strum | undefined {
    const dt = this.last === undefined ? Infinity : now - this.last;
    this.last = now;
    // Po przerwie, np. przykładzie z głośnika, zaczynamy od nowa.
    if (dt > 300) { this.recent = []; this.due = undefined; }
    this.append(samples);
    let sum = 0;
    for (let i = WINDOW - 1024; i < WINDOW; i++) sum += samples[i] * samples[i];
    const level = Math.sqrt(sum / 1024);
    this.noise = Math.max(0.0005, Math.min(level, this.noise * Math.exp(dt < 300 ? 0.00025 * dt : 0)));
    this.recent = this.recent.filter((r) => now - r.time <= 160);
    const before = this.recent.length ? Math.min(...this.recent.map((r) => r.level)) : Infinity;
    this.recent.push({ time: now, level });
    if (!midis?.length) { this.due = undefined; return undefined; }
    if (this.due === undefined) {
      if (level > Math.max(0.004, this.noise * 3) && level > before * 1.5) this.due = now + LONG_S * 1000 + SWEEP_MS;
      return undefined;
    }
    if (now < this.due) return undefined;
    this.due = undefined;
    // Wybrzmiewające struny nie są nowym uderzeniem.
    this.recent = [{ time: now, level }];
    return this.judge(midis);
  }

  private judge(midis: number[]): Strum {
    const names = new Set(midis.map((m) => m % 12)), known = new Map<number, number>();
    const strength = (m: number): number => {
      let v = known.get(m);
      if (v === undefined) known.set(m, v = Math.max(...CENTS.map((c) => this.amplitude(midiToFreq(m + c / 100)))));
      return v;
    };
    const judged = [...new Set(midis)].filter((m) => m >= LOWEST_JUDGED);
    const top = Math.max(...judged.map(strength));
    // Trzecia i piąta składowa niższej struny brzmi jak obcy dźwięk, choć chwyt jest dobry.
    const overtones = new Set(midis.flatMap((m) => [m + 19, m + 28]));
    const wrong: number[] = [], weak: number[] = [];
    for (const m of judged) {
      const other = Math.max(...[-3, -2, -1, 1, 2, 3].map((d) => m + d).filter((x) => !names.has(x % 12) && !overtones.has(x)).map(strength));
      if (other > strength(m) * 1.2 && other > top * 0.02) wrong.push(m);
      else if (strength(m) < top * 0.05) weak.push(m);
    }
    return { ok: top > 0.002 && !wrong.length && weak.length <= 1, wrong, weak };
  }

  /** Dopisuje tylko nowe próbki. Kolejne okna zachodzą na siebie, więc szukamy w nowym końca poprzedniego. */
  private append(samples: Float32Array): void {
    const { buffer } = this, end = buffer.length - TAIL;
    let from = 0;
    for (let p = samples.length - TAIL; p >= 0; p--) {
      let i = 0;
      while (i < TAIL && samples[p + i] === buffer[end + i]) i++;
      if (i === TAIL) { from = p + TAIL; break; }
    }
    const fresh = samples.length - from;
    buffer.copyWithin(0, fresh);
    buffer.set(samples.subarray(from), buffer.length - fresh);
  }

  private amplitude(freq: number): number {
    const c = 2 * Math.cos((2 * Math.PI * freq) / this.sampleRate), { buffer, window } = this;
    let a = 0, b = 0;
    for (let i = 0; i < buffer.length; i++) {
      const next = buffer[i] * window[i] + c * a - b;
      b = a;
      a = next;
    }
    return (Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) * 4) / buffer.length;
  }
}
