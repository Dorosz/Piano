import { FluteListener } from '../src/flute/FluteListener';
import { FLUTE_NOTES } from '../src/flute/fingering';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { PitchListener, WINDOW, type Pluck } from '../src/mic/PitchListener';
import { centsFrom, matchNote, midiToFreq } from '../src/mic/pitch';
import { kalimbaTone, pluckedString, fluteTone } from '../src/mic/synth';
import { Boost } from '../src/mic/boost';
import { TineListener } from '../src/kalimba/TineListener';
import { SCALE } from '../src/kalimba/tines';

const RATE = 48000;

// Ten sam „przypadek” przy każdym uruchomieniu, żeby wynik testów się nie zmieniał.
beforeEach(() => {
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
});

/** Przepuszcza dźwięk przez rozpoznawanie tak jak mikrofon: ok. 30 razy na sekundę. */
function listen(sound: Float32Array, noise = 0.0008): { plucks: Pluck[]; freqs: number[] } {
  const all = new Float32Array(WINDOW + sound.length);
  all.set(sound, WINDOW);
  for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 2 * noise;
  const listener = new PitchListener(RATE);
  const plucks: Pluck[] = [], freqs: number[] = [];
  for (let end = WINDOW; end <= all.length; end += 1600) {
    const { pluck, reading } = listener.process(all.subarray(end - WINDOW, end), (end / RATE) * 1000);
    if (pluck) plucks.push(pluck);
    if (reading.freq) freqs.push(reading.freq);
  }
  return { plucks, freqs };
}

function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const silence = (seconds: number): Float32Array => new Float32Array(RATE * seconds);
/** Mikrofon telefonu tłumi basy: filtr górnoprzepustowy ok. 200 Hz. */
function phoneMic(sound: Float32Array): Float32Array {
  const out = new Float32Array(sound.length), a = Math.exp((-2 * Math.PI * 200) / RATE);
  for (let i = 1; i < sound.length; i++) out[i] = a * (out[i - 1] + sound[i] - sound[i - 1]);
  return out;
}

describe('rozpoznawanie gitary', () => {
  test('każdy dźwięk 40–76: jedno uderzenie, właściwa wysokość, szybko', () => {
    for (let midi = 40; midi <= 76; midi++) {
      const { plucks } = listen(join(silence(0.3), phoneMic(pluckedString(midiToFreq(midi), RATE, 1.2))));
      expect(plucks.map((p) => matchNote(p.freq, midi)), `dźwięk ${midi}`).toEqual(['hit']);
      expect(plucks[0].delayMs).toBeLessThan(200);
    }
  });

  test('powtórzona nuta liczy się za każdym razem', () => {
    const note = pluckedString(midiToFreq(64), RATE, 0.5);
    expect(listen(join(silence(0.3), note, note, note, note)).plucks).toHaveLength(4);
  });

  test('szybkie dźwięki jednej struny, równie głośne i bez przerwy', () => {
    const tune = [64, 65, 67, 68, 67, 65, 66, 68, 64, 67, 65, 68];
    for (const gap of [0.25, 0.35]) {
      const { plucks } = listen(join(silence(0.3), ...tune.map((m) => pluckedString(midiToFreq(m), RATE, 1.5).subarray(0, RATE * gap))));
      expect(plucks.map((p) => Math.round(69 + 12 * Math.log2(p.freq / 440))), `co ${gap} s`).toEqual(tune);
    }
  });

  test('dawna struna, która brzmi dłużej, nie udaje nowego dźwięku', () => {
    const low = pluckedString(midiToFreq(50), RATE, 3), high = pluckedString(midiToFreq(64), RATE, 3);
    const sum = low.map((v, i) => 0.12 * v + (i > RATE * 0.6 ? high[i - RATE * 0.6] * Math.exp(-(i / RATE - 0.6) * 4) : 0));
    expect(listen(join(silence(0.3), sum)).plucks.map((p) => Math.round(69 + 12 * Math.log2(p.freq / 440)))).toEqual([50, 64]);
  });

  test('stroik widzi rozstrojenie z dokładnością do 2 centów', () => {
    for (const [midi, off] of [[40, -30], [45, 12], [50, 5], [55, -5], [59, 40], [64, -80]]) {
      const { freqs } = listen(join(silence(0.2), pluckedString(midiToFreq(midi + off / 100), RATE, 2)));
      const sorted = freqs.map((f) => centsFrom(f, midi)).sort((a, b) => a - b);
      expect(Math.abs(sorted[sorted.length >> 1] - off), `struna ${midi}`).toBeLessThan(2);
    }
  });

  test('stuknięcie i szum to nie dźwięk', () => {
    const knock = new Float32Array(RATE).map((_, i) => (Math.random() * 2 - 1) * 0.6 * Math.exp(-i / 700));
    expect(listen(join(silence(0.3), knock)).plucks).toEqual([]);
    expect(listen(silence(2), 0.05).plucks).toEqual([]);
  });
});

describe('rozpoznawanie kalimby', () => {
  const hear = (events: [at: number, midi: number][], seconds: number, detune = 0, noise = 0.001): number[][] => {
    const all = new Float32Array(WINDOW + RATE * seconds);
    for (const [at, midi] of events) {
      const tone = kalimbaTone(midiToFreq(midi + detune / 100), RATE, 2.5), from = WINDOW + Math.round(at * RATE);
      for (let i = 0; i < tone.length && from + i < all.length; i++) all[from + i] += tone[i] * 0.4;
    }
    for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 2 * noise;
    const listener = new TineListener(RATE);
    const heard: number[][] = [];
    for (let end = WINDOW; end <= all.length; end += 1600) {
      const found = listener.process(all.subarray(end - WINDOW, end), (end / RATE) * 1000);
      if (found.length) heard.push(found);
    }
    return heard;
  };

  test('każdy z 17 języczków, także rozstrojony i gdy poprzednie jeszcze brzmią', () => {
    for (const detune of [-25, 0, 25]) {
      expect(hear(SCALE.map((midi, i) => [0.3 + i * 0.35, midi]), 7, detune), `rozstrojenie ${detune}`).toEqual(SCALE.map((m) => [m]));
    }
    const down = [...SCALE].reverse();
    expect(hear(down.map((midi, i) => [0.3 + i * 0.35, midi]), 7)).toEqual(down.map((m) => [m]));
  });

  test('powtórzony dźwięk, akord i cisza', () => {
    expect(hear([[0.3, 60], [0.8, 60], [1.3, 60]], 2)).toEqual([[60], [60], [60]]);
    expect(hear([[0.3, 60], [0.31, 64], [0.32, 67]], 1.5).flat().sort()).toEqual([60, 64, 67]);
    expect(hear([], 3)).toEqual([]);
    expect(hear([], 3, 0, 0.05)).toEqual([]);
  });
});

describe('flet', () => {
  /** @param events początek, dźwięk i długość w sekundach */
  const hear = (events: [number, number, number][], seconds: number, { cents = 0, noise = 0.001, echo = 0, volume = 0.4 } = {}): number[] => {
    let all = new Float32Array(WINDOW + Math.ceil(RATE * seconds));
    for (const [at, midi, length] of events) {
      const tone = fluteTone(midiToFreq(midi + cents / 100), RATE, length), from = WINDOW + Math.round(at * RATE);
      for (let i = 0; i < tone.length && from + i < all.length; i++) all[from + i] += tone[i] * volume;
    }
    // Pogłos pokoju: kilka opóźnionych, coraz cichszych kopii.
    if (echo) {
      const dry = all;
      all = dry.slice();
      for (let k = 1; k <= 8; k++) for (let i = 0, d = Math.round(RATE * (0.013 * k + 0.0017 * k * k)); i + d < all.length; i++) all[i + d] += dry[i] * echo * 0.7 ** k;
    }
    for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 2 * noise;
    const listener = new FluteListener(RATE), heard: number[] = [];
    for (let end = WINDOW; end <= all.length; end += 1600) {
      const { note } = listener.process(all.subarray(end - WINDOW, end), (end / RATE) * 1000);
      if (note) heard.push(Math.round(69 + 12 * Math.log2(note / 440) - cents / 100));
    }
    return heard;
  };
  const line = (midis: number[], step: number, length: number): [number, number, number][] => midis.map((m, i) => [0.3 + i * step, m, length]);

  // Ostatnia długość to legato: dźwięki lekko na siebie zachodzą.
  test.each([{}, { cents: 35 }, { cents: -35 }, { echo: 0.4 }, { volume: 0.06 }])('każdy dźwięk w górę i w dół: %j', (options) => {
    const scale = [...FLUTE_NOTES, ...[...FLUTE_NOTES].reverse().slice(1)];
    for (const length of [0.25, 0.33, 0.36]) expect(hear(line(scale, 0.35, length), scale.length * 0.35 + 1, options), `długość ${length}`).toEqual(scale);
  });

  test('„tu, tu, tu” to osobne dźwięki, a długi dźwięk to jeden', () => {
    for (const midi of [72, 79, 86]) {
      expect(hear(line([midi, midi, midi, midi], 0.4, 0.34), 2.5)).toEqual([midi, midi, midi, midi]);
      expect(hear(line([midi, midi, midi, midi], 0.4, 0.34), 2.5, { echo: 0.4 }), `pogłos ${midi}`).toEqual([midi, midi, midi, midi]);
      expect(hear([[0.3, midi, 3]], 4, { echo: 0.4 })).toEqual([midi]);
    }
  });

  test('cisza i szum to nie dźwięk', () => {
    expect(hear([], 3)).toEqual([]);
    expect(hear([], 3, { noise: 0.05 })).toEqual([]);
  });
});

describe('cichy mikrofon', () => {
  /** Ten sam szum i ta sama gitara, tylko ciszej, tak jak podaje je telefon ze słabym mikrofonem. */
  const hear = (midi: number, volume: number): { heard: number; plucks: Pluck[] } => {
    const string = pluckedString(midiToFreq(midi), RATE, 2), all = new Float32Array(RATE * 3);
    for (let i = 0; i < all.length; i++) all[i] = (Math.random() - 0.5) * 0.0004;
    string.forEach((v, i) => { all[RATE + i] += v * volume; });
    const boost = new Boost(), listener = new PitchListener(RATE), boosted = new Float32Array(all.length), plucks: Pluck[] = [];
    let heard = 0;
    for (let end = 1440; end <= all.length; end += 1440) {
      const gain = boost.process(all.subarray(Math.max(0, end - 2048), end));
      for (let i = end; i < Math.min(all.length, end + 1440); i++) boosted[i] = all[i] * gain;
      if (end < WINDOW) continue;
      const { reading, pluck } = listener.process(boosted.subarray(end - WINDOW, end), (end / RATE) * 1000);
      if (reading.freq && matchNote(reading.freq, midi) === 'hit') heard++;
      if (pluck) plucks.push(pluck);
    }
    return { heard: heard * 0.03, plucks };
  };

  test('stroik słyszy wszystkie struny i nie myli szumu z graniem', () => {
    for (const midi of [40, 45, 50, 55, 59, 64]) {
      const { heard, plucks } = hear(midi, 0.0125);
      expect(heard, `struna ${midi}`).toBeGreaterThan(0.6);
      expect(plucks.map((p) => matchNote(p.freq, midi)), `struna ${midi}`).toEqual(['hit']);
      expect(hear(midi, 0)).toEqual({ heard: 0, plucks: [] });
    }
  });

  test('głośnego mikrofonu nie wzmacnia, a same zera zgłasza jako brak dźwięku', () => {
    const loud = new Boost(), dead = new Boost();
    for (let i = 0; i < 20; i++) {
      expect(loud.process(new Float32Array(2048).map(() => (Math.random() - 0.5) * 0.01))).toBe(1);
      dead.process(new Float32Array(2048));
    }
    expect([loud.heard, dead.heard]).toEqual([true, false]);
  });
});

test('szybko powtórzony ten sam dźwięk nie ginie, gdy palec wycisza strunę tylko na chwilę', () => {
  const rate = 48000, gap = Math.round(rate * 0.25), quiet = Math.round(rate * 0.02);
  for (const midi of [40, 52, 64, 76]) for (const phase of [0, 800]) {
    const sound = new Float32Array(rate * 3).map((_, i) => Math.sin(i * 12.9898) * 0.0006);
    for (let k = 0; k < 6; k++) pluckedString(midiToFreq(midi), rate, 1).subarray(0, k < 5 ? gap : rate).forEach((v, i) => {
      sound[rate / 2 + k * gap + i] += v * 0.4 * (k < 5 && i > gap - quiet ? 0.05 : 1);
    });
    const listener = new PitchListener(rate);
    let plucks = 0;
    for (let end = WINDOW + phase; end <= sound.length; end += 1600) if (listener.process(sound.subarray(end - WINDOW, end), end / 48).pluck) plucks++;
    expect(plucks, `dźwięk ${midi}`).toBe(6);
  }
});
