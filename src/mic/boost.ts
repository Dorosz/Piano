/** Do takiego poziomu szumu (RMS) podnosimy cichy mikrofon. Progi rozpoznawania leżą tuż nad nim. */
const FLOOR = 0.0008;
const MAX = 12;
/** Tyle kolejnych odczytów (ok. 0,25 s) musi być cicho: pojedynczy odczyt to za mało, a po włączeniu dźwięk narasta. */
const STEADY = 8;

/**
 * Dobiera wzmocnienie do najcichszej chwili, jaką słyszał mikrofon. Tylko rośnie i tylko w ciszy,
 * więc nie zmienia kształtu granych dźwięków, inaczej niż automatyczne wzmocnienie telefonu.
 */
export class Boost {
  /** Czy przyszło cokolwiek poza zerami. */
  heard = false;
  private gain = 1;
  private recent: number[] = [];

  /** @param samples dźwięk przed wzmocnieniem */
  process(samples: Float32Array): number {
    let sum = 0;
    for (const v of samples) sum += v * v;
    if (!sum) return this.gain;
    this.heard = true;
    this.recent.push(Math.sqrt(sum / samples.length));
    if (this.recent.length > STEADY) this.recent.shift();
    if (this.recent.length === STEADY) this.gain = Math.max(this.gain, Math.min(MAX, FLOOR / Math.max(...this.recent)));
    return this.gain;
  }
}
