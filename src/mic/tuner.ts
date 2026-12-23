import type { Instrument } from '../settings';
import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { Microphone } from './Microphone';

export interface TunerNote { midi: number; name: string; label: string }
export interface Advice { text: string; kind: 'warn' | 'bad'; hint: string }
/** To, czym różnią się instrumenty: dźwięki, rysunek i rady. */
export interface TunerOptions {
  instrument: Instrument;
  title: string;
  notes: TunerNote[];
  /** Dokładność w centach, przy której dźwięk jest nastrojony. */
  good: number;
  /** Ile razy przejść wszystkie dźwięki. */
  rounds: 1 | 2;
  autoLabel: string;
  maxFreq?: number;
  draw(note: TunerNote, tuned: ReadonlySet<TunerNote>): Element;
  ask(note?: TunerNote): string;
  hint(note: TunerNote, round: number): string;
  cents(freq: number, midi: number): number;
  nearest(freq: number): TunerNote;
  /** Co zrobić, gdy dźwięk jest za wysoki (dodatnie) albo za niski. */
  advise(cents: number, note: TunerNote): Advice;
  secondRound?: string;
  finished: { text: string; hint: string };
  play(note: TunerNote): (sampleRate: number) => Float32Array<ArrayBuffer>;
}

const HOLD_MS = 1000;

export function openTuner(o: TunerOptions, exit: () => void): Screen {
  const { notes } = o;
  const frame = screenFrame(o.title, exit, o.instrument);
  let auto = false;
  let current = notes[0];
  let round = 1;
  const tuned = new Set<TunerNote>();
  let recent: number[] = [];
  let goodSince: number | undefined;
  let heardAt = 0;
  let pausedUntil = 0;

  const head = el('div', 'drawing');
  const name = el('p', 'big-note');
  const command = el('p', 'command', 'Włączam mikrofon…');
  const hint = el('p', 'muted');
  const needle = el('i');
  const gauge = el('div', 'gauge', el('b'), needle);
  const cents = el('p', 'muted cents');
  /** Rusza się od każdego dźwięku, także nierozpoznanego: widać, że mikrofon słyszy. */
  const loudness = el('i');
  const picks = el('div', 'segmented picks');
  const pickButtons = notes.map((s) => button(s.label, () => { auto = false; select(s); }));
  picks.append(...pickButtons);
  const mode = button(o.autoLabel, () => { auto = !auto; select(current); });

  function select(s: TunerNote): void {
    current = s;
    recent = [];
    goodSince = undefined;
    show();
    idle();
  }
  function show(): void {
    head.replaceChildren(o.draw(current, tuned));
    name.textContent = current.name;
    pickButtons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(notes[i] === current));
      b.classList.toggle('tuned', tuned.has(notes[i]));
    });
    mode.setAttribute('aria-pressed', String(auto));
  }
  function say(text: string, kind = ''): void {
    if (command.textContent !== text) command.textContent = text;
    command.className = `command ${kind}`;
  }
  function idle(): void {
    say(o.ask(auto ? undefined : current));
    hint.textContent = o.hint(current, round);
    cents.textContent = '';
    gauge.classList.remove('on', 'good');
  }

  function finished(): void {
    tuned.add(current);
    frame.burst(name);
    pausedUntil = performance.now() + 1200;
    say('Dobrze!', 'good');
    show();
    if (auto) return;
    setTimeout(() => {
      if (stopped || auto) return;
      const next = notes[notes.indexOf(current) + 1];
      if (next) { select(next); return; }
      if (round < o.rounds) {
        round = 2;
        tuned.clear();
        select(notes[0]);
        hint.textContent = o.secondRound ?? '';
      } else {
        say(o.finished.text, 'good');
        hint.textContent = o.finished.hint;
        pausedUntil = Infinity;
        round = 1;
      }
    }, 1200);
  }

  let stopped = false;
  const mic = new Microphone({
    onState: (problem) => {
      frame.setMic(!problem);
      if (!problem) { idle(); return; }
      // Pierwsze zdanie mówi, co się stało, a reszta, co zrobić.
      const end = problem.indexOf('. ') + 1 || problem.length;
      say(problem.slice(0, end), 'bad');
      hint.textContent = problem.slice(end).trim();
    },
    onReading: ({ freq, level }, now) => {
      loudness.style.transform = `scaleX(${Math.min(1, Math.sqrt(level) * 1.8)})`;
      if (now < pausedUntil) return;
      if (freq === undefined) {
        goodSince = undefined;
        // Ostatni wynik zostaje chwilę na ekranie, żeby zdążyć go odczytać.
        if (heardAt && now - heardAt > 3500) { heardAt = 0; recent = []; idle(); }
        return;
      }
      if (auto) {
        const near = o.nearest(freq);
        if (near !== current) { current = near; recent = []; goodSince = undefined; show(); }
      }
      if (heardAt && now - heardAt > 400) recent = [];
      heardAt = now;
      recent.push(o.cents(freq, current.midi));
      if (recent.length > 7) recent.shift();
      if (recent.length < 3) return;
      const value = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      judge(value, now);
    },
  }, o.maxFreq);

  function judge(value: number, now: number): void {
    gauge.classList.add('on');
    needle.style.transform = `translateX(${Math.max(-50, Math.min(50, value))}cqw)`;
    const rounded = Math.round(value);
    cents.textContent = `${rounded > 0 ? '+' : ''}${rounded} centów`;
    const good = Math.abs(value) <= o.good;
    gauge.classList.toggle('good', good);
    if (!good) goodSince = undefined;
    if (good) {
      goodSince ??= now;
      say('Dobrze, trzymaj…', 'good');
      if (now - goodSince >= HOLD_MS) finished();
    } else {
      const advice = o.advise(value, current);
      say(advice.text, advice.kind);
      hint.textContent = advice.hint;
    }
  }

  const listen = button('Posłuchaj dźwięku', () => {
    mic.play(o.play(current));
    recent = [];
  });
  frame.body.append(el('div', 'two',
    el('div', 'column', head, picks),
    el('div', 'column center', name, gauge, cents, command, hint, el('p', 'muted', 'Głośność'), el('div', 'level', loudness), el('div', 'row', listen, mode))));
  show();
  mic.start();
  return { root: frame.root, stop: () => { stopped = true; mic.stop(); frame.stop(); } };
}
