import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { fretboardDrawing, guitarDrawing, handDrawing, headDrawing, postureDrawing, tabDrawing, type Dot, type Part } from './drawings';
import { Microphone } from './Microphone';
import { matchNote, midiName, stringByNo, STRINGS } from './strings';

/** Zadanie do zagrania: kolejne dźwięki i rysunek, który się przy nich zmienia. */
interface PlayTask { notes: Dot[]; labels: string[]; draw(done: number): Element; tip?: string }
interface Card { title: string; text: string; draw(): Element; play?: PlayTask; find?: Part[]; check?: string[]; extra?: string }

const TAB: Dot[] = [{ string: 3, fret: 0 }, { string: 2, fret: 1 }, { string: 1, fret: 0 }];
const openStrings: Dot[] = STRINGS.map((s) => ({ string: s.no, fret: 0 }));

const CARDS: Card[] = [
  {
    title: 'Z czego składa się gitara',
    text: 'Struny biegną od główki do mostka. Naciskasz je na gryfie, a szarpiesz nad pudłem.',
    draw: () => guitarDrawing(true), find: ['mostek', 'główka', 'progi', 'otwór'],
  },
  {
    title: 'Sześć strun',
    text: 'Struna 6 jest najgrubsza i leży najwyżej, struna 1 jest najcieńsza i leży najniżej. Od najgrubszej: E A D G H e.',
    draw: () => fretboardDrawing(),
    play: {
      notes: openStrings, labels: STRINGS.map((s) => `${s.no} ${s.name}`),
      draw: (done) => fretboardDrawing({ dot: openStrings[done], lit: new Set(STRINGS.slice(0, done).map((s) => s.no)) }),
    },
    extra: 'Na rysunkach najcieńsza struna jest u góry, tak jak ją widzisz, gdy pochylisz się nad gitarą.',
  },
  {
    title: 'Progi',
    text: 'Każdy próg w stronę pudła podnosi dźwięk o pół tonu. 0 oznacza strunę pustą, bez naciskania.',
    draw: () => fretboardDrawing({ dot: { string: 1, fret: 0 } }),
    play: task([{ string: 1, fret: 0 }, { string: 1, fret: 1, finger: 1 }, { string: 1, fret: 3, finger: 3 }]),
  },
  {
    title: 'Jak siedzieć',
    text: 'Oprzyj wcięcie gitary na lewym udzie, a lewą stopę na podnóżku. Główka jest mniej więcej na wysokości oczu.',
    draw: postureDrawing, check: ['Plecy proste', 'Ramiona luźno', 'Główka na wysokości oczu'],
    extra: 'Dziecko potrzebuje mniejszej gitary: 1/4, 1/2 albo 3/4.',
  },
  {
    title: 'Lewa ręka',
    text: 'Kciuk jest z tyłu gryfu. Naciskaj opuszką tuż przy progu, ale nie na nim.',
    draw: () => handDrawing(true),
    play: {
      notes: [{ string: 2, fret: 1 }], labels: ['próg 1'],
      draw: () => el('div', 'pair', handDrawing(true), fretboardDrawing({ dot: { string: 2, fret: 1, finger: 1 }, frets: 3 })),
      tip: 'Brzęczy albo głucho stuka? Przesuń palec bliżej progu i dociśnij mocniej.',
    },
    extra: 'Palce: 1 wskazujący, 2 środkowy, 3 serdeczny, 4 mały.',
  },
  {
    title: 'Prawa ręka',
    text: 'p to kciuk, i wskazujący, m środkowy, a serdeczny. Graj nad otworem albo tuż za nim.',
    draw: () => handDrawing(false),
    play: {
      notes: Array.from({ length: 8 }, () => ({ string: 1, fret: 0 })), labels: ['i', 'm', 'i', 'm', 'i', 'm', 'i', 'm'],
      draw: () => handDrawing(false), tip: 'Struna 1, bez naciskania. Palec wskazujący i środkowy na zmianę.',
    },
  },
  {
    title: 'Tabulatura',
    text: 'Sześć linii to sześć strun, najcieńsza u góry. Cyfra mówi, który próg nacisnąć.',
    draw: () => tabDrawing(TAB, 0),
    play: { notes: TAB, labels: ['0', '1', '0'], draw: (done) => tabDrawing(TAB, done) },
  },
  {
    title: 'Dbaj o gitarę',
    text: 'Zakładaj tylko struny nylonowe. Metalowe mogą uszkodzić gitarę klasyczną.',
    draw: () => headDrawing(),
    extra: 'Nowe struny rozstrajają się przez kilka dni. Trzymaj gitarę z dala od kaloryfera i słońca.',
  },
];

function task(notes: Dot[]): PlayTask {
  return { notes, labels: notes.map((n) => `próg ${n.fret}`), draw: (done) => fretboardDrawing({ dot: notes[Math.min(done, notes.length - 1)] }) };
}

/** @param done numery ukończonych kart tej osoby */
export function openCards(done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  const frame = screenFrame('Poznaj gitarę', exit);
  let index = CARDS.findIndex((_, i) => !done.includes(i));
  if (index < 0) index = 0;
  let mic: Microphone | undefined;

  const complete = (at: Element): void => {
    if (!done.includes(index)) { done = [...done, index]; save(done); }
    frame.burst(at);
    next.classList.add('primary');
    dots();
  };
  const go = (to: number): void => {
    if (to >= CARDS.length) { exit(); return; }
    index = to;
    show();
  };
  const back = button('← Wstecz', () => go(index - 1));
  const next = button('Dalej →', () => {
    // Karta bez zadania jest ukończona po przeczytaniu.
    const { play, find, check } = CARDS[index];
    if (!play && !find && !check && !done.includes(index)) { done = [...done, index]; save(done); }
    go(index + 1);
  });
  const progress = el('div', 'dots');
  const dots = (): void => {
    progress.replaceChildren(...CARDS.map((c, i) => {
      const b = button(done.includes(i) ? '✓' : String(i + 1), () => go(i));
      b.setAttribute('aria-label', `Karta ${i + 1}: ${c.title}`);
      b.setAttribute('aria-pressed', String(i === index));
      return b;
    }));
  };
  const content = el('div', 'two');
  frame.body.append(content, el('div', 'row nav', back, progress, next));

  function show(): void {
    mic?.stop();
    mic = undefined;
    frame.setMic(false);
    const card = CARDS[index];
    const drawing = el('div', 'drawing', card.draw());
    const box = el('div', 'task');
    if (card.find) findTask(card.find, drawing, box);
    if (card.check) checkTask(card.check, box);
    if (card.play) playTask(card.play, drawing, box);
    content.replaceChildren(drawing, el('div', 'column', el('h2', 'card-title', card.title), el('p', '', card.text), box,
      ...(card.extra ? [el('p', 'muted', card.extra)] : [])));
    back.disabled = index === 0;
    next.textContent = index === CARDS.length - 1 ? 'Zakończ' : 'Dalej →';
    next.classList.toggle('primary', !box.childElementCount || done.includes(index));
    dots();
  }

  function findTask(parts: Part[], drawing: HTMLElement, box: HTMLElement): void {
    const question = el('p', 'command small', 'Obejrzyj nazwy, a potem sprawdź się.');
    const names: Record<Part, string> = {
      główka: 'główka', klucze: 'klucz', siodełko: 'siodełko', gryf: 'gryf', progi: 'próg', pudło: 'pudło', otwór: 'otwór', mostek: 'mostek',
    };
    const start = button('Sprawdź się', () => {
      let at = 0;
      const ask = (prefix = ''): void => { question.textContent = `${prefix}Dotknij: gdzie jest ${names[parts[at]]}?`; };
      drawing.replaceChildren(guitarDrawing(false, (part) => {
        if (at >= parts.length) return;
        // Progi leżą na gryfie, więc dotknięcie gryfu też jest dobre.
        if (part !== parts[at] && !(part === 'gryf' && parts[at] === 'progi')) { question.textContent = `To ${names[part]}. Gdzie jest ${names[parts[at]]}?`; return; }
        at++;
        if (at < parts.length) ask('Dobrze! ');
        else { question.textContent = 'Świetnie, znasz gitarę!'; complete(question); }
      }));
      start.remove();
      ask();
    });
    box.append(question, start);
  }

  function checkTask(items: string[], box: HTMLElement): void {
    const left = new Set(items);
    const row = el('div', 'row');
    box.append(row);
    for (const item of items) {
      const b = button(item, () => {
        if (!left.delete(item)) return;
        b.setAttribute('aria-pressed', 'true');
        if (!left.size) complete(b);
      });
      b.setAttribute('aria-pressed', 'false');
      row.append(b);
    }
  }

  function playTask(play: PlayTask, drawing: HTMLElement, box: HTMLElement): void {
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
    mic = mine;
    mine.start();
  }

  show();
  return { root: frame.root, stop: () => { mic?.stop(); frame.stop(); } };
}
