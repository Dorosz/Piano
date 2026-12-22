import { emulator } from '../emulator/emulator';
import type { Instrument } from '../settings';
import type { Task } from './cards';
import { button, el } from './dom';
import { screenFrame, type Screen } from './screen';

/** Jeden krok: dźwięki do zagrania naraz, opis i rysunek. */
export interface Step { midis: number[]; text: string; draw(): Element; /** Chwyt gitarowy, który uderza się w całości. */ chord?: number[] }
export interface Exercise {
  name: string;
  hint: string;
  steps: Step[];
  /** Napisy pod rysunkiem, np. cyfry melodii; bez nich jest sam pasek postępu. */
  line?: string[];
}
/** Połączenie z instrumentem: pianinem albo mikrofonem. */
export interface TrainerContext {
  /** Dźwięki, na które krok jeszcze czeka. */
  wanted(): number[];
  current(): Step | undefined;
  hit(midi: number): void;
  miss(text: string): void;
  /** Problem do pokazania zamiast polecenia, np. brak zgody na mikrofon. */
  problem(text?: string): void;
  setMic(on: boolean): void;
}
export interface TrainerOptions {
  instrument: Instrument;
  title: string;
  exercises: Exercise[];
  /** Najlepsze czasy tej osoby w sekundach. */
  times?: Record<string, number>;
  save?(times: Record<string, number>): void;
  /** Lekcje zamiast czasu mają gwiazdki: 1 za ukończenie, 2 za mało pomyłek, 3 za czystą i płynną grę. */
  stars?: Record<string, number>;
  saveStars?(stars: Record<string, number>): void;
  /** Uderza akord na gitarze z ekranu. */
  strum?(step: Step): void;
  input(ctx: TrainerContext): Task;
  /** Gra przykład; zwraca długość w ms. */
  example?(exercise: Exercise): void;
  exit(): void;
}

/** Tyle ms na krok to jeszcze płynna gra. */
const SMOOTH_MS = 2500;

/** Trening: ćwiczenia po kolei, każde czeka na właściwe dźwięki i mierzy czas. */
export function openTrainer(o: TrainerOptions): Screen {
  const { exercises, title } = o;
  const frame = screenFrame(title, o.exit, o.instrument);
  let index = 0, at = 0, began = 0, trouble = '';
  let left: number[] = [];
  let misses = 0;
  // W lekcjach zostają haczyki z poprzednich dni i zaczynamy od pierwszej nieukończonej.
  const done = new Set(exercises.flatMap((e, i) => o.stars?.[e.name] ? [i] : []));

  const drawing = el('div', 'drawing');
  const name = el('h2', 'card-title');
  const hint = el('p', 'muted hint-line');
  const command = el('p', 'command small');
  const bar = el('i');
  const count = el('p', 'muted cents');
  const line = el('div', 'melody');
  const again = button('Jeszcze raz', () => open(index));
  const example = button('Posłuchaj', () => { o.example!(exercises[index]); });
  const strum = button('Uderz akord', () => { const now = step(); if (now?.chord) o.strum?.(now); }, 'primary');
  const showStrum = (): void => { strum.hidden = !(emulator.on && step()?.chord); };
  const unsubscribe = emulator.subscribe(showStrum);
  const next = button('Następne →', () => { if (index + 1 < exercises.length) open(index + 1); else o.exit(); }, 'primary');
  const picks = el('div', 'picks-row');
  const label = (e: Exercise): string => o.stars?.[e.name] ? `${e.name} ${'★'.repeat(o.stars[e.name])}` : e.name;
  const buttons = exercises.map((e, i) => button(label(e), () => open(i)));
  picks.append(...buttons);

  const step = (): Step | undefined => exercises[index].steps[at];
  function show(): void {
    const { steps } = exercises[index], now = step();
    drawing.replaceChildren((now ?? steps[steps.length - 1]).draw());
    showStrum();
    bar.style.transform = `scaleX(${at / steps.length})`;
    if (now) {
      command.textContent = trouble || now.text;
      command.className = `command small ${trouble ? 'bad' : ''}`;
      count.textContent = `${at} z ${steps.length}`;
    }
    [...line.children].forEach((c, i) => { c.className = i < at ? 'hit' : i === at ? 'now' : ''; });
    line.children[at]?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function open(i: number): void {
    index = i;
    at = began = misses = 0;
    const { name: label, hint: text, steps, line: marks } = exercises[i];
    left = [...steps[0].midis];
    name.textContent = label;
    hint.textContent = text;
    line.replaceChildren(...(marks ?? []).map((m) => el('span', '', m)));
    line.hidden = !marks;
    again.classList.remove('primary');
    next.textContent = i + 1 < exercises.length ? 'Następne →' : 'Zakończ';
    buttons.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); b.classList.toggle('tuned', done.has(k)); });
    buttons[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
  }
  function finishLesson(): void {
    const lesson = exercises[index], { length } = lesson.steps, perStep = (performance.now() - began) / Math.max(1, length - 1);
    const stars = !misses && perStep < SMOOTH_MS ? 3 : misses <= Math.max(1, length * 0.15) ? 2 : 1;
    if (stars > (o.stars![lesson.name] ?? 0)) { o.stars = { ...o.stars, [lesson.name]: stars }; o.saveStars?.(o.stars); }
    buttons[index].textContent = label(lesson);
    count.textContent = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} ${stars === 3 ? 'Czysto i płynnie!' : stars === 2 ? 'Trzecia gwiazdka jest za grę bez pomyłek i przerw.' : 'Zagraj jeszcze raz, będzie więcej gwiazdek.'}`;
  }
  function finish(): void {
    const { name: label, steps } = exercises[index];
    // Czas liczymy od pierwszego dźwięku.
    const seconds = Math.round((performance.now() - began) / 100) / 10, key = `${title}|${label}`, best = o.times?.[key];
    const text = (s: number): string => `${s.toFixed(1).replace('.', ',')} s`;
    if (!o.stars && (best === undefined || seconds < best)) { o.times = { ...o.times, [key]: seconds }; o.save?.(o.times); }
    done.add(index);
    buttons[index].classList.add('tuned');
    command.textContent = done.size === exercises.length ? 'Brawo! To już wszystko.' : 'Brawo!';
    command.className = 'command small good';
    count.textContent = steps.length < 2 ? '' : `Czas: ${text(seconds)}. ${best === undefined ? 'Następnym razem spróbuj równo, niekoniecznie szybciej.' : seconds < best ? `Szybciej niż dotąd (${text(best)}).` : `Najlepszy: ${text(best)}.`}`;
    if (o.stars) finishLesson();
    frame.burst(command);
  }

  const task = o.input({
    wanted: () => step() ? left : [],
    current: step,
    hit(midi) {
      if (!step()) return;
      left = left.filter((m) => m !== midi);
      if (left.length) return;
      if (!at) began = performance.now();
      at++;
      left = [...(step()?.midis ?? [])];
      show();
      if (!step()) finish();
    },
    miss(text) {
      if (!step()) return;
      misses++;
      command.textContent = `${text} ${step()!.text}`;
      command.className = 'command small bad';
    },
    problem(text = '') { trouble = text; show(); },
    setMic: frame.setMic,
  });
  frame.body.append(picks, el('div', 'two', drawing, el('div', 'column steps', name, hint, command, line,
    el('div', 'level', bar), count, el('div', 'row', strum, ...(o.example ? [example] : []), again, next))));
  open(o.stars ? Math.max(0, exercises.findIndex((_, i) => !done.has(i))) : 0);
  return {
    root: frame.root,
    stop: () => { unsubscribe(); task.stop?.(); frame.stop(); },
    noteOn: (midi, velocity) => task.noteOn?.(midi, velocity),
    noteOff: (midi) => task.noteOff?.(midi),
    releaseAll: () => task.releaseAll?.(),
  };
}
