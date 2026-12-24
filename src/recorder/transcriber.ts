import { FluteListener } from '../flute/FluteListener';
import { FLUTE_NOTES } from '../flute/fingering';
import { TineListener } from '../kalimba/TineListener';
import { PitchListener } from '../mic/PitchListener';
import type { Instrument } from '../settings';

export type Heard = Exclude<Instrument, 'piano'>;
interface Sink { noteOn(midi: number, velocity: number, now: number): void; noteOff(midi: number, now: number): void }

/** Po takiej ciszy (ms) dźwięk uznajemy za skończony; krótsza to zwykle drgnięcie rozpoznawania. */
const SILENCE: Record<Heard, number> = { guitar: 250, kalimba: Infinity, flute: 90 };
/** Struna i języczek cichną same, więc dłużej ich nie zapisujemy. */
const LONGEST: Record<Heard, number> = { guitar: 4000, kalimba: 1500, flute: 12_000 };
/** Tyle trwa, zanim flet i kalimba zgłoszą pewny dźwięk. Gitara podaje to sama. */
const LATE_MS = 50;
const toMidi = (freq: number): number => Math.round(69 + 12 * Math.log2(freq / 440));

/**
 * Zamienia dźwięk z mikrofonu na nuty do nagrania. Gitara i flet grają po jednym dźwięku, kalimba także po kilka.
 * Uderzeń całych akordów na gitarze nie rozpisuje: słychać w nich za dużo strun naraz.
 */
export class Transcriber {
  private readonly strings: PitchListener;
  private readonly tines: TineListener;
  private readonly flute: FluteListener;
  private sounding: number[] = [];
  private since = 0;
  /** Początek ciszy. */
  private quiet?: number;

  constructor(private readonly instrument: Heard, rate: number, private readonly sink: Sink) {
    this.strings = new PitchListener(rate);
    this.tines = new TineListener(rate);
    this.flute = new FluteListener(rate);
  }

  /** Ostatnie zapisane dźwięki, póki brzmią. */
  get now(): readonly number[] { return this.sounding; }

  /** @param samples ostatnie `WINDOW` próbek */
  process(samples: Float32Array, now: number): void {
    let heard = true;
    if (this.instrument === 'guitar') {
      const { reading, pluck } = this.strings.process(samples, now);
      heard = reading.freq !== undefined;
      if (pluck) {
        const midi = toMidi(pluck.freq);
        if (midi >= 40 && midi <= 84) this.start([midi], Math.round(Math.max(40, Math.min(115, 200 * Math.sqrt(pluck.level)))), now - pluck.delayMs);
      }
    } else if (this.instrument === 'kalimba') {
      const midis = this.tines.process(samples, now);
      if (midis.length) this.start(midis, 80, now - LATE_MS);
    } else {
      const { tone, note } = this.flute.process(samples, now);
      heard = tone !== undefined;
      const midi = note && toMidi(note);
      if (midi && FLUTE_NOTES.includes(midi)) this.start([midi], 80, now - LATE_MS);
    }
    if (heard) this.quiet = undefined; else this.quiet ??= now;
    if (this.quiet !== undefined && now - this.quiet > SILENCE[this.instrument]) this.end(this.quiet);
    else if (now - this.since > LONGEST[this.instrument]) this.end(now);
  }

  private start(midis: number[], velocity: number, at: number): void {
    this.end(at);
    this.sounding = midis;
    this.since = at;
    this.quiet = undefined;
    for (const midi of midis) this.sink.noteOn(midi, velocity, at);
  }
  private end(at: number): void {
    for (const midi of this.sounding) this.sink.noteOff(midi, at);
    this.sounding = [];
  }
}
