import { Microphone } from '../mic/Microphone';
import { centsFrom, midiName, midiToFreq } from '../mic/pitch';
import { kalimbaTone } from '../mic/synth';
import { openTuner } from '../mic/tuner';
import type { Screen } from '../ui/screen';
import { openTrainer, type Exercise, type TrainerContext } from '../ui/trainer';
import { kalimbaDrawing } from './drawings';
import { MELODIES } from './songs';
import { TineListener } from './TineListener';
import { digit, SCALE, side, tineName } from './tines';

export { openKalimbaCards } from './cards';

/** Mikrofon, który podaje szarpnięte języczki. */
export function tineMicrophone(onTines: (midis: number[]) => void, onState: (problem?: string) => void): Microphone {
  let listener: TineListener | undefined, last = 0;
  return new Microphone({
    onState,
    onSamples(samples, rate, now) {
      // Po przerwie, np. przykładzie z głośnika, stare porównanie nie ma sensu.
      if (!listener || now - last > 300) listener = new TineListener(rate);
      last = now;
      const found = listener.process(samples, now);
      if (found.length) onTines(found);
    },
  });
}

const step = (midis: number[], marks?: 'digits') => ({
  midis,
  text: `Zagraj ${midis.map((m) => `${tineName(m)} (${digit(m)})`).join(' i ')}, ${midis.length > 1 ? 'razem' : `kciuk ${side(midis[0]) === 'środkowy' ? 'dowolny, środek' : side(midis[0])}`}`,
  draw: () => kalimbaDrawing({ now: new Set(midis), marks }),
});
const single = (name: string, hint: string, midis: number[]): Exercise => ({ name, hint, steps: midis.map((m) => step([m])) });
const repeat = (list: number[], times: number): number[] => Array.from({ length: times }, () => list).flat();

const WARMUP: Exercise[] = [
  single('Lewy, prawy', 'Kciuki na zmianę, równo jak kroki. Szarpnij w dół i od razu puść.', [...repeat([62, 64], 4), ...repeat([65, 67], 4), ...repeat([69, 71], 4)]),
  single('Gama', 'Od środka na boki i z powrotem. Każdy następny dźwięk jest po drugiej stronie.', [...SCALE.slice(0, 8), ...SCALE.slice(0, 7).reverse()]),
  single('Trójki', 'Trzy sąsiednie języczki jednym kciukiem, po kolei.', [60, 64, 67, 64, 62, 65, 69, 65, 64, 67, 71, 67, 65, 69, 72, 69, 60]),
  single('Cała kalimba', 'Wszystkie 17 dźwięków. Najwyższe są krótkie: szarp je lekko, samym paznokciem.', SCALE),
  { name: 'Dwa kciuki naraz', hint: 'Oba dźwięki w tej samej chwili.', steps: [[60, 65], [62, 67], [65, 71], [60, 69], [62, 71], [60, 65]].map((m) => step(m)) },
];

const SONGS: Exercise[] = MELODIES.map(({ name, hint, notes }) => ({
  name, hint, steps: notes.map(([m]) => step([m], 'digits')), line: notes.map(([m]) => digit(m)),
}));

export function openKalimbaTraining(kind: 'warmup' | 'songs', times: Record<string, number>, save: (times: Record<string, number>) => void, exit: () => void): Screen {
  let mic: Microphone;
  return openTrainer({
    instrument: 'kalimba', title: kind === 'warmup' ? 'Rozgrzewka: kalimba' : 'Melodie na kalimbę', exercises: kind === 'warmup' ? WARMUP : SONGS, times, save, exit,
    input({ wanted, hit, miss, problem, setMic }: TrainerContext) {
      mic = tineMicrophone((midis) => {
        const now = wanted();
        const good = midis.filter((m) => now.includes(m));
        if (good.length) good.forEach(hit);
        else if (now.length) miss(`Słyszę ${midis.map(tineName).join(' i ')}.`);
      }, (text) => { setMic(!text); problem(text); });
      mic.start();
      return { stop: () => mic.stop() };
    },
    example: kind === 'songs' ? (exercise) => {
      const { notes, bpm } = MELODIES[SONGS.indexOf(exercise)];
      mic.play((rate) => melody(notes, bpm, rate));
    } : undefined,
  });
}

function melody(notes: [number, number][], bpm: number, rate: number): Float32Array<ArrayBuffer> {
  const beat = 60 / bpm, seconds = notes.reduce((s, [, b]) => s + b * beat, 0) + 1.2;
  const out = new Float32Array(Math.ceil(seconds * rate));
  let at = 0;
  for (const [midi, beats] of notes) {
    const tone = kalimbaTone(midiToFreq(midi), rate, 1.2), from = Math.round(at * rate);
    for (let i = 0; i < tone.length && from + i < out.length; i++) out[from + i] += tone[i] * 0.6;
    at += beats * beat;
  }
  return out;
}

const NOTES = SCALE.map((midi) => ({ midi, name: midiName(midi), label: digit(midi) }));

export const openKalimbaTuner = (exit: () => void): Screen => openTuner({
  title: 'Nastrój kalimbę', instrument: 'kalimba', notes: NOTES, good: 10, rounds: 1, maxFreq: 1500, autoLabel: 'Sam wykryj języczek',
  draw: (note, tuned) => kalimbaDrawing({ now: new Set([note.midi]), done: new Set([...tuned].map((n) => n.midi)) }),
  ask: (note) => note ? `Zagraj ${tineName(note.midi)} (${digit(note.midi)})` : 'Zagraj dowolny języczek',
  hint: () => 'Szarp jeden języczek i poczekaj, aż ucichnie. Młoteczek zwykle jest w zestawie.',
  cents: centsFrom,
  nearest: (freq) => NOTES.reduce((a, b) => Math.abs(centsFrom(freq, b.midi)) < Math.abs(centsFrom(freq, a.midi)) ? b : a),
  advise(cents, note) {
    if (Math.abs(cents) > 150) return { text: 'To inny języczek?', kind: 'bad', hint: `Szukamy ${tineName(note.midi)}, a słyszę dźwięk ${cents > 0 ? 'dużo wyższy' : 'dużo niższy'}. Zagraj zaznaczony języczek.` };
    // Wyższy dźwięk daje krótsza część drgająca, czyli ta między mostkiem a kciukiem.
    if (cents > 0) return { text: 'Za wysoko: wydłuż', kind: 'warn', hint: 'Stuknij lekko młoteczkiem w górny koniec języczka, w stronę do siebie.' };
    return { text: 'Za nisko: skróć', kind: 'warn', hint: 'Stuknij lekko młoteczkiem w dolny koniec języczka, w stronę od siebie.' };
  },
  finished: { text: 'Kalimba nastrojona!', hint: 'Języczki przesuwają się od grania. Sprawdź strój raz na kilka tygodni.' },
  play: (note) => (rate) => kalimbaTone(midiToFreq(note.midi), rate, 1.8),
}, exit);
