import { centsFrom, midiName } from '../mic/pitch';
import { staffDrawing } from '../piano/drawings';
import { checkTask, findTask, openDeck, type Card } from '../ui/cards';
import { button, el } from '../ui/dom';
import type { Screen } from '../ui/screen';
import { fluteDrawing, type Part } from './drawings';
import { fingerText, flute, fluteName, SYSTEM_NAMES } from './fingering';
import { fluteMicrophone, fluteProblem } from './index';

/** Dźwięki do zagrania po kolei. */
function play(midis: number[], options: { draw?(at: number): Element; ask?(midi: number): string } = {}): Card['task'] {
  const ask = options.ask ?? ((midi) => `Zagraj ${fluteName(midi)}: ${fingerText(midi)}.`);
  const draw = options.draw ?? ((at) => fluteDrawing({ midi: midis[Math.min(at, midis.length - 1)] }));
  return ({ drawing, box, frame, complete }) => {
    const chips = midis.map((m) => el('span', 'chip', midiName(m)));
    const message = el('p', 'command small', 'Włączam mikrofon…');
    box.append(el('div', 'row', ...chips), message);
    let at = 0;
    const say = (text: string, bad = false): void => { message.textContent = text; message.classList.toggle('bad', bad); };
    const show = (): void => {
      drawing.replaceChildren(draw(at));
      chips.forEach((c, i) => { c.classList.toggle('hit', i < at); c.classList.toggle('now', i === at); });
    };
    const mic = fluteMicrophone((freq) => {
      if (at >= midis.length) return;
      const problem = fluteProblem(freq, midis[at]);
      if (problem) { say(`${problem} ${ask(midis[at])}`, true); return; }
      frame.burst(chips[at++]);
      show();
      if (at < midis.length) { say(ask(midis[at])); return; }
      say('Brawo!');
      complete(message);
      mic.stop();
      frame.setMic(false);
    }, (problem) => {
      frame.setMic(!problem);
      if (at < midis.length) say(problem ?? ask(midis[at]), !!problem);
    });
    show();
    mic.start();
    return { stop: () => { mic.stop(); frame.setMic(false); } };
  };
}

/** Długi, równy dźwięk: podstawa gry na flecie. */
function hold(midi: number, seconds: number): Card['task'] {
  return ({ box, frame, complete }) => {
    const bar = el('i'), message = el('p', 'command small', 'Włączam mikrofon…');
    box.append(message, el('div', 'level', bar));
    let since: number | undefined, lost = 0, done = false;
    const ask = `Zagraj ${fluteName(midi)} i trzymaj ${seconds} sekundy.`;
    const mic = fluteMicrophone(() => {}, (problem) => { frame.setMic(!problem); if (!done) message.textContent = problem ?? ask; }, (freq, now) => {
      if (done) return;
      if (freq !== undefined && Math.abs(centsFrom(freq, midi)) <= 60) {
        since ??= now;
        lost = now;
        const part = Math.min(1, (now - since) / 1000 / seconds);
        bar.style.transform = `scaleX(${part})`;
        message.textContent = 'Dobrze, trzymaj równo…';
        if (part < 1) return;
        done = true;
        message.textContent = 'Brawo! Piękny, równy dźwięk.';
        complete(message);
        mic.stop();
        frame.setMic(false);
      } else if (since !== undefined && now - lost > 150) {
        since = undefined;
        bar.style.transform = 'scaleX(0)';
        message.textContent = `Dźwięk się urwał albo zmienił. ${ask}`;
      }
    });
    mic.start();
    return { stop: () => { mic.stop(); frame.setMic(false); } };
  };
}

/** Który to flet: od tego zależy chwyt na F i Fis. */
const chooseSystem: Card['task'] = ({ drawing, box, complete }) => {
  const row = el('div', 'segmented'), message = el('p', 'command small', 'Jaki jest Twój flet?');
  const buttons = SYSTEM_NAMES.map(([value, label]) => button(label, () => {
    flute.set(value);
    show();
    drawing.replaceChildren(fluteDrawing({ midi: 77 }));
    message.textContent = `Zapamiętane. Tak wygląda F: ${fingerText(77)}.`;
    complete(message);
  }));
  const show = (): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(SYSTEM_NAMES[i][0] === flute.system)));
  show();
  row.append(...buttons);
  box.append(message, row);
};

const staff = (midis: number[]) => (done: number): Element => staffDrawing('treble', midis.map((m) => m - 12), done);
const GRIP = [79, 81, 83, 84, 86];

const CARDS: Card[] = [
  {
    title: 'Z czego składa się flet',
    text: 'Dmuchasz w ustnik, powietrze uderza w brzeg okienka i flet zaczyna brzmieć. Zakrywasz otwory: im więcej, tym niższy dźwięk.',
    draw: () => fluteDrawing({ labels: true }),
    task: findTask<Part>({
      names: { ustnik: 'ustnik', okienko: 'okienko', kciuk: 'otwór na kciuk', otwory: 'otwór na palec', stopka: 'stopka' },
      ask: ['ustnik', 'kciuk', 'okienko', 'stopka'], done: 'Świetnie, znasz flet!', draw: (onPick) => fluteDrawing({ onPick }),
    }),
    extra: 'Ten moduł jest dla fletu sopranowego, zwykłego szkolnego. Nie zasłaniaj okienka, bo flet zamilknie.',
  },
  {
    title: 'Niemiecki czy barokowy',
    text: 'Szkolne flety mają dwa systemy. Porównaj czwarty i piąty otwór z przodu, licząc od ustnika. Piąty mniejszy: niemiecki. Czwarty mniejszy: barokowy.',
    draw: () => fluteDrawing({ midi: 77 }), task: chooseSystem,
    extra: 'Czasem z tyłu, przy otworze na kciuk, jest litera: G to niemiecki, B to barokowy. Różnią się głównie chwyty na F i Fis.',
  },
  {
    title: 'Jak trzymać',
    text: 'Lewa ręka jest zawsze na górze, bliżej ust: kciuk z tyłu i palce 1, 2, 3. Prawa na dole: palce 4, 5, 6, 7, a jej kciuk podpiera flet.',
    draw: () => fluteDrawing({ midi: 72 }), task: checkTask(['Lewa ręka na górze', 'Ustnik tylko na wargach', 'Flet lekko w dół', 'Ramiona luźno']),
    extra: 'Zakrywaj otwory miękką opuszką, nie czubkiem. Dobrze zakryty otwór zostawia na palcu ślad kółka.',
  },
  {
    title: 'Pierwszy dźwięk: H',
    text: 'Kciuk i palec 1. Dmuchaj lekko i długo, jakbyś studził zupę. Zbyt mocny dech piszczy.',
    draw: () => fluteDrawing({ midi: 83 }), task: hold(83, 3),
  },
  {
    title: 'H, A, G',
    text: 'Dokładaj po jednym palcu. Każdy kolejny zakryty otwór to niższy dźwięk.',
    draw: () => fluteDrawing({ midi: 83 }), task: play([83, 81, 79, 81, 83]),
    extra: 'Tymi trzema dźwiękami zagrasz już całą melodię: „Gorące bułeczki” w Melodiach.',
  },
  {
    title: 'Język: „tu”',
    text: 'Dźwięki rozdziela język, nie dech. Dmuchaj bez przerwy i szeptem mów „tu, tu, tu”.',
    draw: () => fluteDrawing({ midi: 79 }), task: play([79, 79, 79, 79], { ask: () => 'Zagraj G cztery razy: „tu, tu, tu, tu”.' }),
  },
  {
    title: 'Wysokie C i D',
    text: 'C to kciuk i sam palec 2. Do D zdejmij jeszcze kciuk: zostaje tylko palec 2.',
    draw: () => fluteDrawing({ midi: 84 }), task: play([83, 84, 86, 84, 83]),
    extra: 'Flet trzyma teraz prawie sam prawy kciuk i wargi.',
  },
  {
    title: 'Nuty na pięciolinii',
    text: 'Flet czyta się w kluczu wiolinowym. G leży na drugiej linii od dołu, a każda następna nuta trochę wyżej.',
    draw: () => staff(GRIP)(-1), task: play(GRIP, { draw: staff(GRIP) }),
    extra: 'Flet sopranowy brzmi oktawę wyżej, niż jest zapisany.',
  },
  {
    title: 'Prawa ręka: F, E, D, C',
    text: 'Dokładaj palce prawej ręki. Im niżej, tym lżejszy dech. Chwyt na F zależy od systemu fletu, rysunek pokazuje Twój.',
    draw: () => fluteDrawing({ midi: 77 }), task: play([79, 77, 76, 74, 72]),
    extra: 'Piszczy zamiast C? Sprawdź po kolei, czy każdy otwór jest szczelnie zakryty.',
  },
  {
    title: 'Fis i B',
    text: 'To dźwięki pomiędzy: Fis leży między F i G, a B między A i H. Mają chwyty z dziurą w środku.',
    draw: () => fluteDrawing({ midi: 78 }), task: play([79, 78, 79, 81, 82, 81]),
    extra: 'Na pianinie to czarne klawisze.',
  },
  {
    title: 'Wysokie E: uchylony kciuk',
    text: 'Zegnij kciuk tak, żeby odsłonić wąską szparę w tylnym otworze. Reszta palców jak przy niskim E, a dech odrobinę mocniejszy.',
    draw: () => fluteDrawing({ midi: 88 }), task: play([86, 88, 86, 88]),
    extra: 'Słychać niskie E? Szpara jest za mała albo dech za słaby.',
  },
  {
    title: 'Dbaj o flet',
    text: 'Po graniu wytrzyj środek ściereczką na wyciorze. Plastikowy flet możesz umyć letnią wodą z mydłem, drewnianego nie mocz.',
    draw: () => fluteDrawing({ labels: true }),
    extra: 'Flet bulgocze? Zasłoń palcem okienko i dmuchnij mocno. Swojego fletu nie pożyczaj, bo dotyka ust.',
  },
];

/** @param done numery ukończonych kart tej osoby */
export function openFluteCards(done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  return openDeck('Poznaj flet', 'flute', CARDS, done, save, exit);
}
