import { Microphone } from '../mic/Microphone';
import { centsFrom, midiName, midiToFreq } from '../mic/pitch';
import { fluteTone, renderMelody } from '../mic/synth';
import { openTuner } from '../mic/tuner';
import type { Screen } from '../ui/screen';
import { openTrainer, type Exercise } from '../ui/trainer';
import { fluteDrawing } from './drawings';
import { FluteListener } from './FluteListener';
import { fingerText, fluteName } from './fingering';
import { FLUTE_MELODIES } from './songs';

export { openFluteCards } from './cards';

/** Mikrofon, który podaje zadęte dźwięki; `onTone` dostaje też wysokość trwającego dźwięku. */
export function fluteMicrophone(onNote: (freq: number) => void, onState: (problem?: string) => void, onTone?: (freq: number | undefined, now: number) => void): Microphone {
  let listener: FluteListener | undefined, last = 0;
  return new Microphone({
    onState,
    onSamples(samples, rate, now) {
      // Po przerwie, np. przykładzie z głośnika, zaczynamy od nowa.
      if (!listener || now - last > 300) listener = new FluteListener(rate);
      last = now;
      const { tone, note } = listener.process(samples, now);
      onTone?.(tone, now);
      if (note) onNote(note);
    },
  });
}

/** Wysokość fletu zależy od siły dechu i temperatury, więc zapas jest większy niż przy strunach. */
const TOLERANCE = 60;
/** @returns undefined, gdy to ten dźwięk; inaczej podpowiedź */
export function fluteProblem(freq: number, wanted: number): string | undefined {
  const cents = centsFrom(freq, wanted);
  if (Math.abs(cents) <= TOLERANCE) return undefined;
  if (Math.abs(cents - 1200) <= 90) return 'Słychać oktawę wyżej: dmuchaj lżej i zakryj dokładnie otwory.';
  return `Słyszę ${midiName(Math.round(69 + 12 * Math.log2(freq / 440)))}.`;
}

const step = (midi: number) => ({ midis: [midi], text: `Zagraj ${fluteName(midi)}: ${fingerText(midi)}`, draw: () => fluteDrawing({ midi }) });
const single = (name: string, hint: string, midis: number[]): Exercise => ({ name, hint, steps: midis.map(step) });
const repeat = (midi: number, times: number): number[] => Array<number>(times).fill(midi);

// Opis kroku zależy od systemu fletu, więc ćwiczenia powstają przy otwarciu ekranu.
const warmup = (): Exercise[] => [
  single('Trzy dźwięki', 'Lewa ręka na górze. Dmuchaj lekko i równo, jak na zupę.', [83, 81, 79, 81, 83, 81, 79, 79, 81, 83, 83]),
  single('Język „tu”', 'Każdy dźwięk zacznij szeptem „tu”. Palce stoją, pracuje tylko język.', [...repeat(79, 6), ...repeat(81, 6), ...repeat(83, 6)]),
  single('Lewa ręka', 'Palce podnoś nisko, tuż nad otwory.', [79, 81, 83, 84, 86, 84, 83, 81, 79]),
  single('Prawa ręka', 'Im niżej, tym lżejszy dech. Otwory zakrywaj opuszkami, nie czubkami palców.', [79, 77, 76, 74, 72, 74, 76, 77, 79]),
  single('Gama C-dur', 'W górę i w dół. Przy wysokim C zostaje kciuk i palec 2.', [72, 74, 76, 77, 79, 81, 83, 84, 83, 81, 79, 77, 76, 74, 72]),
  single('Skoki', 'Wszystkie palce ruszają naraz.', [79, 74, 79, 72, 79, 84, 79, 86, 79]),
];
const songs = (): Exercise[] => FLUTE_MELODIES.map(({ name, hint, notes }) => ({
  name, hint, steps: notes.map(([m]) => step(m)), line: notes.map(([m]) => midiName(m) + (m >= 84 ? '˙' : '')),
}));

export function openFluteTraining(kind: 'warmup' | 'songs', times: Record<string, number>, save: (times: Record<string, number>) => void, exit: () => void): Screen {
  let mic: Microphone;
  const exercises = kind === 'warmup' ? warmup() : songs();
  return openTrainer({
    instrument: 'flute', title: kind === 'warmup' ? 'Rozgrzewka: flet' : 'Melodie na flet', exercises, times, save, exit,
    input({ wanted, hit, miss, problem, setMic }) {
      mic = fluteMicrophone((freq) => {
        const [midi] = wanted();
        if (midi === undefined) return;
        const wrong = fluteProblem(freq, midi);
        if (wrong) miss(wrong);
        else hit(midi);
      }, (text) => { setMic(!text); problem(text); });
      mic.start();
      return { stop: () => mic.stop() };
    },
    example: kind === 'songs' ? (exercise) => {
      const { notes, bpm } = FLUTE_MELODIES[exercises.indexOf(exercise)];
      mic.play((rate) => renderMelody(notes, bpm, rate, (midi, beats) => fluteTone(midiToFreq(midi), rate, beats * (60 / bpm) * 0.92)));
    } : undefined,
  });
}

const NOTES = [81, 83, 79].map((midi) => ({ midi, name: midiName(midi), label: midiName(midi) }));

/** Flet stroi się całym instrumentem: głowicą i dechem. */
export const openFluteTuner = (exit: () => void): Screen => openTuner({
  instrument: 'flute', title: 'Nastrój flet', notes: NOTES, good: 15, rounds: 1, maxFreq: 1500, autoLabel: 'Sam wykryj dźwięk',
  draw: (note) => fluteDrawing({ midi: note.midi }),
  ask: (note) => note ? `Zagraj długie ${note.name}` : 'Zagraj długie A, H lub G',
  hint: () => 'Najpierw ogrzej flet w dłoniach przez minutę. Dmuchaj równo i spokojnie.',
  cents: centsFrom,
  nearest: (freq) => NOTES.reduce((a, b) => Math.abs(centsFrom(freq, b.midi)) < Math.abs(centsFrom(freq, a.midi)) ? b : a),
  advise(cents, note) {
    if (Math.abs(cents) > 150) return { text: 'To inny dźwięk?', kind: 'bad', hint: `Szukamy ${note.name}: ${fingerText(note.midi)}.` };
    if (cents > 0) return { text: 'Za wysoko: dmuchaj lżej', kind: 'warn', hint: 'Nadal za wysoko? Wysuń głowicę o 1–2 milimetry, lekko nią kręcąc.' };
    return { text: 'Za nisko: dmuchaj śmielej', kind: 'warn', hint: 'Nadal za nisko? Wsuń głowicę do końca i ogrzej flet.' };
  },
  finished: { text: 'Flet nastrojony!', hint: 'Zimny flet brzmi niżej, więc przed graniem zawsze go ogrzej.' },
  play: (note) => (rate) => fluteTone(midiToFreq(note.midi), rate, 2),
}, exit);
