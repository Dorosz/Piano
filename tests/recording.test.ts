import { FLUTE_NOTES } from '../src/flute/fingering';
import { WINDOW } from '../src/mic/PitchListener';
import { midiToFreq } from '../src/mic/pitch';
import { fluteTone, kalimbaTone, pluckedString } from '../src/mic/synth';
import { Transcriber, type Heard } from '../src/recorder/transcriber';
import { expect, test } from 'vitest';
import { toMidiFile } from '../src/recorder/midiFile';
import { Recorder } from '../src/recorder/recording';
import { toNotation } from '../src/recorder/screen';
import { loadScore } from '../src/score/loadScore';

/** Gra żywa: melodia i bas w ok. 90 uderzeniach na minutę, z drobnymi nierównościami. */
function play(): Recorder {
  const r = new Recorder();
  const events: [number, () => void][] = [];
  const add = (beat: number, beats: number, midi: number): void => {
    const at = 5000 + beat * 667 + Math.sin(beat * 9 + midi) * 18;
    events.push([at, () => r.noteOn(midi, 40 + midi % 60, at)], [at + beats * 600, () => r.noteOff(midi, at + beats * 600)]);
  };
  for (let bar = 0; bar < 6; bar++) {
    [72, 74, 76, 77, 79, 77, 76, 74].forEach((m, i) => add(bar * 4 + i / 2, 0.5, m));
    add(bar * 4, 4, [48, 45, 41, 43][bar % 4]);
  }
  events.sort((a, b) => a[0] - b[0]).forEach(([, run]) => run());
  return r;
}

test('swobodna gra daje nuty, które wczytuje aplikacja', () => {
  const r = play().finish(60000, 'Mój <utwór>')!;
  expect(r.notes[0].slice(0, 1)).toEqual([0]);
  const score = loadScore(toNotation(r, 'Ala'));
  expect(score.title).toBe('Mój <utwór>');
  expect(Math.abs(score.bpm - 90)).toBeLessThanOrEqual(3);
  expect(score.notes).toHaveLength(54);
  expect(score.notes.filter((n) => n.hand === 'R').map((n) => n.startBeat)).toEqual(Array.from({ length: 48 }, (_, i) => i / 2));
  expect(score.notes.filter((n) => n.hand === 'L').map((n) => [n.startBeat, n.midi]).slice(0, 2)).toEqual([[0, 48], [4, 45]]);
});

test('równe ósemki zostają ósemkami albo szesnastkami w każdym tempie', () => {
  for (const gap of [180, 210, 247, 280, 320, 370]) {
    const r = new Recorder();
    for (let i = 0; i < 48; i++) {
      const at = i * gap + Math.sin(i * 5) * 12;
      r.noteOn([60, 62, 64, 65, 67, 65, 64, 62][i % 8], 80, at);
      r.noteOff([60, 62, 64, 65, 67, 65, 64, 62][i % 8], at + gap * 0.8);
    }
    const { notes } = loadScore(toNotation(r.finish(1e6, 'x')!, ''));
    const steps = new Set(notes.slice(1).map((n, i) => n.startBeat - notes[i].startBeat));
    expect([...steps], `odstęp ${gap} ms`).toHaveLength(1);
    expect([0.25, 0.5, 1]).toContain([...steps][0]);
  }
});

test('jedna nuta i trzymany klawisz też się zapisują', () => {
  const r = new Recorder();
  r.pedalMove(127, 900);
  r.noteOn(60, 80, 1000);
  const done = r.finish(3000, 'x')!;
  expect(done.notes).toEqual([[0, 2000, 60, 80]]);
  expect(done.pedal).toEqual([[0, 127]]);
  expect(loadScore(toNotation(done, '')).notes).toHaveLength(1);
  expect(new Recorder().finish(0, 'pusto')).toBeUndefined();
});

test('plik MIDI ma czas, siłę i pedał', () => {
  const r = new Recorder();
  r.noteOn(60, 80, 0); r.pedalMove(127, 250); r.noteOff(60, 500); r.noteOn(60, 33, 500);
  const bytes = [...toMidiFile(r.finish(1000, 'A')!)];
  const start = bytes.indexOf(0x90);
  expect(bytes.slice(0, 4)).toEqual([0x4d, 0x54, 0x68, 0x64]);
  expect(bytes.slice(start)).toEqual([0x90, 60, 80, 0x81, 0x70, 0xb0, 64, 127, 0x81, 0x70, 0x80, 60, 0, 0, 0x90, 60, 33,
    0x83, 0x60, 0x80, 60, 0, 0, 0xb0, 64, 0, 0, 0xff, 0x2f, 0]);
});

/** Gra melodię na sztucznym instrumencie i przepuszcza ją przez rozpoznawanie, tak jak mikrofon. */
function record(instrument: Heard, tune: [midis: number[], beats: number][], beat: number): Recorder {
  const rate = 48000, seconds = tune.reduce((s, [, b]) => s + b * beat, 0) + 2;
  const sound = new Float32Array(Math.ceil(seconds * rate)).map((_, i) => Math.sin(i * 12.9898) * 0.0006);
  let at = 0.5;
  for (const [midis, beats] of tune) {
    for (const midi of midis) {
      const f = midiToFreq(midi), long = beats * beat;
      const tone = instrument === 'guitar' ? pluckedString(f, rate, long) : instrument === 'kalimba' ? kalimbaTone(f, rate, 1.5) : fluteTone(f, rate, long - 0.03);
      tone.forEach((v, i) => { sound[Math.round(at * rate) + i] += v * 0.4; });
    }
    at += beats * beat;
  }
  const r = new Recorder(), t = new Transcriber(instrument, rate, r);
  for (let end = WINDOW; end <= sound.length; end += 1600) t.process(sound.subarray(end - WINDOW, end), (end / rate) * 1000);
  return r;
}

test('gitara, kalimba i flet: zagrana melodia wraca jako te same nuty i rytm', () => {
  const tune: [number, number][] = [[0, 1], [2, 1], [4, 1], [5, 1], [7, 2], [7, 2], [5, 1], [4, 1], [2, 1], [4, 1], [0, 4]];
  for (const [instrument, base] of [['guitar', 48], ['guitar', 60], ['kalimba', 60], ['flute', FLUTE_NOTES[0]]] as const) {
    const done = record(instrument, tune.map(([m, b]) => [[base + m], b]), 0.5).finish(1e6, 'Próba')!;
    done.instrument = instrument;
    const score = loadScore(toNotation(done, ''));
    expect(score.notes.map((n) => n.midi), instrument).toEqual(tune.map(([m]) => base + m));
    const unit = score.notes[1].startBeat - score.notes[0].startBeat;
    expect(score.notes.map((n) => (n.startBeat - score.notes[0].startBeat) / unit), instrument).toEqual([0, 1, 2, 3, 4, 6, 8, 9, 10, 11, 12]);
    expect(score.notes.every((n) => n.hand === 'R')).toBe(true);
    expect(toNotation(done, '')).not.toContain('<staff>2</staff>');
  }
});

test('kalimba: dwa języczki naraz to jeden akord', () => {
  const done = record('kalimba', [[[60, 64], 1], [[62], 1], [[64, 67], 1], [[72], 1]], 0.6).finish(1e6, 'Próba')!;
  expect(done.notes.map(([, , midi]) => midi)).toEqual([60, 64, 62, 64, 67, 72]);
});
