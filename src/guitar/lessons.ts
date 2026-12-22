import { chordShape } from '../duet/parts';
import { emulator } from '../emulator/emulator';
import { ChordListener } from '../mic/ChordListener';
import { Microphone } from '../mic/Microphone';
import { matchNote, midiName, midiToFreq } from '../mic/pitch';
import { pluckedString, renderMelody } from '../mic/synth';
import type { Screen } from '../ui/screen';
import { openTrainer, type Exercise, type Step } from '../ui/trainer';
import { chordMidis } from './chords';
import { fretboardDrawing, type Dot } from './drawings';
import { stringByNo } from './strings';

const midiOf = (d: Dot): number => stringByNo(d.string).midi + d.fret;
/** Każdy próg ma swój palec: pierwszy próg to pierwszy palec. */
const dot = (string: number, fret: number): Dot => ({ string, fret, finger: fret || undefined });

function play(d: Dot, more = ''): Step {
  return {
    midis: [midiOf(d)], draw: () => fretboardDrawing({ dot: d, frets: 4 }),
    text: `Struna ${d.string}, ${d.fret ? `próg ${d.fret}, palec ${d.finger}` : 'pusta'}: ${midiName(midiOf(d))}${more}`,
  };
}
/** @param line kolejne nuty jako „struna+próg”, np. „10 21” */
const melody = (name: string, hint: string, line: string, fingers?: string[]): Exercise => {
  const dots = line.trim().split(/\s+/).map((n) => dot(Number(n[0]), Number(n[1])));
  return {
    name, hint, steps: dots.map((d, i) => play(d, fingers ? `, prawa ręka: ${fingers[i % fingers.length]}` : '')),
    line: dots.map((d) => midiName(midiOf(d))),
  };
};

interface Chord { name: string; shape: number[]; fingers: (number | undefined)[] }
const chord = (name: string, root: number, minor: boolean, fingers: string): Chord =>
  ({ name, shape: chordShape(root, minor), fingers: [...fingers].map((f) => Number(f) || undefined) });
/** Palce od struny 6 do 1; 0 to struna pusta albo pominięta. */
const EM = chord('Em', 4, true, '023000'), AM = chord('Am', 9, true, '002310'), E = chord('E', 4, false, '023100');
const C = chord('C', 0, false, '032010'), D = chord('D', 2, false, '000132'), G = chord('G', 7, false, '210003');
const SPOKEN: Record<string, string> = { Em: 'e-moll', Am: 'a-moll', E: 'E-dur', C: 'C-dur', D: 'D-dur', G: 'G-dur' };

const dotsOf = (c: Chord): Dot[] => c.shape.flatMap((fret, i) => fret < 0 ? [] : [{ string: 6 - i, fret, finger: c.fingers[i] }]);
const mutedOf = (c: Chord): number[] => c.shape.flatMap((fret, i) => fret < 0 ? [6 - i] : []);

const strum = (c: Chord): Step => ({
  midis: chordMidis(c.shape), chord: c.shape, text: `${c.name}: uderz wszystkie struny naraz${mutedOf(c).length ? `, bez ${mutedOf(c).join(' i ')}` : ''}`,
  draw: () => fretboardDrawing({ dots: dotsOf(c), muted: mutedOf(c) }),
});
/** Najpierw struna po strunie, żeby usłyszeć, która jest stłumiona, a potem całe uderzenia. */
const learn = (c: Chord, hint: string): Exercise => {
  const dots = dotsOf(c);
  return {
    name: c.name, hint: `${SPOKEN[c.name]}. ${hint}`,
    steps: [
      ...dots.map((d): Step => ({
        midis: [midiOf(d)], text: `Trzymaj chwyt i zagraj samą strunę ${d.string}`,
        draw: () => fretboardDrawing({ dots, muted: mutedOf(c), now: d.string }),
      })), strum(c), strum(c), strum(c),
    ],
  };
};
const changes = (name: string, hint: string, chords: Chord[]): Exercise => ({ name, hint, steps: chords.map(strum), line: chords.map((c) => c.name) });
const times = <T>(n: number, ...list: T[]): T[] => list.flatMap((x) => Array.from({ length: n }, () => x));

/** Rozłożony akord: bas kciukiem, potem struny 3, 2, 1, 2, 3. */
const broken = (c: Chord, bass: number): Step[] => [bass, 3, 2, 1, 2, 3].map((s, i) => {
  const d = dotsOf(c).find((x) => x.string === s)!;
  return { midis: [midiOf(d)], text: `${c.name}, struna ${s}, palec ${'pimami'[i]}`, draw: () => fretboardDrawing({ dots: dotsOf(c), muted: mutedOf(c), now: s }) };
});

const ODE = '10 10 11 13 13 11 10 23 21 21 23 10 10 23 23 10 10 11 13 13 11 10 23 21 21 23 10 23 21 21';
const LESSONS: Exercise[] = [
  melody('1. Puste struny', 'Nazwy strun od najgrubszej: E A D G H e. Kciuk gra grube, palce i oraz m cienkie.', '60 50 40 30 20 10 10 20 30 40 50 60'),
  melody('Wzór na trzy struny', 'Palce i oraz m na zmianę, nigdy dwa razy ten sam.', '30 20 10 20 30 20 10 20 30 30 20 20 10 10 30', ['i', 'm']),
  melody('2. Struna 1', 'Trzy dźwięki: E, F i G. Próg 1 to palec 1, próg 3 to palec 3.', '10 11 13 11 10 10 11 11 13 13 11 10'),
  melody('3. Struna 2', 'Trzy dźwięki: H, C i D.', '20 21 23 21 20 21 23 10 23 21 20 21'),
  melody('Oda do radości', 'Znasz już wszystkie dźwięki tej melodii.', ODE),
  melody('4. Struna 3', 'Dwa dźwięki: G i A. Na progu 2 jest palec 2.', '30 32 30 32 20 21 20 32 30 32 30'),
  melody('Panie Janie', 'Struny 3, 2 i 1 razem. Powoli, w równym tempie.', '30 32 20 30 30 32 20 30 20 21 23 20 21 23 23 10 23 21 20 30 23 10 23 21 20 30'),
  { name: '5. Kciuk', hint: 'Kciuk p gra bas, palce i, m, a struny 3, 2, 1. Dłoń stoi spokojnie.', steps: times(2, ...[6, 5, 4].map((b) => [b, 3, 2, 1])).flatMap((four) => four.map((s, i) => play(dot(s, 0), `, palec ${'pima'[i]}`))) },
  { name: 'Rozłożony Em', hint: 'Palce 2 i 3 na progu 2 zostają na miejscu przez całe ćwiczenie.', steps: times(3, broken(EM, 6)).flat() },
  learn(EM, 'Najłatwiejszy akord: dwa palce na progu 2.'),
  learn(AM, 'Palce 2 i 3 na progu 2, palec 1 na progu 1.'),
  learn(E, 'Ten sam kształt co Am, o jedną strunę wyżej.'),
  changes('6. Em i Am na zmianę', 'Przenoś palce 2 i 3 razem, tuż nad strunami.', times(4, EM, AM).concat(times(2, EM, AM, EM))),
  learn(C, 'Trzy palce na trzech progach. Uważaj, żeby palec 1 nie dotykał struny 1.'),
  learn(D, 'Grasz tylko cztery cienkie struny.'),
  learn(G, 'Rozciągnij dłoń: palce 2 i 1 na grubych strunach, palec 3 na najcieńszej.'),
  changes('7. Piosenka: G, D, Em, C', 'Po dwa uderzenia na akord. Tak brzmi akompaniament wielu piosenek.', times(2, G, D, EM, C, G, D, G)),
  changes('7. Piosenka: Am, C, G, Em', 'Zmieniaj akord bez pośpiechu. Równo jest ważniejsze niż szybko.', times(2, AM, C, G, EM, AM, C, G, AM)),
];

export function openGuitarLessons(stars: Record<string, number>, save: (stars: Record<string, number>) => void, exit: () => void): Screen {
  let mic: Microphone | undefined;
  return openTrainer({
    title: 'Lekcje gitary', instrument: 'guitar', exercises: LESSONS, exit, stars, saveStars: save,
    input: ({ current, wanted, hit, miss, problem, setMic }) => {
      let chords: ChordListener | undefined;
      mic = new Microphone({
        onState: (text) => { setMic(!text); problem(text); },
        onPluck: ({ freq }) => {
          const [midi] = wanted();
          if (midi === undefined || current()?.chord) return;
          const match = matchNote(freq, midi);
          if (match === 'hit') hit(midi);
          else if (match === 'miss') miss(`Słyszę ${midiName(Math.round(69 + 12 * Math.log2(freq / 440)))}.`);
        },
        onSamples: (samples, rate, now) => {
          const step = current();
          const strummed = (chords ??= new ChordListener(rate)).process(samples, now, step?.chord && step.midis);
          if (!strummed || !step?.chord) return;
          if (strummed.ok) { step.midis.forEach(hit); return; }
          const faults = [...strummed.wrong, ...strummed.weak].map((m) => 6 - step.chord!.findIndex((f, i) => f >= 0 && stringByNo(6 - i).midi + f === m));
          miss(faults.length ? `Sprawdź strunę ${[...new Set(faults)].join(' i ')}.` : 'Uderz trochę mocniej.');
        },
      });
      mic.start();
      return { stop: () => mic?.stop() };
    },
    // Na ekranie nie da się trzymać chwytu i uderzać, więc robi to przycisk.
    strum: (step) => emulator.strum(step.chord!),
    example: ({ steps }) => mic?.play((rate) => {
      const chordAt = steps.findIndex((s) => s.chord);
      const list = chordAt < 0 ? steps.slice(0, 16) : steps.slice(chordAt, chordAt + 8);
      return renderMelody(list.map((_, i) => [i, 1]), chordAt < 0 ? 100 : 60, rate, (i) => {
        const tones = list[i].midis.map((m) => pluckedString(midiToFreq(m), rate, 1.4));
        const out = new Float32Array(tones[0].length + Math.round(rate * 0.1));
        tones.forEach((t, k) => t.forEach((v, n) => { out[n + Math.round(k * rate * 0.015)] += v * (tones.length > 1 ? 0.35 : 1); }));
        return out;
      });
    }),
  });
}
