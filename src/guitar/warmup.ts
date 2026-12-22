import { Microphone } from '../mic/Microphone';
import { matchNote, midiName } from '../mic/pitch';
import type { Screen } from '../ui/screen';
import { openTrainer, type Exercise } from '../ui/trainer';
import { fretboardDrawing, type Dot } from './drawings';
import { stringByNo } from './strings';

function exercise(name: string, hint: string, dots: Dot[], right?: string[]): Exercise {
  return {
    name, hint,
    steps: dots.map((dot, i) => ({
      midis: [stringByNo(dot.string).midi + dot.fret],
      text: `Struna ${dot.string}, ${dot.fret ? `próg ${dot.fret}, palec ${dot.finger}` : 'pusta'}${right ? `, prawa ręka: ${right[i % right.length]}` : ''}`,
      draw: () => fretboardDrawing({ dot, frets: 5 }),
    })),
  };
}
const open = (string: number): Dot => ({ string, fret: 0 });
const press = (string: number, fret: number): Dot => ({ string, fret, finger: fret });
const repeat = <T>(list: T[], times: number): T[] => Array.from({ length: times }, () => list).flat();

const EXERCISES: Exercise[] = [
  exercise('Puste struny', 'Najpierw strząśnij dłonie i rozluźnij ramiona. Kciukiem struny 6, 5, 4, potem i, m, a.',
    [6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6].map(open), ['p', 'p', 'p', 'i', 'm', 'a', 'm', 'i', 'p', 'p', 'p']),
  exercise('i–m na zmianę', 'Palec wskazujący i środkowy nigdy dwa razy z rzędu. Równo jak zegar.', [...repeat([open(1)], 8), ...repeat([open(2)], 8), ...repeat([open(3)], 4)], ['i', 'm']),
  exercise('Cztery palce', 'Każdy palec ma swój próg. Zostaw go na strunie, gdy dokładasz następny.', [1, 2, 3].flatMap((s) => [1, 2, 3, 4].map((f) => press(s, f))), ['i', 'm']),
  exercise('Pary palców', 'Najtrudniejsza para to 3 i 4. Boli? Zrób przerwę.', [[1, 2], [1, 3], [2, 4], [3, 4]].flatMap((pair) => repeat(pair.map((f) => press(1, f)), 2)), ['i', 'm']),
  exercise('Pajączek', 'W górę 1-2-3-4, na następnej strunie 4-3-2-1.', [1, 2, 3, 4].flatMap((s) => (s % 2 ? [1, 2, 3, 4] : [4, 3, 2, 1]).map((f) => press(s, f))), ['i', 'm']),
];

export function openGuitarWarmup(times: Record<string, number>, save: (times: Record<string, number>) => void, exit: () => void): Screen {
  return openTrainer({
    title: 'Rozgrzewka: gitara', instrument: 'guitar', exercises: EXERCISES, times, save, exit,
    input: ({ wanted, hit, miss, problem, setMic }) => {
      const mic = new Microphone({
        onState: (text) => { setMic(!text); problem(text); },
        onPluck: ({ freq }) => {
          const [midi] = wanted();
          if (midi === undefined) return;
          const match = matchNote(freq, midi);
          if (match === 'hit') hit(midi);
          else if (match === 'miss') miss(`Słyszę ${midiName(Math.round(69 + 12 * Math.log2(freq / 440)))}.`);
        },
      });
      mic.start();
      return { stop: () => mic.stop() };
    },
  });
}
