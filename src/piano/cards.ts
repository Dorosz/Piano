import { midiName } from '../mic/pitch';
import { checkTask, findTask, openDeck, type Card, type CardContext, type Task } from '../ui/cards';
import { el } from '../ui/dom';
import { handDrawing } from '../ui/drawing';
import type { Screen } from '../ui/screen';
import { keysDrawing, pedalDrawing, pianoDrawing, postureDrawing, staffDrawing, valuesDrawing, wholeKeyboard, type Part } from './drawings';

const FINGERS = ['1', '2', '3', '4', '5'];
const now = (): number => performance.now();

/** Wspólny wygląd zadań przy klawiaturze: żetony, polecenie i podświetlanie wciśniętych klawiszy. */
function board({ drawing, box, frame, complete }: CardContext, labels: string[]): {
  say(text: string, bad?: boolean): void; hit(at: number): void; reset(): void; draw(node: Element): void; end(text?: string): void;
  lights: Pick<Required<Task>, 'noteOn' | 'noteOff' | 'releaseAll'>;
} {
  const chips = labels.map((l) => el('span', 'chip', l));
  const message = el('p', 'command small');
  box.append(el('div', 'row', ...chips), message);
  const down = new Set<number>();
  const light = (midi: number, on: boolean): void => {
    for (const key of drawing.querySelectorAll(`[data-midi="${midi}"]`)) key.classList.toggle('down', on);
  };
  const paint = (at: number): void => chips.forEach((c, i) => { c.classList.toggle('hit', i < at); c.classList.toggle('now', i === at); });
  paint(0);
  return {
    say(text, bad = false) { message.textContent = text; message.classList.toggle('bad', bad); },
    hit(at) { frame.burst(chips[at]); paint(at + 1); },
    reset: () => paint(0),
    draw(node) { drawing.replaceChildren(node); down.forEach((m) => light(m, true)); },
    end(text = 'Brawo!') { paint(chips.length); message.textContent = text; message.classList.remove('bad'); complete(message); },
    lights: {
      noteOn: (midi) => { down.add(midi); light(midi, true); },
      noteOff: (midi) => { down.delete(midi); light(midi, false); },
      releaseAll: () => { down.forEach((m) => light(m, false)); down.clear(); },
    },
  };
}

interface Step {
  label: string;
  ask: string;
  /** Prawda, gdy to dobry klawisz; napis to podpowiedź, co jest nie tak. */
  check(midi: number): boolean | string;
}

function steps(list: Step[], draw?: (done: number) => Element): Card['task'] {
  return (ctx) => {
    const b = board(ctx, list.map((s) => s.label));
    let at = 0;
    b.say(list[0].ask);
    if (draw) b.draw(draw(0));
    return {
      ...b.lights,
      noteOn(midi, velocity) {
        b.lights.noteOn(midi, velocity);
        if (at >= list.length) return;
        const result = list[at].check(midi);
        if (result !== true) { b.say(result || `To ${midiName(midi)}. ${list[at].ask}`, true); return; }
        b.hit(at++);
        if (draw) b.draw(draw(at));
        if (at < list.length) b.say(list[at].ask);
        else b.end();
      },
    };
  };
}

/** Konkretny klawisz. Ten sam dźwięk w innej oktawie dostaje osobną podpowiedź. */
const exactly = (wanted: number) => (midi: number): boolean | string => midi === wanted
  || (midi % 12 === wanted % 12 && `To też ${midiName(midi)}, ale za ${midi < wanted ? 'nisko: szukaj bardziej w prawo' : 'wysoko: szukaj bardziej w lewo'}.`);
const play = (midi: number, finger?: number): Step => ({
  label: midiName(midi), ask: `Zagraj ${midiName(midi)}${finger ? ` palcem ${finger}` : ''}.`, check: exactly(midi),
});

const WHITE = [60, 62, 64, 65, 67, 69, 71];
const FIVE = [60, 62, 64, 65, 67];
const LEFT_FIVE = [48, 50, 52, 53, 55];
const SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
const SCALE_FINGERS = [1, 2, 3, 1, 2, 3, 4, 5];
const BLACK: [number, string][] = [[1, 'Cis'], [3, 'Dis'], [6, 'Fis'], [8, 'Gis'], [10, 'Ais']];
const CHORDS: [string, number[]][] = [['C-dur', [60, 64, 67]], ['F-dur', [60, 65, 69]], ['G-dur', [59, 62, 67]], ['a-moll', [57, 60, 64]]];

const mark = (midis: number[], done: number, labels?: (string | number)[]) => midis.map((midi, i) => ({
  midi, label: String(labels?.[i] ?? midiName(midi)), color: i < done ? 'good' as const : 'active' as const,
})).filter((_, i) => i <= done);

/** Przytrzymaj klawisz przez podaną liczbę uderzeń (jedno na sekundę). */
const hold: Card['task'] = (ctx) => {
  const want: [string, number, number][] = [['ćwierćnuta', 1, 2], ['półnuta', 2, 1], ['cała nuta', 4, 0]];
  const b = board(ctx, want.map(([name, beats]) => `${name}: ${beats}`));
  let at = 0, key = -1, from = 0;
  const ask = (prefix = ''): void => {
    const [name, beats] = want[at];
    b.say(`${prefix}Przytrzymaj dowolny klawisz: ${name}, licz ${Array.from({ length: beats }, (_, i) => i + 1).join('-')} i puść.`, !!prefix);
  };
  const timer = setInterval(() => {
    if (key >= 0 && at < want.length) b.say(`${Math.floor((now() - from) / 1000) + 1}…`);
  }, 100);
  b.draw(valuesDrawing(want[0][2]));
  ask();
  return {
    ...b.lights,
    noteOn(midi) { if (key < 0 && at < want.length) { key = midi; from = now(); } },
    noteOff(midi) {
      if (midi !== key) return;
      key = -1;
      if (at >= want.length) return;
      const beats = (now() - from) / 1000, wanted = want[at][1];
      if (beats < wanted - 0.45) { ask('Za krótko. '); return; }
      if (beats > wanted + 0.8) { ask('Za długo. '); return; }
      b.hit(at++);
      if (at >= want.length) { clearInterval(timer); b.end(); return; }
      b.draw(valuesDrawing(want[at][2]));
      ask();
    },
    releaseAll() { key = -1; },
    stop: () => clearInterval(timer),
  };
};

/** Siła uderzenia: FP-30X podaje ją w skali 1–127. */
const dynamics: Card['task'] = (ctx) => {
  const want: [string, string, (v: number) => string][] = [
    ['p cicho', 'Zagraj dowolny klawisz bardzo cicho.', (v) => v <= 55 ? '' : 'Jeszcze ciszej: naciskaj powoli.'],
    ['f głośno', 'Teraz głośno, całym ciężarem ręki.', (v) => v >= 85 ? '' : 'Jeszcze głośniej: naciśnij szybciej.'],
    ['p cicho', 'I znowu cicho.', (v) => v <= 55 ? '' : 'Jeszcze ciszej: naciskaj powoli.'],
  ];
  const b = board(ctx, want.map((w) => w[0]));
  const level = el('i'), value = el('p', 'muted', 'Siła: –');
  ctx.box.append(el('div', 'level', level), value);
  let at = 0;
  b.say(want[0][1]);
  return {
    ...b.lights,
    noteOn(midi, velocity) {
      b.lights.noteOn(midi, velocity);
      level.style.transform = `scaleX(${velocity / 127})`;
      value.textContent = `Siła: ${velocity} ze 127`;
      if (at >= want.length) return;
      const problem = want[at][2](velocity);
      if (problem) { b.say(problem, true); return; }
      b.hit(at++);
      if (at < want.length) b.say(want[at][1]);
      else b.end('Brawo! Ta sama nuta, a brzmi zupełnie inaczej.');
    },
  };
};

/** Legato: bez przerwy między dźwiękami. Staccato: każdy dźwięk krótki. */
function touch(kind: 'legato' | 'staccato'): Card['task'] {
  return (ctx) => {
    const b = board(ctx, FIVE.map(midiName));
    let at = 0, pressed = 0, released = 0;
    const start = kind === 'legato' ? 'Zagraj C D E F G. Puść klawisz dopiero, gdy naciśniesz następny.' : 'Zagraj C D E F G. Każdy klawisz tylko dotknij, jakby parzył.';
    const again = (why: string): void => { at = 0; b.reset(); b.draw(keysDrawing(60, 72, mark(FIVE, 0))); b.say(`${why} Zacznij od C.`, true); };
    const advance = (): void => {
      b.hit(at++);
      b.draw(keysDrawing(60, 72, mark(FIVE, at)));
      if (at === FIVE.length) b.end();
    };
    b.draw(keysDrawing(60, 72, mark(FIVE, 0)));
    b.say(start);
    return {
      ...b.lights,
      noteOn(midi, velocity) {
        b.lights.noteOn(midi, velocity);
        if (at >= FIVE.length) return;
        if (midi !== FIVE[at]) { if (at || midi !== FIVE[0]) again(`To ${midiName(midi)}, a nie ${midiName(FIVE[at])}.`); return; }
        pressed = now();
        if (kind === 'staccato') return;
        // Mały zapas: pianino wysyła klawisze po kolei, nawet gdy ruch jest jednoczesny.
        if (at && released && pressed - released > 60) { again('Była przerwa.'); return; }
        released = 0;
        if (!at) b.say(start);
        advance();
      },
      noteOff(midi) {
        b.lights.noteOff(midi);
        if (at >= FIVE.length) return;
        if (kind === 'legato') { if (at && midi === FIVE[at - 1]) released = now(); return; }
        if (midi !== FIVE[at] || !pressed) return;
        if (now() - pressed > 260) { again('Za długo trzymasz.'); return; }
        pressed = 0;
        if (!at) b.say(start);
        advance();
      },
    };
  };
}

/** Akordy: wszystkie trzy klawisze naraz. */
const chords: Card['task'] = (ctx) => {
  const b = board(ctx, CHORDS.map((c) => c[0]));
  const down = new Set<number>();
  let at = 0;
  const show = (): void => {
    b.draw(keysDrawing(55, 72, CHORDS[at][1].map((midi) => ({ midi, label: midiName(midi) }))));
    b.say(`${CHORDS[at][0]}: naciśnij razem ${CHORDS[at][1].map(midiName).join(', ')}.`);
  };
  show();
  return {
    noteOn(midi, velocity) {
      b.lights.noteOn(midi, velocity);
      down.add(midi);
      if (at >= CHORDS.length) return;
      // Akord wolno zagrać w dowolnym miejscu klawiatury.
      const want = new Set(CHORDS[at][1].map((m) => m % 12)), have = new Set([...down].map((m) => m % 12));
      const extra = [...have].find((m) => !want.has(m));
      if (extra !== undefined) { b.say(`${midiName(extra)} tu nie pasuje.`, true); return; }
      if (have.size < want.size) return;
      b.hit(at++);
      if (at < CHORDS.length) show();
      else b.end();
    },
    noteOff(midi) { b.lights.noteOff(midi); down.delete(midi); },
    releaseAll() { b.lights.releaseAll(); down.clear(); },
  };
};

const pedal: Card['task'] = (ctx) => {
  const asks = ['Zagraj dowolny klawisz i trzymaj.', 'Wciśnij pedał. Pięta zostaje na podłodze.', 'Puść klawisz. Dźwięk trwa dalej!', 'Puść pedał: dźwięk cichnie.'];
  const b = board(ctx, ['klawisz', 'pedał', 'puść klawisz', 'puść pedał']);
  const tip = el('p', 'muted', 'Nie masz podłączonego pedału? Po prostu przejdź dalej.');
  ctx.box.append(tip);
  let at = 0, key = -1, down = false;
  const step = (): void => { b.hit(at++); if (at < asks.length) b.say(asks[at]); else b.end(); };
  b.say(asks[0]);
  return {
    noteOn(midi) { if (at === 0) { key = midi; step(); if (down) step(); } },
    noteOff(midi) {
      if (midi !== key) return;
      if (at === 1) { at = 0; b.reset(); b.say(`Trzymaj klawisz. ${asks[0]}`, true); } else if (at === 2) step();
    },
    pedal(value) {
      if (value >= 64 === down) return;
      down = value >= 64;
      b.draw(pedalDrawing(down));
      if (down && at === 1) step();
      else if (!down && at === 3) step();
      else if (!down && at === 2) { at = 1; b.say(asks[1], true); }
    },
  };
};

const CARDS: Card[] = [
  {
    title: 'Z czego składa się pianino',
    text: 'Gdy naciskasz klawisz, w zwykłym pianinie młoteczek uderza w strunę. W Twoim cyfrowym czujniki mierzą ruch klawisza, a dźwięk płynie z głośników.',
    draw: () => pianoDrawing(true),
    task: findTask<Part>({
      names: { białe: 'biały klawisz', czarne: 'czarny klawisz', pulpit: 'pulpit na nuty', przyciski: 'panel z przyciskami', pedał: 'pedał' },
      ask: ['pulpit', 'czarne', 'pedał', 'białe'], done: 'Świetnie, znasz pianino!', draw: (onPick) => pianoDrawing(false, onPick),
    }),
    extra: '88 klawiszy: 52 białe i 36 czarnych. W lewo dźwięki są coraz niższe, w prawo coraz wyższe.',
  },
  {
    title: 'Białe klawisze',
    text: 'Jest tylko siedem nazw: C D E F G A H. Potem wszystko się powtarza. C leży zawsze tuż przed dwoma czarnymi.',
    draw: () => keysDrawing(60, 83, [], true),
    task: steps(WHITE.map((midi) => ({ label: midiName(midi), ask: `Zagraj ${midiName(midi)}, w dowolnym miejscu.`, check: (m) => m % 12 === midi % 12 })),
      (done) => keysDrawing(60, 83, mark(WHITE, done), true)),
    extra: 'W angielskich nutach H nazywa się B.',
  },
  {
    title: 'Czarne klawisze',
    text: 'Leżą w grupach po dwa i po trzy, dzięki temu łatwo się odnaleźć. Krzyżyk ♯ to klawisz wyżej, bemol ♭ to klawisz niżej.',
    draw: () => keysDrawing(60, 83, BLACK.map(([m, label]) => ({ midi: 60 + m, label }))),
    task: steps(BLACK.map(([m, name]) => ({
      label: name, ask: `Zagraj ${name}: ${m < 5 ? 'grupa dwóch' : 'grupa trzech'}, ${{ 1: 'lewy', 3: 'prawy', 6: 'lewy', 8: 'środkowy', 10: 'prawy' }[m]}.`, check: (midi) => midi % 12 === m,
    })), (done) => keysDrawing(60, 83, mark(BLACK.map(([m]) => 60 + m), done, BLACK.map((x) => x[1])))),
    extra: 'Jeden klawisz ma dwie nazwy: Cis to także Des. Ais to także B.',
  },
  {
    title: 'Środkowe C',
    text: 'To punkt startu, czwarte C od lewej. Usiądź tak, żeby było na wprost Ciebie. Prawa ręka gra zwykle od niego w prawo, lewa w lewo.',
    draw: () => wholeKeyboard(60),
    task: steps([play(60), { label: 'wyższe C', ask: 'Znajdź C wyżej, w prawo.', check: exactly(72) }, { label: 'niższe C', ask: 'A teraz C niżej niż środkowe.', check: exactly(48) }]),
    extra: 'Odległość od jednego C do następnego to oktawa.',
  },
  {
    title: 'Jak siedzieć',
    text: 'Siedź na przedniej połowie ławki. Łokcie są trochę przed tułowiem, na wysokości klawiszy.',
    draw: postureDrawing, task: checkTask(['Plecy proste', 'Ramiona luźno', 'Łokcie na wysokości klawiszy', 'Stopy na podłodze']),
    extra: 'Dziecku podłóż coś pod stopy i na siedzenie. Coś boli? Zrób przerwę i popraw wysokość.',
  },
  {
    title: 'Palce i dłoń',
    text: 'Kciuk ma numer 1, mały palec 5, w obu rękach. Dłoń jest zaokrąglona, jakby leżała w niej piłeczka. Naciskasz opuszkami.',
    draw: () => handDrawing(false, FINGERS),
    task: steps(FIVE.map((m, i) => play(m, i + 1)), (done) => el('div', 'pair', handDrawing(false, FINGERS, done), keysDrawing(60, 67, mark(FIVE, done, FINGERS)))),
    extra: 'Paznokcie krótkie. Nadgarstek ani nie wisi, ani nie sterczy.',
  },
  {
    title: 'Nuty: klucz wiolinowy',
    text: 'Im wyżej nuta na pięciolinii, tym wyższy dźwięk. Klucz wiolinowy jest zwykle dla prawej ręki. Środkowe C ma własną kreskę pod spodem.',
    draw: () => staffDrawing('treble', FIVE, -1),
    task: steps(FIVE.map((m, i) => play(m, i + 1)), (done) => staffDrawing('treble', FIVE, done)),
    extra: 'Kolejne nuty leżą na zmianę: na linii i między liniami.',
  },
  {
    title: 'Nuty: klucz basowy',
    text: 'Niskie dźwięki, zwykle lewa ręka. Teraz zaczyna mały palec, a kończy kciuk. Pod nutami są numery palców.',
    draw: () => staffDrawing('bass', LEFT_FIVE, -1, [5, 4, 3, 2, 1]),
    task: steps(LEFT_FIVE.map((m, i) => play(m, 5 - i)), (done) => staffDrawing('bass', LEFT_FIVE, done, [5, 4, 3, 2, 1])),
    extra: 'Te same nazwy, oktawę niżej niż przed chwilą. W utworach obie pięciolinie czyta się naraz.',
  },
  {
    title: 'Jak długo trwa nuta',
    text: 'Kształt nuty mówi, ile uderzeń ją trzymać. Tu jedno uderzenie to jedna sekunda.',
    draw: () => valuesDrawing(2), task: hold,
    extra: 'Dwie ósemki mieszczą się w jednym uderzeniu. Pauza znaczy: tyle samo czasu ciszy.',
  },
  {
    title: 'Cicho i głośno',
    text: 'Głośność zależy od tego, jak szybko klawisz idzie w dół. W nutach p (piano) znaczy cicho, f (forte) głośno.',
    draw: () => handDrawing(false, FINGERS), task: dynamics,
    extra: 'Stąd nazwa: „pianoforte”, czyli instrument, który gra cicho i głośno.',
  },
  {
    title: 'Legato: dźwięki połączone',
    text: 'Melodia płynie bez przerw, jak śpiew na jednym oddechu. Ciężar przechodzi z palca na palec. W nutach oznacza je łuk.',
    draw: () => keysDrawing(60, 72, mark(FIVE, 4)), task: touch('legato'),
  },
  {
    title: 'Staccato: dźwięki krótkie',
    text: 'Każdy dźwięk jest krótki i lekki, a między nimi jest cisza. W nutach oznacza je kropka nad nutą lub pod nią.',
    draw: () => keysDrawing(60, 72, mark(FIVE, 4)), task: touch('staccato'),
  },
  {
    title: 'Gama C-dur i podłożenie kciuka',
    text: 'Osiem dźwięków, a palców tylko pięć. Po trzecim palcu kciuk przechodzi pod dłonią na F. Łokieć zostaje spokojny.',
    draw: () => keysDrawing(60, 72, SCALE.map((midi, i) => ({ midi, label: String(SCALE_FINGERS[i]) }))),
    task: steps(SCALE.map((m, i) => ({ ...play(m, SCALE_FINGERS[i]), ask: i === 3 ? 'Kciuk pod dłonią: zagraj F palcem 1.' : `Zagraj ${midiName(m)} palcem ${SCALE_FINGERS[i]}.` })),
      (done) => keysDrawing(60, 72, SCALE.map((midi, i) => ({ midi, label: String(SCALE_FINGERS[i]), color: i < done ? 'good' as const : 'active' as const })).filter((_, i) => i <= done))),
    extra: 'Graj powoli i równo. Szybkość przyjdzie sama.',
  },
  {
    title: 'Akordy',
    text: 'Trzy dźwięki naraz. Te cztery akordy wystarczą do setek piosenek. Dur brzmi pogodnie, moll smutniej.',
    draw: () => keysDrawing(55, 72, CHORDS[0][1].map((midi) => ({ midi, label: midiName(midi) }))), task: chords,
    extra: 'W śpiewnikach duża litera to dur (C), a mała albo „m” to moll (a, Am).',
  },
  {
    title: 'Pedał',
    text: 'Prawy pedał przedłuża dźwięki, także po puszczeniu klawiszy. Zmieniaj go przy każdym nowym akordzie, inaczej wszystko się zleje.',
    draw: () => pedalDrawing(false), task: pedal,
  },
  {
    title: 'Jak ćwiczyć',
    text: 'Dziesięć minut dziennie daje więcej niż godzina raz w tygodniu.',
    draw: () => handDrawing(true, FINGERS),
    task: checkTask(['Najpierw każda ręka osobno', 'Wolno, bez pomyłek', 'Trudne miejsce w kółko, a nie cały utwór', 'Na koniec coś dla przyjemności']),
    extra: 'W utworze dotknij „Powtarzaj”, wybierz dwa takty i zagraj je trzy razy czysto.',
  },
];

/** @param done numery ukończonych kart tej osoby */
export function openPianoCards(done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  return openDeck('Poznaj pianino', 'piano', CARDS, done, save, exit);
}
