import { midiToFreq } from './pitch';
import { WINDOW } from './PitchListener';

const HARMONICS = 4;
/** Najniższe dźwięki, których telefon prawie nie słyszy, rozpoznajemy po wyższych składowych. */
const NEIGHBOURS = [-2, -1, 0, 1, 2];

/**
 * Sprawdza, czy właśnie zabrzmiał oczekiwany dźwięk, także gdy obok gra inny instrument.
 * Zwykłe rozpoznawanie wysokości wymaga jednego dźwięku naraz, więc przy pianinie w pokoju by nie działało.
 */
export class NoteListener {
  private readonly window = new Float32Array(WINDOW).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  private midi?: number;
  private recent: { time: number; power: number[][] }[] = [];
  private since?: number;
  private quietUntil = 0;

  constructor(private readonly sampleRate: number) {}

  /** @returns true raz, gdy pojawił się dźwięk `midi` */
  process(samples: Float32Array, now: number, midi: number | undefined): boolean {
    if (midi !== this.midi) { this.midi = midi; this.recent = []; this.since = undefined; }
    if (midi === undefined) return false;
    const power = NEIGHBOURS.map((n) => {
      const f = midiToFreq(midi + n);
      return Array.from({ length: HARMONICS }, (_, h) => this.amplitude(samples, f * (h + 1)));
    });
    this.recent = this.recent.filter((r) => now - r.time <= 200);
    const parts = power.map((row, i) => row.map((p, h) => {
      const before = Math.min(p, ...this.recent.map((r) => r.power[i][h]));
      return p > before * 1.4 ? p - before : 0;
    }));
    const rises = parts.map((row) => row.reduce((a, b) => a + b));
    this.recent.push({ time: now, power });
    const mine = rises[2], beside = Math.max(rises[0], rises[1], rises[3], rises[4]);
    // Jedna składowa to może być alikwot albo dźwięk innego instrumentu, np. G4 z pianina zamiast C3.
    const alone = Math.max(...parts[2]) > mine * 0.93;
    // Dźwięk o oktawę wyższy porusza tylko parzyste składowe.
    const octave = parts[2][0] + parts[2][2] < mine * 0.1;
    if (alone || octave || now < this.quietUntil || this.recent.length < 3 || mine < 0.006 || mine < beside * 1.15) { this.since = undefined; return false; }
    this.since ??= now;
    if (now - this.since < 45) return false;
    this.since = undefined;
    // Ta sama nuta może być następna w kolejce: nie zaliczamy jej tym samym uderzeniem.
    this.quietUntil = now + 220;
    return true;
  }

  private amplitude(samples: Float32Array, freq: number): number {
    const c = 2 * Math.cos((2 * Math.PI * freq) / this.sampleRate);
    let a = 0, b = 0;
    for (let i = 0; i < WINDOW; i++) {
      const next = samples[i] * this.window[i] + c * a - b;
      b = a;
      a = next;
    }
    return (Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) * 4) / WINDOW;
  }
}
