import type { Recording } from './recording';

interface Output { noteOn(midi: number, velocity: number): void; noteOff(midi: number): void; pedal(value: number): void; close(): void }

/** Pianino gra samo: dostaje te same klawisze, siłę i pedał. */
export function pianoOutput(send: (bytes: number[]) => Promise<void>, onError: (e: unknown) => void): Output {
  const out = (...bytes: number[]): void => { send(bytes).catch(onError); };
  return {
    noteOn: (midi, velocity) => out(0x90, midi, velocity),
    noteOff: (midi) => out(0x80, midi, 0),
    pedal: (value) => out(0xb0, 64, value),
    close: () => {},
  };
}

/** Proste brzmienie z telefonu, gdy pianino nie jest podłączone. @param shared kontekst, którego nie wolno zamykać */
export function phoneOutput(shared?: AudioContext): Output {
  const ctx = shared ?? new AudioContext();
  void ctx.resume();
  const main = ctx.createDynamicsCompressor();
  main.connect(ctx.destination);
  const playing = new Map<number, { osc: OscillatorNode; gain: GainNode }>();
  const waiting = new Set<number>();
  let down = false;
  const release = (midi: number): void => {
    const tone = playing.get(midi);
    if (!tone) return;
    playing.delete(midi);
    tone.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    tone.osc.stop(ctx.currentTime + 0.6);
  };
  return {
    noteOn(midi, velocity) {
      release(midi);
      waiting.delete(midi);
      const osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      osc.type = 'triangle';
      osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.35 * (velocity / 127) ** 1.5, now + 0.006);
      gain.gain.setTargetAtTime(0, now + 0.01, 1.4 * 2 ** ((60 - midi) / 24));
      osc.connect(gain).connect(main);
      osc.start(now);
      playing.set(midi, { osc, gain });
    },
    noteOff(midi) { if (down) waiting.add(midi); else release(midi); },
    pedal(value) {
      down = value >= 64;
      if (!down) { waiting.forEach(release); waiting.clear(); }
    },
    close: () => { if (!shared) void ctx.close(); },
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
