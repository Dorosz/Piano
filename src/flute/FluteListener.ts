import { PitchDetector } from 'pitchy';
import { WINDOW } from '../mic/PitchListener';

const SIZE = 2048;
/** Tyle ostatnich próbek przeglądamy w poszukiwaniu przerwy po języku („tu”). */
const TAIL_S = 0.045, BLOCK_S = 0.005;
const STEADY_MS = 45;

export interface FluteHeard {
  /** Wysokość w Hz, póki dźwięk trwa. */
  tone?: number;
  /** Nowy dźwięk: inna wysokość albo to samo zadęte jeszcze raz. */
  note?: number;
}

/**
 * Flet nie ma uderzenia jak struna: dźwięk trwa, dopóki trwa dech. Nowy dźwięk to stała, inna wysokość
 * albo powrót głośności po krótkiej przerwie, którą robi język.
 */
export class FluteListener {
  private readonly detector = PitchDetector.forFloat32Array(SIZE);
  private noise = 0.002;
  private recent: { time: number; level: number }[] = [];
  private sounding?: number;
  /** Najcichsza chwila przerwy; jest, gdy czekamy na ponowne zadęcie. */
  private dip?: number;
  private candidate?: { freq: number; time: number };

  constructor(private readonly sampleRate: number) {}

  /** @param samples ostatnie `WINDOW` próbek @param now czas w ms */
  process(samples: Float32Array, now: number): FluteHeard {
    const block = Math.round(this.sampleRate * BLOCK_S), blocks: number[] = [];
    for (let end = WINDOW; end > WINDOW - this.sampleRate * TAIL_S; end -= block) blocks.push(rms(samples, end - block, end));
    const level = (blocks[0] + blocks[1] + blocks[2]) / 3;
    this.noise = Math.max(0.0005, Math.min(level, this.noise * 1.004));
    const gate = Math.max(0.004, this.noise * 3);
    this.recent = this.recent.filter((r) => now - r.time <= 260);
    const peak = Math.max(level, ...this.recent.map((r) => r.level));
    this.recent.push({ time: now, level });

    const quietest = Math.min(...blocks);
    if (quietest < peak * 0.4) this.dip = Math.min(this.dip ?? Infinity, quietest);
    const freq = level > gate ? this.find(samples) : undefined;
    if (level <= gate) { this.sounding = undefined; this.dip = Math.min(this.dip ?? Infinity, level); }
    if (freq === undefined) { this.candidate = undefined; return {}; }

    // Pogłos po przerwie tylko cichnie; nowe zadęcie wyraźnie rośnie.
    const again = this.dip !== undefined && level > this.dip * 2 && level > peak * 0.5;
    const other = this.sounding === undefined || Math.abs(1200 * Math.log2(freq / this.sounding)) > 65;
    if (!again && !(other && level > peak * 0.5)) { this.candidate = undefined; return { tone: freq }; }
    if (!this.candidate || Math.abs(1200 * Math.log2(freq / this.candidate.freq)) > 35) { this.candidate = { freq, time: now }; return { tone: freq }; }
    if (now - this.candidate.time < STEADY_MS || quietest < level * 0.4) return { tone: freq };
    this.candidate = undefined;
    this.dip = undefined;
    this.sounding = freq;
    // Stara głośność nie może udawać kolejnej przerwy.
    this.recent = [{ time: now, level }];
    return { tone: freq, note: freq };
  }

  private find(samples: Float32Array): number | undefined {
    const [freq, clarity] = this.detector.findPitch(samples.subarray(WINDOW - SIZE), this.sampleRate);
    return clarity > 0.85 && freq > 450 && freq < 2400 ? freq : undefined;
  }
}

function rms(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (to - from));
}
