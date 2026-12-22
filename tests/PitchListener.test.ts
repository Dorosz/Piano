import { describe, expect, test } from 'vitest';
import { PitchListener, WINDOW, type Pluck } from '../src/guitar/PitchListener';
import { centsFrom, matchNote, midiToFreq } from '../src/guitar/strings';
import { pluckedString } from '../src/guitar/synth';

const RATE = 48000;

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
