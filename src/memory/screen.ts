import { emulator } from '../emulator/emulator';
import { fluteMicrophone, fluteProblem } from '../flute';
import { fluteDrawing } from '../flute/drawings';
import { fretboardDrawing } from '../guitar/drawings';
import { STRINGS } from '../guitar/strings';
import { tineMicrophone } from '../kalimba';
import { kalimbaDrawing } from '../kalimba/drawings';
import { Microphone } from '../mic/Microphone';
import { matchNote, midiName, midiToFreq } from '../mic/pitch';
import { fluteTone, kalimbaTone, pluckedString, renderMelody } from '../mic/synth';
import { keysDrawing } from '../piano/drawings';
import { phoneOutput, pianoOutput } from '../recorder/playback';
import type { Instrument } from '../settings';
import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { LEAPS, LEVELS, Memory, POOLS, type Level } from './game';

const BPM = 80, NOTE_MS = 60000 / BPM;

export interface MemoryOptions {
  instrument: Instrument;
  /** Najdłuższe melodie tej osoby. */
  best: Record<string, number>;
  save(best: Record<string, number>): void;
  hasPiano(): boolean;
  send(bytes: number[]): Promise<void>;
  exit(): void;
}

const drawNote = (instrument: Instrument, midi?: number): Element => {
  if (instrument === 'piano') return keysDrawing(60, 72, midi === undefined ? [] : [{ midi }], true);
  if (instrument === 'kalimba') return kalimbaDrawing({ now: new Set(midi === undefined ? [] : [midi]) });
  if (instrument === 'flute') return fluteDrawing({ midi });
  const string = midi === undefined ? undefined : [...STRINGS].reverse().find((s) => s.midi <= midi);
  return fretboardDrawing(string ? { dot: { string: string.no, fret: midi! - string.midi } } : {});
};

/** Aplikacja gra melodię, a grający ją powtarza. Każda udana runda dodaje jeden dźwięk. */
export function openMemory(o: MemoryOptions): Screen {
  const { instrument } = o;
  const frame = screenFrame('Dźwiękowe memory', o.exit, instrument);
  let level: Level = 'easy', hints = true, trouble = '';
  let game: Memory | undefined;
  /** Teraz gra telefon, więc grającego jeszcze nie słuchamy. */
  let showing = false;
  let timers: number[] = [];
  let quiet = (): void => {};

  const drawing = el('div', 'drawing'), command = el('p', 'command small'), info = el('p', 'muted'), line = el('div', 'melody dots-line');
  const draw = (midi?: number): void => drawing.replaceChildren(drawNote(instrument, midi));
  const say = (text: string, kind = ''): void => { command.textContent = trouble || text; command.className = `command small ${trouble ? 'bad' : kind}`; };
  const later = (ms: number, run: () => void): void => { timers.push(window.setTimeout(run, ms)); };
  const hush = (): void => { timers.forEach(clearTimeout); timers = []; quiet(); quiet = () => {}; showing = false; };
  const key = (): string => `${instrument}|${level}`;

  // --- Kto gra przykład i kto słucha ---

  const heard = (midi: number, tip = ''): void => {
    if (!game || showing) return;
    const wanted = game.wanted, answer = game.play(midi);
    status();
    if (answer === 'good') { say('Dobrze, dalej…', 'good'); if (hints) draw(midi); return; }
    draw(answer === 'round' ? undefined : hints || answer === 'over' ? wanted : undefined);
    if (answer === 'round') {
      record();
      status();
      say(`Brawo! ${game.best} ${game.best < 5 ? 'dźwięki' : 'dźwięków'}. Teraz o jeden więcej.`, 'good');
      frame.burst(command);
      next(1500);
    } else if (answer === 'wrong') {
      say(`${tip || `To był dźwięk ${midiName(midi)}.`} Posłuchaj jeszcze raz.`, 'bad');
      next(1700);
    } else over();
  };
  /** Dobra nazwa w innej oktawie nie zabiera życia. */
  const octave = (): void => { if (game && !showing) say('Dobra nazwa, ale inna wysokość. Spróbuj jeszcze raz.', 'warn'); };

  const onState = (problem?: string): void => { frame.setMic(!problem); trouble = problem ?? ''; if (problem) say(problem); };
  const wanted = (): number | undefined => game && !showing ? game.wanted : undefined;
  const mic = instrument === 'piano' ? undefined
    : instrument === 'kalimba' ? tineMicrophone((midis) => {
      const want = wanted();
      if (want !== undefined) heard(midis.includes(want) ? want : midis[0]);
    }, onState)
      : instrument === 'flute' ? fluteMicrophone((freq) => {
        const want = wanted();
        if (want === undefined) return;
        const problem = fluteProblem(freq, want);
        if (!problem) heard(want);
        else if (problem.startsWith('Słychać oktawę')) say(problem, 'warn');
        else heard(Math.round(69 + 12 * Math.log2(freq / 440)));
      }, onState)
        : new Microphone({
          onState,
          onPluck: ({ freq }) => {
            const want = wanted();
            if (want === undefined) return;
            const match = matchNote(freq, want);
            if (match === 'octave') octave();
            else heard(match === 'hit' ? want : Math.round(69 + 12 * Math.log2(freq / 440)));
          },
        });
  mic?.start();

  function listen(notes: number[]): void {
    if (mic) {
      const tone = (midi: number, rate: number): Float32Array => instrument === 'guitar' ? pluckedString(midiToFreq(midi), rate, 1.4)
        : instrument === 'kalimba' ? kalimbaTone(midiToFreq(midi), rate, 1.2) : fluteTone(midiToFreq(midi), rate, (NOTE_MS / 1000) * 0.85);
      mic.play((rate) => renderMelody(notes.map((m) => [m, 1]), BPM, rate, (m) => tone(m, rate)));
      quiet = () => mic.silence();
      return;
    }
    const output = o.hasPiano() && !emulator.on ? pianoOutput(o.send, (e) => console.error(e)) : phoneOutput();
    let sounding: number | undefined;
    const off = (): void => { if (sounding !== undefined) output.noteOff(sounding); sounding = undefined; };
    notes.forEach((m, i) => {
      later(i * NOTE_MS, () => { off(); sounding = m; output.noteOn(m, 75); });
    });
    later(notes.length * NOTE_MS, off);
    quiet = () => { off(); setTimeout(() => output.close(), 700); };
  }

  // --- Przebieg gry ---

  function status(): void {
    if (!game) return;
    line.replaceChildren(...game.melody.map((_, i) => el('span', i < game!.at ? 'hit' : i === game!.at && !showing ? 'now' : '', '●')));
    line.lastElementChild?.parentElement?.children[game.at]?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const best = o.best[key()];
    info.textContent = `${'♥'.repeat(game.lives)}${'♡'.repeat(3 - game.lives)}${best ? `   Twój rekord: ${best}` : ''}`;
  }
  function next(wait: number): void {
    showing = true;
    later(wait, () => {
      if (!game) return;
      const { melody } = game;
      say('Słuchaj…');
      status();
      draw();
      later(350, () => {
        listen(melody);
        if (hints) melody.forEach((m, i) => {
          later(i * NOTE_MS, () => draw(m));
          later((i + 0.8) * NOTE_MS, () => draw());
        });
      });
      // Mikrofon słucha znowu dopiero, gdy głośnik ucichnie.
      later(350 + melody.length * NOTE_MS + (mic ? 1500 : 150), () => {
        showing = false;
        say(`Teraz Ty! Pierwszy dźwięk: ${midiName(melody[0])}.`);
        status();
      });
    });
  }
  function record(): void {
    if (game && game.best > (o.best[key()] ?? 0)) { o.best = { ...o.best, [key()]: game.best }; o.save(o.best); }
  }
  function start(): void {
    hush();
    game = new Memory(POOLS[instrument][level], LEAPS[level]);
    frame.play(true);
    frame.body.replaceChildren(el('div', 'two', drawing, el('div', 'column', command, line, info,
      el('div', 'row', button('Posłuchaj', () => { if (!game || showing) return; hush(); game.at = 0; next(0); }), button('Od nowa', menu)))));
    draw();
    say('Słuchaj…');
    next(300);
  }
  function over(): void {
    const { best } = game!;
    game = undefined;
    showing = false;
    say(best ? `Koniec gry. Najdłuższa melodia: ${best}.` : 'Koniec gry. Spróbuj jeszcze raz!');
    info.textContent = best && best === o.best[key()] ? 'To Twój rekord na tym poziomie.' : o.best[key()] ? `Twój rekord: ${o.best[key()]}` : '';
    line.replaceChildren();
    command.after(button('Jeszcze raz', start, 'primary'));
  }
  function menu(): void {
    hush();
    game = undefined;
    frame.play(false);
    const row = (options: [string, string][], value: string, set: (v: string) => void): HTMLElement => el('div', 'segmented', ...options.map(([v, text]) => {
      const b = button(text, () => { set(v); menu(); });
      b.setAttribute('aria-pressed', String(v === value));
      return b;
    }));
    const names = POOLS[instrument][level].map(midiName).join(' ');
    frame.body.replaceChildren(el('div', 'column memory-menu',
      el('p', '', 'Posłuchaj krótkiej melodii i zagraj ją z pamięci. Po każdej udanej próbie dojdzie jeden dźwięk. Masz trzy życia.'),
      row(LEVELS, level, (v) => { level = v as Level; }),
      el('p', 'muted', `Dźwięki: ${names}.${o.best[key()] ? ` Twój rekord: ${o.best[key()]}.` : ''}`),
      row([['yes', 'Z podpowiedzią'], ['no', 'Tylko ze słuchu']], hints ? 'yes' : 'no', (v) => { hints = v === 'yes'; }),
      el('p', 'hint', trouble),
      el('div', 'row', button('Zagraj', start, 'primary'))));
  }
  menu();

  return {
    root: frame.root,
    stop: () => { hush(); mic?.stop(); frame.stop(); },
    noteOn: (midi) => {
      const want = wanted();
      if (want === undefined) return;
      if (midi !== want && midi % 12 === want % 12) octave();
      else heard(midi);
    },
  };
}
