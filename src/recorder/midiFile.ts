import type { Recording } from './recording';

const TICKS = 480;
const MS_PER_BEAT = 500;
/** Numery brzmień General MIDI, od zera. */
const PROGRAMS = { piano: 0, guitar: 24, kalimba: 108, flute: 74 };

/** Wierna kopia gry: czasy co do ~1 ms, siła i pedał. Bez podziału na takty, bo gra była swobodna. */
export function toMidiFile(r: Recording): Uint8Array<ArrayBuffer> {
  const events: { time: number; order: number; bytes: number[] }[] = [];
  for (const [time, duration, midi, velocity] of r.notes) {
    events.push({ time, order: 2, bytes: [0x90, midi, velocity] }, { time: time + duration, order: 0, bytes: [0x80, midi, 0] });
  }
  for (const [time, value] of r.pedal) events.push({ time, order: 1, bytes: [0xb0, 64, value] });
  events.push({ time: r.length, order: 3, bytes: [0xb0, 64, 0] });
  // W tej samej chwili najpierw puszczamy klawisz, potem naciskamy go znowu.
  events.sort((a, b) => a.time - b.time || a.order - b.order);

  const title = [...new TextEncoder().encode(r.title)];
  const track = [0, 0xff, 0x03, ...length(title.length), ...title, 0, 0xff, 0x51, 3, ...int(MS_PER_BEAT * 1000, 3),
    ...(r.instrument ? [0, 0xc0, PROGRAMS[r.instrument]] : [])];
  let last = 0;
  for (const e of events) {
    const tick = Math.round((e.time * TICKS) / MS_PER_BEAT);
    track.push(...length(tick - last), ...e.bytes);
    last = tick;
  }
  track.push(0, 0xff, 0x2f, 0);
  return new Uint8Array([...ascii('MThd'), ...int(6, 4), ...int(0, 2), ...int(1, 2), ...int(TICKS, 2),
    ...ascii('MTrk'), ...int(track.length, 4), ...track]);
}

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const int = (value: number, bytes: number): number[] => Array.from({ length: bytes }, (_, i) => (value >> (8 * (bytes - 1 - i))) & 0xff);

/** Liczba o zmiennej długości: po 7 bitów w bajcie. */
function length(value: number): number[] {
  const out = [value & 0x7f];
  for (let v = value >> 7; v > 0; v >>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
}
