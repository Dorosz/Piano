import { checkTask, findTask, openDeck, type Card } from '../ui/cards';
import { el } from '../ui/dom';
import { handDrawing } from '../ui/drawing';
import type { Screen } from '../ui/screen';
import { fretboardDrawing, guitarDrawing, headDrawing, postureDrawing, tabDrawing, type Dot, type Part } from './drawings';
import { Microphone } from '../mic/Microphone';
import { matchNote, midiName } from '../mic/pitch';
import { stringByNo, STRINGS } from './strings';

/** Zadanie do zagrania: kolejne dźwięki i rysunek, który się przy nich zmienia. */
interface PlayTask { notes: Dot[]; labels: string[]; draw(done: number): Element; tip?: string }

const TAB: Dot[] = [{ string: 3, fret: 0 }, { string: 2, fret: 1 }, { string: 1, fret: 0 }];
const openStrings: Dot[] = STRINGS.map((s) => ({ string: s.no, fret: 0 }));

const leftHand = (): Element => handDrawing(true, ['', '1', '2', '3', '4']);
const rightHand = (): Element => handDrawing(false, ['p', 'i', 'm', 'a', '']);

const CARDS: Card[] = [
  {
    title: 'Z czego składa się gitara',
    text: 'Struny biegną od główki do mostka. Naciskasz je na gryfie, a szarpiesz nad pudłem.',
    draw: () => guitarDrawing(true), task: findTask<Part>({
      names: { główka: 'główka', klucze: 'klucz', siodełko: 'siodełko', gryf: 'gryf', progi: 'próg', pudło: 'pudło', otwór: 'otwór', mostek: 'mostek' },
      ask: ['mostek', 'główka', 'progi', 'otwór'], done: 'Świetnie, znasz gitarę!',
      draw: (onPick) => guitarDrawing(false, onPick),
      // Progi leżą na gryfie, więc dotknięcie gryfu też jest dobre.
      accept: (picked, wanted) => picked === 'gryf' && wanted === 'progi',
    }),
  },
  {
    title: 'Sześć strun',
    text: 'Struna 6 jest najgrubsza i leży najwyżej, struna 1 jest najcieńsza i leży najniżej. Od najgrubszej: E A D G H e.',
    draw: () => fretboardDrawing(),
    task: listenFor({
      notes: openStrings, labels: STRINGS.map((s) => `${s.no} ${s.name}`),
      draw: (done) => fretboardDrawing({ dot: openStrings[done], lit: new Set(STRINGS.slice(0, done).map((s) => s.no)) }),
    }),
    extra: 'Na rysunkach najcieńsza struna jest u góry, tak jak ją widzisz, gdy pochylisz się nad gitarą.',
  },
  {
    title: 'Progi',
    text: 'Każdy próg w stronę pudła podnosi dźwięk o pół tonu. 0 oznacza strunę pustą, bez naciskania.',
    draw: () => fretboardDrawing({ dot: { string: 1, fret: 0 } }),
    task: frets([{ string: 1, fret: 0 }, { string: 1, fret: 1, finger: 1 }, { string: 1, fret: 3, finger: 3 }]),
  },
  {
    title: 'Jak siedzieć',
    text: 'Oprzyj wcięcie gitary na lewym udzie, a lewą stopę na podnóżku. Główka jest mniej więcej na wysokości oczu.',
    draw: postureDrawing, task: checkTask(['Plecy proste', 'Ramiona luźno', 'Główka na wysokości oczu']),
    extra: 'Dziecko potrzebuje mniejszej gitary: 1/4, 1/2 albo 3/4.',
  },
  {
    title: 'Lewa ręka',
    text: 'Kciuk jest z tyłu gryfu. Naciskaj opuszką tuż przy progu, ale nie na nim.',
    draw: () => leftHand(),
    task: listenFor({
      notes: [{ string: 2, fret: 1 }], labels: ['próg 1'],
      draw: () => el('div', 'pair', leftHand(), fretboardDrawing({ dot: { string: 2, fret: 1, finger: 1 }, frets: 3 })),
      tip: 'Brzęczy albo głucho stuka? Przesuń palec bliżej progu i dociśnij mocniej.',
    }),
    extra: 'Palce: 1 wskazujący, 2 środkowy, 3 serdeczny, 4 mały.',
  },
  {
    title: 'Prawa ręka',
    text: 'p to kciuk, i wskazujący, m środkowy, a serdeczny. Graj nad otworem albo tuż za nim.',
    draw: () => rightHand(),
    task: listenFor({
      notes: Array.from({ length: 8 }, () => ({ string: 1, fret: 0 })), labels: ['i', 'm', 'i', 'm', 'i', 'm', 'i', 'm'],
      draw: () => rightHand(), tip: 'Struna 1, bez naciskania. Palec wskazujący i środkowy na zmianę.',
    }),
  },
  {
    title: 'Tabulatura',
    text: 'Sześć linii to sześć strun, najcieńsza u góry. Cyfra mówi, który próg nacisnąć.',
    draw: () => tabDrawing(TAB, 0),
    task: listenFor({ notes: TAB, labels: ['0', '1', '0'], draw: (done) => tabDrawing(TAB, done) }),
  },
  {
    title: 'Dbaj o gitarę',
    text: 'Zakładaj tylko struny nylonowe. Metalowe mogą uszkodzić gitarę klasyczną.',
    draw: () => headDrawing(),
    extra: 'Nowe struny rozstrajają się przez kilka dni. Trzymaj gitarę z dala od kaloryfera i słońca.',
  },
];

function frets(notes: Dot[]): Card['task'] {
  return listenFor({ notes, labels: notes.map((n) => `próg ${n.fret}`), draw: (done) => fretboardDrawing({ dot: notes[Math.min(done, notes.length - 1)] }) });
}

/** Zadanie do zagrania na gitarze: słucha mikrofonu i czeka na kolejne dźwięki. */
function listenFor(play: PlayTask): Card['task'] {
  return ({ drawing, box, frame, complete }) => {
    const chips = play.labels.map((l) => el('span', 'chip', l));
    const message = el('p', 'command small', 'Włączam mikrofon…');
    const tip = el('p', 'muted', play.tip ?? '');
    box.append(el('div', 'row', ...chips), message, tip);
    let at = 0, misses = 0;
    const ask = (): void => {
      const { string, fret } = play.notes[at];
      const s = stringByNo(string);
      message.textContent = `Zagraj strunę ${string} (${s.name})${fret ? `, próg ${fret}` : ', pustą'}`;
      message.classList.remove('bad');
      chips.forEach((c, i) => { c.classList.toggle('hit', i < at); c.classList.toggle('now', i === at); });
    };
    const mine = new Microphone({
      onState: (problem) => {
        frame.setMic(!problem);
        if (problem) { message.textContent = problem; message.classList.add('bad'); } else if (at < play.notes.length) ask();
      },
      onPluck: ({ freq }) => {
        if (at >= play.notes.length) return;
        const { string, fret } = play.notes[at];
        const midi = stringByNo(string).midi + fret;
        const match = matchNote(freq, midi);
        if (match === 'octave') return;
        if (match === 'miss') {
          const heard = Math.round(69 + 12 * Math.log2(freq / 440));
          message.textContent = heard === midi ? 'Prawie! Ten dźwięk jest trochę rozstrojony.' : `Słyszę ${midiName(heard)}, szukamy ${midiName(midi)}.`;
          message.classList.add('bad');
          if (++misses === 4) tip.textContent = 'Nie wychodzi? Najpierw nastrój gitarę. Możesz też przejść dalej.';
          return;
        }
        misses = 0;
        const chip = chips[at++];
        frame.burst(chip);
        advance();
      },
    });
    const advance = (): void => {
      if (at < play.notes.length) {
        ask();
        drawing.replaceChildren(play.draw(at));
        return;
      }
      drawing.replaceChildren(play.draw(at));
      chips.forEach((c) => { c.classList.add('hit'); c.classList.remove('now'); });
      message.textContent = 'Brawo!';
      message.classList.remove('bad');
      complete(message);
      mine.stop();
      frame.setMic(false);
    };
    drawing.replaceChildren(play.draw(0));
    mine.start();
    return { stop: () => { mine.stop(); frame.setMic(false); } };
  };
}

/** @param done numery ukończonych kart tej osoby */
export function openCards(done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  return openDeck('Poznaj gitarę', 'guitar', CARDS, done, save, exit);
}
