import { midiToFreq } from '../mic/pitch';
import { kalimbaTone, pluckedString } from '../mic/synth';
import { STRINGS } from '../guitar/strings';
import { pianoSound } from '../piano/sounds';
import { phoneOutput } from '../recorder/playback';

/** Odbiorca klawiszy: ta sama droga, którą idą klawisze z MIDI. */
export interface PianoKeys { noteOn(midi: number, velocity: number): void; noteOff(midi: number): void; pedal(value: number): void }
interface Audio { context: AudioContext; speaker: AudioNode; heard: GainNode; piano: ReturnType<typeof phoneOutput> }
interface Voice { at: number; node: AudioBufferSourceNode; loud: GainNode; heard: GainNode }

/** Dwa kciuki naraz: języczki szarpnięte w tak krótkim odstępie słychać razem. */
const TOGETHER_S = 0.15;
/** Palec na chwilę ucisza strunę, zanim ją szarpnie. Po tej ciszy rozpoznawanie słyszy powtórzony dźwięk. */
const TOUCH_S = { guitar: 0.055, kalimba: 0.09 };

let audio: Audio | undefined;
let keys: PianoKeys | undefined;
const held = new Set<number>();
let breath: { midi: number; node: OscillatorNode; gain: GainNode } | undefined;
const voices = new Map<string, Voice>();
const sounds = new Map<string, AudioBuffer>();
const listeners = new Set<(on: boolean) => void>();

function open(): Audio {
  if (!audio) {
    const context = new AudioContext();
    const speaker = context.createDynamicsCompressor();
    speaker.connect(context.destination);
    audio = { context, speaker, heard: context.createGain(), piano: phoneOutput(context) };
  }
  // iPhone przy wyciszonym dzwonku gra tylko to, co jest odtwarzaniem muzyki.
  setAudioSession('playback');
  void audio.context.resume();
  return audio;
}

export function setAudioSession(type: 'playback' | 'auto'): void {
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = type;
}

/**
 * Instrumenty na ekranie. Pianino wysyła klawisze tą samą drogą co MIDI, a struny, języczki i flet trafiają
 * do tego samego rozpoznawania, które słucha mikrofonu, więc działają na każdym ekranie.
 */
export const emulator = {
  on: false,
  set(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    if (on) void pianoSound.ready();
    this.releasePiano();
    this.hush();
    for (const cb of [...listeners]) cb(on);
  },
  /** @returns funkcja, która kończy powiadamianie */
  subscribe(cb: (on: boolean) => void): () => void {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  },
  connectPiano(to: PianoKeys): void { keys = to; },

  keyDown(midi: number, velocity: number): void {
    if (held.has(midi)) return;
    held.add(midi);
    open().piano.noteOn(midi, velocity);
    keys?.noteOn(midi, velocity);
  },
  keyUp(midi: number): void {
    if (!held.delete(midi)) return;
    audio?.piano.noteOff(midi);
    keys?.noteOff(midi);
  },
  pedal(down: boolean): void {
    const value = down ? 127 : 0;
    open().piano.pedal(value);
    keys?.pedal(value);
  },
  /** Akord C-dur na próbę wybranego brzmienia. */
  async preview(): Promise<void> {
    const { piano } = open();
    await pianoSound.ready();
    for (const midi of [60, 64, 67]) piano.noteOn(midi, 80);
    setTimeout(() => { for (const midi of [60, 64, 67]) if (!held.has(midi)) piano.noteOff(midi); }, 1200);
  },
  releasePiano(): void { for (const midi of [...held]) this.keyUp(midi); },

  strumming: false,
  /** Uderza wszystkie struny chwytu, od najgrubszej. */
  strum(shape: number[]): void {
    this.hush();
    this.strumming = true;
    shape.forEach((fret, i) => { if (fret >= 0) this.pluck('guitar', STRINGS[i].midi + fret, i); });
    this.strumming = false;
  },

  /** @param voice struna albo języczek: nowe szarpnięcie ucisza poprzednie */
  pluck(kind: 'guitar' | 'kalimba', midi: number, voice: number): void {
    const { context, speaker, heard } = open(), now = context.currentTime;
    const key = `${kind}${midi}`;
    let buffer = sounds.get(key);
    if (!buffer) {
      const samples = kind === 'guitar' ? pluckedString(midiToFreq(midi), context.sampleRate, 3) : kalimbaTone(midiToFreq(midi), context.sampleRate, 2);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples, 0);
      sounds.set(key, buffer);
    }
    // Rozpoznawanie dostaje tylko nowy dźwięk; w głośniku poprzednie nadal wybrzmiewają.
    for (const v of voices.values()) {
      if (kind === 'guitar' ? !this.strumming : now - v.at > TOGETHER_S) v.heard.gain.setTargetAtTime(0, now, 0.008);
    }
    const name = `${kind}|${voice}`, old = voices.get(name);
    if (old) { old.heard.gain.setTargetAtTime(0, now, 0.008); old.loud.gain.setTargetAtTime(0, now, 0.012); old.node.stop(now + 0.1); }
    const node = context.createBufferSource(), loud = context.createGain(), quiet = context.createGain();
    node.buffer = buffer;
    loud.gain.value = 0.7;
    node.connect(loud).connect(speaker);
    // Cisza jest tylko dla rozpoznawania; w głośniku dźwięk rusza od razu.
    const late = context.createDelay(0.2);
    late.delayTime.value = (kind === 'guitar' ? voices.size : old) ? TOUCH_S[kind] : 0;
    node.connect(late).connect(quiet).connect(heard);
    node.start();
    const mine: Voice = { at: now, node, loud, heard: quiet };
    voices.set(name, mine);
    node.onended = () => { loud.disconnect(); quiet.disconnect(); if (voices.get(name) === mine) voices.delete(name); };
  },
  /** Flet brzmi, dopóki palec jest na klawiszu. */
  blow(midi: number): void {
    this.hush();
    const { context, speaker, heard } = open(), now = context.currentTime;
    const gain = context.createGain(), loud = context.createGain(), node = context.createOscillator();
    node.setPeriodicWave(context.createPeriodicWave(new Float32Array(4), new Float32Array([0, 1, 0.05, 0.09]), { disableNormalization: true }));
    node.frequency.value = midiToFreq(midi);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.4, now + 0.03);
    loud.gain.value = 0.6;
    node.connect(gain);
    gain.connect(heard);
    gain.connect(loud).connect(speaker);
    node.start();
    node.onended = () => { gain.disconnect(); loud.disconnect(); };
    breath = { midi, node, gain };
  },
  /** @param midi tylko ten dźwięk; bez niego każdy */
  hush(midi?: number): void {
    if (!breath || (midi !== undefined && breath.midi !== midi)) return;
    const now = audio!.context.currentTime;
    breath.gain.gain.cancelScheduledValues(now);
    breath.gain.gain.setTargetAtTime(0, now, 0.012);
    breath.node.stop(now + 0.1);
    breath = undefined;
  },

  /** Dla klasy Microphone: to słyszy zamiast mikrofonu. */
  source(): { context: AudioContext; node: AudioNode } {
    const { context, heard } = open();
    return { context, node: heard };
  },
};

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  emulator.releasePiano();
  emulator.hush();
  void audio?.context.suspend();
});
