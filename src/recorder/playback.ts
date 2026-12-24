import { midiToFreq } from '../mic/pitch';
import { fluteTone, kalimbaTone, pluckedString } from '../mic/synth';
import { PIANO_CHANNEL, pianoSound } from '../piano/sounds';
import type { Recording } from './recording';

interface Output { noteOn(midi: number, velocity: number): void; noteOff(midi: number): void; pedal(value: number): void; close(): void }

/** Pianino gra samo: dostaje te same klawisze, siłę i pedał. */
export function pianoOutput(send: (bytes: number[]) => Promise<void>, onError: (e: unknown) => void): Output {
  const out = (...bytes: number[]): void => { send(bytes).catch(onError); };
  return {
    noteOn: (midi, velocity) => out(0x90 | PIANO_CHANNEL, midi, velocity),
    noteOff: (midi) => out(0x80 | PIANO_CHANNEL, midi, 0),
    pedal: (value) => out(0xb0 | PIANO_CHANNEL, 64, value),
    close: () => {},
  };
}

/** Brzmienie z telefonu, gdy pianino nie jest podłączone. @param shared kontekst, którego nie wolno zamykać */
export function phoneOutput(shared?: AudioContext): Output {
  const ctx = shared ?? new AudioContext();
  void ctx.resume();
  void pianoSound.ready();
  const main = ctx.createDynamicsCompressor();
  main.connect(ctx.destination);
  let sound = pianoSound.id, input = pianoSound.filter(ctx, main);
  const playing = new Map<number, { nodes: AudioScheduledSourceNode[]; gain: GainNode }>();
  const waiting = new Set<number>();
  let down = false;
  const release = (midi: number): void => {
    const tone = playing.get(midi);
    if (!tone) return;
    playing.delete(midi);
    tone.gain.gain.cancelScheduledValues(ctx.currentTime);
    tone.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    for (const n of tone.nodes) n.stop(ctx.currentTime + 0.6);
  };
  return {
    noteOn(midi, velocity) {
      release(midi);
      waiting.delete(midi);
      if (sound !== pianoSound.id) { sound = pianoSound.id; input = pianoSound.filter(ctx, main); }
      const gain = ctx.createGain(), now = ctx.currentTime, loud = (velocity / 127) ** 1.5;
      gain.connect(input);
      const sources = pianoSound.sources(ctx, midi);
      if (sources) {
        gain.gain.value = (0.8 * loud * pianoSound.level) / sources.length;
        for (const { node, start } of sources) { node.connect(gain); node.start(now, start); }
        playing.set(midi, { nodes: sources.map((s) => s.node), gain });
      } else {
        // Próbki jeszcze się wczytują.
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.35 * loud, now + 0.006);
        gain.gain.setTargetAtTime(0, now + 0.01, 1.4 * 2 ** ((60 - midi) / 24));
        osc.connect(gain);
        osc.start(now);
        playing.set(midi, { nodes: [osc], gain });
      }
      playing.get(midi)!.nodes[0].onended = () => gain.disconnect();
    },
    noteOff(midi) { if (down) waiting.add(midi); else release(midi); },
    pedal(value) {
      down = value >= 64;
      if (!down) { waiting.forEach(release); waiting.clear(); }
    },
    close: () => { if (!shared) void ctx.close(); },
  };
}

/** Gitara, kalimba albo flet z głośnika. Dźwięki liczymy z góry, żeby odtwarzanie się nie zacinało. */
export function instrumentOutput(instrument: NonNullable<Recording['instrument']>, midis: Iterable<number>): Output {
  const ctx = new AudioContext(), main = ctx.createDynamicsCompressor(), rate = ctx.sampleRate;
  void ctx.resume();
  main.connect(ctx.destination);
  const sounds = new Map([...new Set(midis)].map((midi) => {
    const f = midiToFreq(midi);
    const samples = instrument === 'guitar' ? pluckedString(f, rate, 4) : instrument === 'kalimba' ? kalimbaTone(f, rate, 2) : fluteTone(f, rate, 12.5);
    const buffer = ctx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    return [midi, buffer] as const;
  }));
  const playing = new Map<number, GainNode>();
  const noteOff = (midi: number): void => {
    playing.get(midi)?.gain.setTargetAtTime(0, ctx.currentTime, instrument === 'flute' ? 0.02 : 0.12);
    playing.delete(midi);
  };
  return {
    noteOn(midi, velocity) {
      noteOff(midi);
      const node = ctx.createBufferSource(), gain = ctx.createGain();
      node.buffer = sounds.get(midi)!;
      gain.gain.value = 0.3 + 0.6 * (velocity / 127);
      node.connect(gain).connect(main);
      node.start();
      node.onended = () => gain.disconnect();
      playing.set(midi, gain);
    },
    noteOff,
    pedal: () => {},
    close: () => { void ctx.close(); },
  };
}

/** Odtwarza nagranie. `onFrame` dostaje czas i wciśnięte klawisze; `onEnd` jest wołane raz. Zwraca funkcję zatrzymującą. */
export function playRecording(r: Recording, output: Output, onFrame: (ms: number, keys: Set<number>) => void, onEnd: () => void): () => void {
  const events: { time: number; order: number; run(): void }[] = [];
  const keys = new Set<number>();
  for (const [time, duration, midi, velocity] of r.notes) {
    events.push({ time, order: 2, run: () => { keys.add(midi); output.noteOn(midi, velocity); } });
    events.push({ time: time + duration, order: 0, run: () => { keys.delete(midi); output.noteOff(midi); } });
  }
  for (const [time, value] of r.pedal) events.push({ time, order: 1, run: () => output.pedal(value) });
  events.sort((a, b) => a.time - b.time || a.order - b.order);

  const begin = performance.now() + 300;
  let next = 0, done = false;
  const stop = (): void => {
    if (done) return;
    done = true;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    for (const midi of keys) output.noteOff(midi);
    keys.clear();
    output.pedal(0);
    setTimeout(() => output.close(), 700);
    onFrame(0, keys);
    onEnd();
  };
  // Zegar gęstszy niż klatki ekranu, żeby rytm był równy.
  const timer = setInterval(() => {
    const now = performance.now() - begin;
    while (next < events.length && events[next].time <= now) events[next++].run();
    if (now > r.length + 400) stop();
  }, 4);
  const draw = (): void => {
    onFrame(Math.max(0, performance.now() - begin), keys);
    frame = requestAnimationFrame(draw);
  };
  let frame = requestAnimationFrame(draw);
  return stop;
}
