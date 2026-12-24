import { pieces, RtcLink, signalPayload } from '../src/duet/rtc';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parsePeer, shortName } from '../src/duet/link';
import { arrange, partsFor } from '../src/duet/parts';
import { COUNTDOWN_MS, Room } from '../src/duet/room';
import { DUET_SONGS, fromScore } from '../src/duet/songs';
import { Together, type DuetMode } from '../src/duet/Together';
import { FLUTE_NOTES } from '../src/flute/fingering';
import { STRINGS } from '../src/guitar/strings';
import { TINES } from '../src/kalimba/tines';
import { NoteListener } from '../src/mic/NoteListener';
import { midiToFreq } from '../src/mic/pitch';
import { WINDOW } from '../src/mic/PitchListener';
import { fluteTone, kalimbaTone, pluckedString } from '../src/mic/synth';
import { buildSteps } from '../src/score/steps';

const [silent] = DUET_SONGS;

describe('partie', () => {
  test('wbudowane utwory: melodia i akordy mają tę samą długość, każdy instrument zagra obie partie', () => {
    for (const s of DUET_SONGS) {
      const [, at, beats] = s.chords![s.chords!.length - 1];
      expect(at + beats, s.title).toBe(s.end);
      expect(partsFor(s, 'piano')).toEqual(['melody', 'chords', 'both']);
      for (const instrument of ['guitar', 'kalimba', 'flute'] as const) {
        expect(partsFor(s, instrument), s.title).toEqual(['melody', 'chords']);
        for (const part of ['melody', 'chords'] as const) {
          for (const n of arrange(s, instrument, part)!) {
            const midi = instrument === 'kalimba' ? TINES[n.lane!] : instrument === 'flute' ? FLUTE_NOTES[n.lane!] : STRINGS[5 - n.lane!].midi + Number(n.label);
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
    a.partner(1, b.progress);
    for (let i = 0; i < 100; i++) a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([0, 'me']);
    a.noteOn(67);
    a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([0, 'partner']);
    for (let i = 0; i < 100; i++) b.tick(100);
    for (const n of [48, 52, 55]) b.noteOn(n);
    a.partner(1, b.progress);
    for (let i = 0; i < 100; i++) a.tick(100);
    expect([a.state.playheadBeat, a.waiting]).toEqual([1.5, 'me']);
  });

  test('utwór czeka na najwolniejszą z trzech osób', () => {
    const a = together('melody', 'wait');
    a.partner(1, { next: 0, hits: 0 });
    a.partner(2, { next: null, hits: 5 });
    for (let i = 0; i < 100; i++) a.tick(100);
    a.noteOn(67);
    a.tick(100);
    expect([a.waiting, a.late]).toEqual(['partner', [1]]);
    a.partner(1, { next: null, hits: 1 });
    a.tick(100);
    expect([a.waiting, a.late]).toEqual([undefined, []]);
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

describe('ustalenia telefonów', () => {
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
    vi.advanceTimersByTime(17_000);
    expect(log.some((l) => l.startsWith('jan Połączenie'))).toBe(true);
    expect(host.setup!.members.map((m) => m.name)).toEqual(['Ania']);
  });

  /** Zapraszający i trzech gości; piąta osoba odchodzi z kwitkiem. */
  test('cztery osoby: wszystkie zgody, postęp trafia do pozostałych, odejście jednej nie rozłącza reszty', () => {
    const log: string[] = [], guests: Room[] = [];
    const events = (who: string) => ({
      onSetup() {}, onBeat() {}, onProgress: (_: unknown, from: number) => { log.push(`${who}<${from}`); },
      onStop: (name: string) => { log.push(`${who} stop ${name}`); }, onProblem: (t: string) => { log.push(`${who} ${t}`); }, onNotice: (t: string) => { log.push(`${who} ${t}`); },
    });
    const host: Room = new Room(true, { name: 'A', instrument: 'piano' }, silent, (text, peer) => {
      guests.forEach((g, i) => { if (peer === undefined || peer === i + 1) setTimeout(() => g.receive(text), 20); });
    }, events('A'));
    const join = (name: string, instrument: 'flute' | 'kalimba' | 'guitar'): Room => {
      const peer = guests.length + 1;
      const g = new Room(false, { name, instrument }, silent, (text) => { setTimeout(() => host.receive(text, peer), 20); }, events(name));
      guests.push(g);
      vi.advanceTimersByTime(100);
      return g;
    };
    const b = join('B', 'flute'), c = join('B', 'kalimba'), d = join('D', 'guitar');
    join('E', 'guitar');
    expect(log).toEqual(['E Komplet: grają już 4 osoby.']);
    expect(guests.slice(0, 3).map((g) => g.mine!.name)).toEqual(['B', 'B (2)', 'D']);
    guests.pop()!.close();
    for (const r of [host, b, c]) r.change({ ready: true });
    vi.advanceTimersByTime(50);
    expect(host.setup!.startAt).toBeUndefined();
    d.change({ ready: true });
    vi.advanceTimersByTime(50);
    expect([b, c, d].every((g) => g.setup!.startAt === host.setup!.startAt && g.setup!.startAt !== undefined)).toBe(true);
    log.length = 0;
    c.progress({ next: 3, hits: 1 });
    vi.advanceTimersByTime(50);
    expect(log.sort()).toEqual(['A<2', 'B<2', 'D<2']);
    log.length = 0;
    host.left(1);
    vi.advanceTimersByTime(50);
    expect(log.sort()).toEqual(['A B: rozłączono.', 'B stop B', 'B stop B', 'D stop B']);
    expect([host.setup!.startAt, c.me, d.me, d.mine!.name]).toEqual([undefined, 1, 2, 'D']);
    for (const r of [host, ...guests]) r.close();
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

test('flet słyszany przy innych instrumentach', () => {
  let seed = 11;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const RATE = 48000;
  type Event = [at: number, tone: Float32Array, volume: number];
  const flute = (at: number, midi: number, seconds = 0.4): Event => [at, fluteTone(midiToFreq(midi), RATE, seconds), 0.4];
  const string = (at: number, midi: number): Event => [at, pluckedString(midiToFreq(midi), RATE, 1.5), 0.4];
  const tine = (at: number, midi: number): Event => [at, kalimbaTone(midiToFreq(midi), RATE, 1.5), 0.4];
  const hear = (events: Event[], wanted: number): number[] => {
    const all = new Float32Array(WINDOW + RATE * 2);
    for (const [at, tone, volume] of events) for (let i = 0, from = WINDOW + Math.round(at * RATE); i < tone.length && from + i < all.length; i++) all[from + i] += tone[i] * volume;
    for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 0.002;
    const listener = new NoteListener(RATE, true), found: number[] = [];
    for (let end = WINDOW; end <= all.length; end += 1600) if (listener.process(all.subarray(end - WINDOW, end), (end / RATE) * 1000, wanted)) found.push((end - WINDOW) / RATE);
    return found;
  };
  for (const midi of FLUTE_NOTES) {
    const alone = hear([flute(1, midi)], midi);
    expect(alone, `${midi}`).toHaveLength(1);
    expect(alone[0]).toBeLessThan(1.3);
    expect(hear([string(0.5, 48), string(0.9, 55), flute(1, midi)], midi), `${midi} przy strunach`).toHaveLength(1);
    expect(hear([string(0.5, midi - 12)], midi), `${midi}: struna oktawę niżej to nie flet`).toEqual([]);
    expect(hear([flute(0.5, midi + 2), flute(1, midi - 1)], midi), `obok ${midi}`).toEqual([]);
  }
  expect(hear([flute(0.4, 79, 0.36), flute(0.8, 79, 0.36), flute(1.2, 79, 0.36)], 79)).toHaveLength(3);
  expect(hear([tine(0.5, 67), flute(1, 79)], 79)).toHaveLength(1);
});

test('długa wiadomość przez przeglądarkę wraca w całości, także z emoji na granicy', () => {
  for (const text of ['', 'krótka', 'żółć 🎸'.repeat(50), '🎸'.repeat(33)]) {
    const parts = pieces(text, 7);
    expect(parts.map((p) => p.slice(1)).join('')).toBe(text);
    expect(parts.map((p) => p[0]).join('')).toMatch(/^\+*\.$/);
    // Rozcięty znak przeglądarka zamieniłaby na „�”.
    for (const p of parts) expect(new TextDecoder().decode(new TextEncoder().encode(p))).toBe(p);
  }
});

test('zaproszenie ma wszystkie pola, bez których serwer kodów rozłącza', () => {
  const sdp = { type: 'offer', sdp: 'x' } as const;
  expect(Object.keys(signalPayload('OFFER', 'dc_1', { sdp })).sort()).toEqual(['browser', 'connectionId', 'label', 'reliable', 'sdp', 'serialization', 'type']);
  expect(signalPayload('ANSWER', 'dc_1', { sdp })).toEqual({ sdp, type: 'data', connectionId: 'dc_1' });
  expect(signalPayload('CANDIDATE', 'dc_1', { candidate: { candidate: 'y' } })).toEqual({ candidate: { candidate: 'y' }, type: 'data', connectionId: 'dc_1' });
});

test('gdy przytnie się własny telefon, nikt nie wypada; prawdziwa cisza nadal rozłącza', () => {
  vi.useFakeTimers();
  let t = 0;
  const notes: string[] = [], problems: string[] = [], quiet = { onSetup: () => {}, onProgress: () => {}, onBeat: () => {}, onStop: () => {} };
  const host = new Room(true, { name: 'Ania', instrument: 'piano' }, silent, () => {}, { ...quiet, onNotice: (x) => notes.push(x), onProblem: () => {} }, () => t);
  const guest = new Room(false, { name: 'Jan', instrument: 'piano' }, silent, () => {}, { ...quiet, onProblem: (x) => problems.push(x) }, () => t);
  host.receive(JSON.stringify({ t: 'hello', v: 3, name: 'Jan', instrument: 'piano' }), 1);
  const second = (talking: boolean): void => {
    t += 1000;
    vi.advanceTimersByTime(1000);
    if (talking) { host.receive('{"t":"ping","a":0}', 1); guest.receive('{"t":"ping","a":0}'); }
  };
  for (let i = 0; i < 5; i++) second(true);
  // Wczytywanie nut zatrzymuje oba telefony na 20 sekund; zegar budzi się, zanim dojdą zaległe wiadomości.
  t += 20_000;
  for (let i = 0; i < 5; i++) second(true);
  expect([notes, problems]).toEqual([[], []]);
  for (let i = 0; i < 17; i++) second(false);
  expect(notes).toEqual(['Jan: rozłączono.']);
  expect(problems.length).toBeGreaterThan(0);
  host.close(); guest.close();
  vi.useRealTimers();
});

test('serwer kodów, który nie odpowie za pierwszym razem, dostaje kolejne próby, ale nie bez końca', async () => {
  vi.useFakeTimers();
  let answers: boolean[] = [], dialed = 0;
  class Socket {
    static OPEN = 1;
    readyState = 0;
    onmessage?: (e: { data: string }) => void;
    onclose?: () => void;
    constructor() {
      dialed++;
      if (answers.shift()) setTimeout(() => { this.readyState = 1; this.onmessage?.({ data: '{"type":"OPEN"}' }); }, 50);
    }
    send(): void { /* bicie serca */ }
    close(): void { this.readyState = 3; this.onclose?.(); }
  }
  vi.stubGlobal('WebSocket', Socket);
  const events = { onOpen: () => {}, onText: () => {}, onClose: () => {}, onProblem: () => {} };

  answers = [false, true];
  const link = new RtcLink(events), code = link.host();
  await vi.advanceTimersByTimeAsync(12_000);
  expect(await code).toMatch(/^\d{6}$/);
  expect(dialed).toBe(2);
  link.close();

  dialed = 0;
  const lost = new RtcLink(events), problem = lost.host().catch((e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await problem).toContain('Nie udało się połączyć z serwerem kodów');
  expect(dialed).toBe(3);
  lost.close();

  // Wyjście z ekranu przerywa próby.
  dialed = 0;
  const left = new RtcLink(events), gone = left.host().catch(() => 'koniec');
  await vi.advanceTimersByTimeAsync(100);
  left.close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect([await gone, dialed]).toEqual(['koniec', 1]);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
