import { SAMPLE_RATE } from './transcribe';

export interface Tone { time: number; duration: number; midi: number }

let context: AudioContext | undefined;
let stopCurrent: (() => void) | undefined;

/** Odczytuje plik i zamienia go na mono 22 050 Hz, bo takiego dźwięku oczekuje model. */
export async function decode(file: File): Promise<AudioBuffer> {
  const source = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(source.duration * SAMPLE_RATE)), SAMPLE_RATE);
  const node = offline.createBufferSource();
  node.buffer = source;
  node.connect(offline.destination);
  node.start();
  return offline.startRendering();
}

export function stop(): void {
  stopCurrent?.();
  stopCurrent = undefined;
}

/** Gra fragment nagrania. `onTime` dostaje bieżącą sekundę nagrania, a na końcu `undefined`. */
export function playRecording(buffer: AudioBuffer, from: number, to: number, onTime: (t?: number) => void): void {
  start(from, to, onTime, (ctx, at, out) => {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(out);
    node.start(at, from, to - from);
  });
}

/** Gra zapisane nuty prostym brzmieniem, w tempie nagrania. */
export function playTones(tones: Tone[], from: number, to: number, onTime: (t?: number) => void): void {
  start(from, to, onTime, (ctx, at, out) => {
    for (const tone of tones) {
      if (tone.time < from - 0.01 || tone.time >= to) continue;
      const begin = Math.max(at, at + tone.time - from), end = begin + Math.max(0.15, tone.duration);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, begin);
      gain.gain.linearRampToValueAtTime(0.16, begin + 0.008);
      gain.gain.setTargetAtTime(0.03, begin + 0.01, 0.35);
      gain.gain.setTargetAtTime(0, end, 0.06);
      gain.connect(out);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 440 * 2 ** ((tone.midi - 69) / 12);
      osc.connect(gain);
      osc.start(begin);
      osc.stop(end + 0.4);
    }
  });
}

function start(from: number, to: number, onTime: (t?: number) => void,
  schedule: (ctx: AudioContext, at: number, out: AudioNode) => void): void {
  stop();
  context ??= new AudioContext();
  const ctx = context;
  void ctx.resume();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  const at = ctx.currentTime + 0.08;
  schedule(ctx, at, out);
  let frame = 0;
  const finish = (): void => {
    cancelAnimationFrame(frame);
    out.disconnect();
    onTime(undefined);
  };
  stopCurrent = finish;
  const tick = (): void => {
    const t = from + ctx.currentTime - at;
    if (t >= to) { stop(); return; }
    onTime(Math.max(from, t));
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}
