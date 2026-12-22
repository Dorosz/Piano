import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parsePeer, shortName } from '../src/duet/link';
import { arrange, partsFor } from '../src/duet/parts';
import { COUNTDOWN_MS, Room } from '../src/duet/room';
import { DUET_SONGS, fromScore } from '../src/duet/songs';
import { Together, type DuetMode } from '../src/duet/Together';
import { STRINGS } from '../src/guitar/strings';
import { TINES } from '../src/kalimba/tines';
import { NoteListener } from '../src/mic/NoteListener';
import { midiToFreq } from '../src/mic/pitch';
import { WINDOW } from '../src/mic/PitchListener';
import { pluckedString } from '../src/mic/synth';
import { buildSteps } from '../src/score/steps';

const [silent] = DUET_SONGS;

describe('partie', () => {
  test('wbudowane utwory: melodia i akordy mają tę samą długość, każdy instrument zagra obie partie', () => {
    for (const s of DUET_SONGS) {
      const [, at, beats] = s.chords![s.chords!.length - 1];
      expect(at + beats, s.title).toBe(s.end);
      expect(partsFor(s, 'piano')).toEqual(['melody', 'chords', 'both']);
      for (const instrument of ['guitar', 'kalimba'] as const) {
        expect(partsFor(s, instrument), s.title).toEqual(['melody', 'chords']);
        for (const part of ['melody', 'chords'] as const) {
          for (const n of arrange(s, instrument, part)!) {
            const midi = instrument === 'kalimba' ? TINES[n.lane!] : STRINGS[5 - n.lane!].midi + Number(n.label);
            expect(midi).toBe(n.midi);
            if (instrument === 'guitar') expect(Number(n.label)).toBeLessThanOrEqual(7);
          }
        }
      }
    }
  });

  test('własny plik: gitara gra górny głos, kalimba nie zagra czarnych klawiszy', () => {
    const note = (id: number, midi: number, startBeat: number, hand: 'R' | 'L') => ({ id, midi, startBeat, durationBeats: 1, hand, name: '' });
    const own = fromScore({ title: 'x', bpm: 80, measureBeats: [0], xml: '', notes: [note(0, 60, 0, 'R'), note(1, 90, 0, 'R'), note(2, 61, 1, 'R')] });
    expect(arrange(own, 'guitar', 'melody')!.map((n) => n.midi % 12)).toEqual([6, 1]);
    expect(partsFor(own, 'kalimba')).toEqual([]);
    expect(partsFor(own, 'piano')).toEqual(['melody']);
  });
});

const together = (part: 'melody' | 'chords', mode: DuetMode, log: unknown[] = []): Together =>
  new Together(buildSteps({ notes: arrange(silent, 'piano', part)! }, 'both'), silent.end, 60, mode, { onProgress: (p) => log.push(p) });

describe('granie razem', () => {
  test('utwór czeka na obie osoby', () => {
    const a = together('melody', 'wait'), b = together('chords', 'wait');
    a.partner(b.progress);
    for (let i = 0; i < 100; i++) a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([0, 'me']);
    a.noteOn(67);
    a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([0, 'partner']);
    for (let i = 0; i < 100; i++) b.tick(100);
    for (const n of [48, 52, 55]) b.noteOn(n);
    a.partner(b.progress);
    for (let i = 0; i < 100; i++) a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([1.5, 'me']);
  });

  test('za wczesna nuta się nie liczy, a „dalej” zalicza tylko tę, na którą czekamy', () => {
    const a = together('melody', 'wait');
    expect(a.noteOn(67)).toBe(false);
    a.pass();
    expect(a.state.stepIndex).toBe(0);
    for (let i = 0; i < 50; i++) a.tick(100);
    a.pass();
    expect([a.state.stepIndex, a.hits]).toEqual([1, 0]);
  });

  test('równe tempo nie staje; spóźniona nuta się liczy, pominięta nie', () => {
    const a = together('melody', 'flow');
    a.moveTo(0.3);
    expect(a.noteOn(67)).toBe(true);
    a.moveTo(2.1);
    expect(a.noteOn(67)).toBe(true);
    a.moveTo(silent.end);
    expect([a.ended, a.hits, a.total]).toEqual([true, 2, silent.melody.length]);
  });
});

describe('ustalenia dwóch telefonów', () => {
  beforeEach(() => { vi.useFakeTimers(); });

  /** Zegar gościa jest przesunięty o 5 s, a każda wiadomość idzie 20 ms. */
  function pair() {
    const log: string[] = [];
    const events = (who: string) => ({ onSetup() {}, onProgress() {}, onBeat() {}, onStop: () => { log.push(`${who} stop`); }, onProblem: (t: string) => { log.push(`${who} ${t}`); } });
    let connected = true;
    const clock = (): number => performance.now();
    const deliver = (to: () => Room) => (text: string): void => { setTimeout(() => { if (connected) to().receive(text); }, 20); };
    const host: Room = new Room(true, { name: 'Ania', instrument: 'piano' }, silent, deliver(() => guest), events('ania'), clock);
    const guest: Room = new Room(false, { name: 'Jan', instrument: 'guitar' }, DUET_SONGS[1], deliver(() => host), events('jan'), () => clock() + 5000);
    vi.advanceTimersByTime(2000);
    return { host, guest, log, cut: () => { connected = false; } };
  }

  test('dopiero dwie zgody zaczynają odliczanie, w tej samej chwili na obu telefonach', () => {
    const { host, guest } = pair();
    expect(guest.song.title).toBe(silent.title);
    expect(guest.setup!.members.map((m) => [m.name, m.instrument, m.part])).toEqual([['Ania', 'piano', 'melody'], ['Jan', 'guitar', 'chords']]);
    guest.change({ ready: true });
    vi.advanceTimersByTime(50);
    expect(host.setup!.startAt).toBeUndefined();
    host.change({ ready: true });
    vi.advanceTimersByTime(50);
    expect(guest.setup!.startAt! - guest.hostNow()).toBeCloseTo(COUNTDOWN_MS - 50, 0);
    expect(guest.hostNow()).toBeCloseTo(host.hostNow(), 0);
    guest.change({ ready: false });
    vi.advanceTimersByTime(50);
    expect(host.setup!.startAt).toBeUndefined();
  });

  test('zmiana ustaleń cofa gotowość; gość może ustawić obie osoby i utwór', () => {
    const { host, guest } = pair();
    host.change({ ready: true });
    guest.change({ member: 0, instrument: 'kalimba' });
    guest.change({ song: DUET_SONGS[2] });
    vi.advanceTimersByTime(50);
    expect(host.setup!.members[0]).toMatchObject({ instrument: 'kalimba', ready: false });
    expect([host.song.title, guest.song.title]).toEqual([DUET_SONGS[2].title, DUET_SONGS[2].title]);
  });

  test('zakończenie wraca do ustaleń, a cisza oznacza zerwane połączenie', () => {
    const { host, guest, log, cut } = pair();
    host.change({ ready: true });
    guest.change({ ready: true });
    vi.advanceTimersByTime(50);
    guest.stop();
    vi.advanceTimersByTime(50);
    expect(log).toEqual(['ania stop']);
    expect([host.setup!.startAt, guest.setup!.startAt]).toEqual([undefined, undefined]);
    cut();
    vi.advanceTimersByTime(8000);
    expect(log.some((l) => l.startsWith('jan Połączenie')) && log.some((l) => l.startsWith('ania Połączenie'))).toBe(true);
  });
});

test('nazwa telefonu w sieci', () => {
  expect(parsePeer('Ania|192.168.1.23 (2)')).toEqual({ name: 'Ania', address: '192.168.1.23' });
  expect(parsePeer('J\\195\\179zek\\032D|10.0.0.4')).toEqual({ name: 'Józek D', address: '10.0.0.4' });
  expect(parsePeer('drukarka')).toBeUndefined();
  expect(new TextEncoder().encode(shortName('Żółć'.repeat(20))).length).toBeLessThanOrEqual(40);
});

test('gitara słyszana przy grającym pianinie', () => {
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const RATE = 48000;
  const hear = (events: [number, number, number][], wanted: number): number[] => {
    const all = new Float32Array(WINDOW + RATE * 2);
    for (const [at, midi, volume] of events) {
      const tone = pluckedString(midiToFreq(midi), RATE, 1.5), from = WINDOW + Math.round(at * RATE);
      for (let i = 0; i < tone.length && from + i < all.length; i++) all[from + i] += tone[i] * volume;
    }
    for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 0.002;
    const listener = new NoteListener(RATE), found: number[] = [];
    for (let end = WINDOW; end <= all.length; end += 1600) if (listener.process(all.subarray(end - WINDOW, end), (end / RATE) * 1000, wanted)) found.push((end - WINDOW) / RATE);
    return found;
  };
  for (const [guitar, piano] of [[48, 67], [55, 69], [60, 64], [64, 72], [45, 71], [52, 74], [40, 67], [59, 71], [67, 72]]) {
    const found = hear([[0.4, piano, 0.5], [1, guitar, 0.5]], guitar);
    expect(found, `${guitar} przy ${piano}`).toHaveLength(1);
    expect(found[0]).toBeGreaterThan(1);
    expect(found[0]).toBeLessThan(1.25);
  }
  // Sąsiednie dźwięki to nie to samo.
  for (const wrong of [-2, -1, 1, 2]) expect(hear([[0.4, 60 + wrong, 0.5]], 60), `obok ${wrong}`).toEqual([]);
});
