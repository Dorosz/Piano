import { midiName } from '../mic/pitch';
import { checkTask, findTask, openDeck, type Card } from '../ui/cards';
import { el } from '../ui/dom';
import type { Screen } from '../ui/screen';
import { holdDrawing, kalimbaDrawing, type Part } from './drawings';
import { tineMicrophone } from './index';
import { digit, tineName } from './tines';

/** Zadanie do zagrania. Kroki z kilkoma dźwiękami to akord: wszystkie w ciągu 1,5 s. */
function play(steps: number[][], options: { ask?(midis: number[]): string; marks?: 'digits' } = {}): Card['task'] {
  const ask = options.ask ?? ((midis) => `Zagraj ${midis.map((m) => `${tineName(m)} (${digit(m)})`).join(', ')}.`);
  return ({ drawing, box, frame, complete }) => {
    const chips = steps.map((s) => el('span', 'chip', s.map(options.marks ? digit : midiName).join(' ')));
    const message = el('p', 'command small', 'Włączam mikrofon…');
    box.append(el('div', 'row', ...chips), message);
    let at = 0, first = 0;
    let left = new Set(steps[0]);
    const show = (): void => {
      drawing.replaceChildren(kalimbaDrawing({ now: new Set(steps[at]), marks: options.marks }));
      chips.forEach((c, i) => { c.classList.toggle('hit', i < at); c.classList.toggle('now', i === at); });
    };
    const say = (text: string, bad = false): void => { message.textContent = text; message.classList.toggle('bad', bad); };
    const mic = tineMicrophone((heard) => {
      if (at >= steps.length) return;
      const good = heard.filter((m) => steps[at].includes(m));
      if (!good.length) { say(`Słyszę ${heard.map(tineName).join(' i ')}. ${ask(steps[at])}`, true); return; }
      const now = performance.now();
      if (left.size < steps[at].length && now - first > 1500) left = new Set(steps[at]);
      if (left.size === steps[at].length) first = now;
      good.forEach((m) => left.delete(m));
      if (left.size) { say(`Jeszcze ${[...left].map(tineName).join(' i ')}, jednym ruchem.`); return; }
      frame.burst(chips[at++]);
      left = new Set(steps[at]);
      show();
      if (at < steps.length) { say(ask(steps[at])); return; }
      say('Brawo!');
      complete(message);
      mic.stop();
      frame.setMic(false);
    }, (problem) => {
      frame.setMic(!problem);
      if (at < steps.length) say(problem ?? ask(steps[at]), !!problem);
    });
    show();
    mic.start();
    return { stop: () => { mic.stop(); frame.setMic(false); } };
  };
}
const each = (...midis: number[]): number[][] => midis.map((m) => [m]);

const CARDS: Card[] = [
  {
    title: 'Co to za instrument',
    text: 'Kalimba to „pianinko na kciuki”. Metalowe języczki drgają, a drewniane pudło wzmacnia dźwięk. Pochodzi z Afryki, od mbiry, na której gra się tam od wieków.',
    draw: () => kalimbaDrawing({ labels: true }),
    task: findTask<Part>({
      names: { języczki: 'języczek', mostek: 'mostek', pudło: 'pudło', otwór: 'otwór' }, ask: ['otwór', 'języczki', 'mostek', 'pudło'],
      done: 'Świetnie, znasz kalimbę!', draw: (onPick) => kalimbaDrawing({ onPick }),
    }),
    extra: 'Policz języczki. Ten moduł jest dla kalimby z 17 języczkami w stroju C-dur.',
  },
  {
    title: 'Środek to C',
    text: 'Najdłuższy języczek jest pośrodku i gra najniższy dźwięk, C. Im krótszy języczek, tym wyższy dźwięk.',
    draw: () => kalimbaDrawing({ now: new Set([60]) }), task: play(each(60, 60, 60)),
    extra: 'Na języczkach są litery albo cyfry. B na kalimbie to polskie H.',
  },
  {
    title: 'Lewo, prawo, lewo, prawo',
    text: 'Tu jest inaczej niż na pianinie: kolejne dźwięki leżą na zmianę po obu stronach środka. C w środku, D w lewo, E w prawo, F w lewo…',
    draw: () => kalimbaDrawing(), task: play(each(60, 62, 64, 65, 67, 69, 71, 72)),
    extra: 'To cała gama C-dur. Dwa kciuki dzielą się nią po równo.',
  },
  {
    title: 'Jak trzymać',
    text: 'Obejmij pudło z boków obiema dłońmi. Kciuki są nad końcami języczków, pozostałe palce podpierają kalimbę z tyłu.',
    draw: holdDrawing, task: checkTask(['Nadgarstki luźno', 'Kciuki lekko zgięte', 'Otwór nie jest zasłonięty']),
    extra: 'Dziecko może położyć kalimbę na kolanach albo na stole.',
  },
  {
    title: 'Jak szarpać',
    text: 'Oprzyj kciuk na końcu języczka, naciśnij w dół i ześlizgnij się z niego. Najładniej brzmi sam brzeg paznokcia.',
    draw: () => kalimbaDrawing({ now: new Set([64]) }), task: play(each(64, 64, 67, 67)),
    extra: 'Bolą opuszki? To normalne na początku. Graj krócej i lżej.',
  },
  {
    title: 'Kciuki na zmianę',
    text: 'Lewa strona to lewy kciuk, prawa to prawy. Gdy grają na zmianę, możesz grać szybko bez wysiłku.',
    draw: () => kalimbaDrawing(), task: play(each(62, 64, 65, 67, 65, 64, 62, 60)),
  },
  {
    title: 'Cyfry zamiast nut',
    text: 'Nuty na kalimbę często są cyframi: 1 to C, 2 to D, i tak do 7, czyli H. Kropka przy cyfrze znaczy: oktawę wyżej.',
    draw: () => kalimbaDrawing({ marks: 'digits' }), task: play(each(60, 60, 67, 67, 69, 69, 67), { marks: 'digits' }),
    extra: 'Poznajesz? To początek „Gwiazdko, mrugaj”. Resztę znajdziesz w Melodiach.',
  },
  {
    title: 'Akord jednym ruchem',
    text: 'Trzy języczki obok siebie tworzą akord. Przesuń po nich kciuk jednym płynnym ruchem, jak po strunach harfy.',
    draw: () => kalimbaDrawing({ now: new Set([60, 64, 67]) }), task: play([[60, 64, 67], [65, 69, 72], [60, 64, 67]]),
    extra: 'C-E-G to C-dur, prawy kciuk od środka. F-A-C to F-dur, lewy kciuk od środka.',
  },
  {
    title: 'Efekt „ła-ła”',
    text: 'Zagraj dźwięk i zasłaniaj oraz odsłaniaj palcem otwór w pudle. Dźwięk zacznie falować.',
    draw: () => kalimbaDrawing({ now: new Set([60]) }), task: checkTask(['Słyszę falowanie']),
    extra: 'Niektóre kalimby mają otwory także z tyłu. Kalimba z pełnej deski, bez otworu, tego nie potrafi.',
  },
  {
    title: 'Dbaj o kalimbę',
    text: 'Trzymaj ją z dala od wody i słońca. Po graniu przetrzyj języczki suchą ściereczką, żeby nie rdzewiały.',
    draw: () => kalimbaDrawing({ labels: true }),
    extra: 'Któryś dźwięk brzęczy? Przesuń języczek odrobinę w bok i sprawdź go w „Nastrój”.',
  },
];

/** @param done numery ukończonych kart tej osoby */
export function openKalimbaCards(done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  return openDeck('Poznaj kalimbę', 'kalimba', CARDS, done, save, exit);
}
