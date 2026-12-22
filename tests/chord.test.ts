import { beforeEach, expect, test, vi } from 'vitest';
import { chordMidis } from '../src/guitar/chords';
import { chordShape } from '../src/duet/parts';
import { ChordListener, type Strum } from '../src/mic/ChordListener';
import { midiToFreq } from '../src/mic/pitch';
import { WINDOW } from '../src/mic/PitchListener';
import { pluckedString } from '../src/mic/synth';

// Ten sam „przypadek” przy każdym uruchomieniu, żeby wynik testów się nie zmieniał.
beforeEach(() => {
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
});

const RATE = 48000;
const CHORDS: Record<string, [number, boolean]> = { Em: [4, true], Am: [9, true], Dm: [2, true], E: [4, false], A: [9, false], D: [2, false], C: [0, false], G: [7, false], F: [5, false] };
const midis = (name: string): number[] => chordMidis(chordShape(...CHORDS[name]));

/** Uderzenia w struny: [sekunda, dźwięki]. Struny ruszają po kolei co 12 ms, z małym rozstrojeniem. */
function hear(strums: [number, number[]][], wanted: number[], seconds = 1.2, noise = 0.001): Strum[] {
  const out = new Float32Array(RATE * seconds).map(() => (Math.random() - 0.5) * noise);
  for (const [at, notes] of strums) notes.forEach((m, s) => {
    const tone = pluckedString(midiToFreq(m + (s % 2 ? 0.06 : -0.06)), RATE, 1.5), from = Math.round((at + s * 0.012) * RATE);
    for (let i = 0; i < tone.length && from + i < out.length; i++) out[from + i] += tone[i] * 0.15;
  });
  const listener = new ChordListener(RATE), found: Strum[] = [];
  // Okna przychodzą nierówno, tak jak klatki w telefonie.
  for (let end = WINDOW, k = 0; end <= out.length; end += 1440 + (k++ % 3) * 128) {
    const strum = listener.process(out.slice(end - WINDOW, end), (end / RATE) * 1000, wanted);
    if (strum) found.push(strum);
  }
  return found;
}

test('dobry akord jest zaliczony raz, a każdy inny odrzucony', () => {
  for (const wanted of Object.keys(CHORDS)) for (const played of Object.keys(CHORDS)) {
    const found = hear([[0.2, midis(played)]], midis(wanted));
    expect(found, `${played} zamiast ${wanted}`).toHaveLength(1);
    expect(found[0].ok, `${played} zamiast ${wanted}: ${JSON.stringify(found[0])}`).toBe(wanted === played);
  }
}, 30000);

test('wskazuje strunę na złym progu, wybacza jedną stłumioną i nie zalicza jednej struny', () => {
  expect(hear([[0.2, midis('E')]], midis('Em'))[0].wrong).toEqual([55]);
  expect(hear([[0.2, midis('Am').filter((m) => m !== 60)]], midis('Am'))[0]).toMatchObject({ ok: true, weak: [60] });
  expect(hear([[0.2, [64]]], midis('Em'))[0].ok).toBe(false);
});

test('drugie uderzenie liczy się osobno, a cisza i szum wcale', () => {
  expect(hear([[0.2, midis('G')], [1.2, midis('G')]], midis('G'), 2.2).map((s) => s.ok)).toEqual([true, true]);
  expect(hear([], midis('G'), 1.5, 0.02)).toEqual([]);
});
