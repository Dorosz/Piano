import { midiName } from '../mic/pitch';
import type { Screen } from '../ui/screen';
import { openTrainer, type Exercise, type Step } from '../ui/trainer';
import { keysDrawing } from './drawings';

type Finger = 1 | 2 | 3 | 4 | 5;
interface Move { right?: [number, Finger][]; left?: [number, Finger][] }

/** Zakres klawiatury jest stały w całym ćwiczeniu, żeby rysunek nie skakał. */
function exercise(name: string, hint: string, moves: Move[]): Exercise {
  const all = moves.flatMap((m) => [...m.right ?? [], ...m.left ?? []].map(([midi]) => midi));
  const low = Math.floor(Math.min(...all) / 12) * 12, high = Math.max(low + 12, Math.ceil(Math.max(...all) / 12) * 12);
  const steps = moves.map(({ right = [], left = [] }): Step => {
    const say = (hand: string, keys: [number, Finger][]): string => keys.length ? `${hand}: ${keys.map(([m]) => midiName(m)).join(' ')} (${keys.map((k) => k[1]).join(' ')})` : '';
    return {
      midis: [...right, ...left].map(([m]) => m),
      text: [say('lewa', left), say('prawa', right)].filter(Boolean).join(', '),
      draw: () => keysDrawing(low, high, [
        ...right.map(([midi, f]) => ({ midi, label: String(f) })), ...left.map(([midi, f]) => ({ midi, label: String(f), color: 'warn' as const })),
      ]),
    };
  });
  return { name, hint, steps };
}

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** Biały klawisz o tyle stopni od C. */
const key = (from: number, degree: number): number => from + Math.floor(degree / 7) * 12 + WHITE[((degree % 7) + 7) % 7];
const there = (list: number[]): number[] => [...list, ...list.slice(0, -1).reverse()];
const FIVE = there([0, 1, 2, 3, 4]);
const right = (degree: number, finger: number): [number, Finger] => [key(60, degree), finger as Finger];
const left = (degree: number, finger: number): [number, Finger] => [key(48, degree), finger as Finger];
const UP = [1, 2, 3, 1, 2, 3, 4, 5], DOWN = [5, 4, 3, 2, 1, 3, 2, 1];
const ZIGZAG = [0, 2, 1, 3, 2, 4, 3, 1, 0];
const TRIADS: [number, number, number][] = [[0, 2, 4], [0, 3, 5], [-1, 1, 4], [0, 2, 4]];

const EXERCISES: Exercise[] = [
  exercise('Pięć palców, prawa', 'Powoli i równo. Każdy palec naciska sam, reszta leży luźno.', [...FIVE, ...FIVE.slice(1)].map((d) => ({ right: [right(d, d + 1)] }))),
  exercise('Pięć palców, lewa', 'Zaczyna mały palec na C, oktawę niżej.', [...FIVE, ...FIVE.slice(1)].map((d) => ({ left: [left(d, 5 - d)] }))),
  exercise('Obie ręce razem', 'Ten sam dźwięk w obu rękach, w tej samej chwili.', FIVE.map((d) => ({ right: [right(d, d + 1)], left: [left(d, 5 - d)] }))),
  exercise('Przeplatanka', 'Palce na zmianę: co drugi klawisz. Pilnuj równej siły czwartego i piątego palca.', [...ZIGZAG, ...ZIGZAG.slice(1)].map((d) => ({ right: [right(d, d + 1)] }))),
  exercise('Przeplatanka, lewa', 'To samo lewą ręką.', [...ZIGZAG, ...ZIGZAG.slice(1)].map((d) => ({ left: [left(d, 5 - d)] }))),
  exercise('Gama C-dur, prawa', 'W górę kciuk przechodzi pod dłonią na F. W dół trzeci palec przechodzi nad kciukiem na E.',
    [...UP.map((f, d) => ({ right: [right(d, f)] })), ...DOWN.map((f, i) => ({ right: [right(7 - i, f)] })).slice(1)]),
  exercise('Gama C-dur, lewa', 'W górę trzeci palec przechodzi nad kciukiem na A. W dół kciuk przechodzi pod dłonią na G.',
    [...DOWN.map((f, d) => ({ left: [left(d, f)] })), ...UP.map((f, i) => ({ left: [left(7 - i, f)] })).slice(1)]),
  exercise('Akordy rozłożone', 'C, F, G i znowu C. Dłoń od razu ustawia się na cały akord.',
    TRIADS.flatMap((t, i) => [0, 1, 2, 1].map((k) => ({ right: [right(t[k], (i === 2 ? [1, 2, 5] : [1, 3, 5])[k])] })))),
  exercise('Akordy razem', 'Lewa gra bas, prawa trzy dźwięki naraz. Wszystko równo w dół.',
    TRIADS.map((t, i) => ({ left: [left([0, 3, 4, 0][i], [5, 2, 1, 5][i])], right: t.map((d, k) => right(d, (i === 2 ? [1, 2, 5] : [1, 3, 5])[k])) }))),
];

export function openPianoWarmup(times: Record<string, number>, save: (times: Record<string, number>) => void, exit: () => void): Screen {
  return openTrainer({
    title: 'Rozgrzewka: pianino', instrument: 'piano', exercises: EXERCISES, times, save, exit,
    input: ({ wanted, hit, miss }) => ({
      noteOn(midi) {
        const now = wanted();
        if (!now.length) return;
        if (now.includes(midi)) { hit(midi); return; }
        const near = now.find((m) => m % 12 === midi % 12);
        miss(near === undefined ? `To ${midiName(midi)}.` : `Dobra nazwa, ale za ${midi < near ? 'nisko' : 'wysoko'}.`);
      },
    }),
  });
}
