import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { headDrawing } from './drawings';
import { Microphone } from './Microphone';
import { nearestString, stringByNo, STRINGS, tuningCents, type GuitarString } from './strings';

const GOOD = 5;
const HOLD_MS = 1000;
/** Powyżej tylu centów struna mogłaby pęknąć: nie wolno proponować dokręcania. */
const DANGER = 200;

export function openTuner(exit: () => void): Screen {
  const frame = screenFrame('Nastrój gitarę', exit);
  let auto = false;
  let current: GuitarString = STRINGS[0];
  let round = 1;
  const tuned = new Set<number>();
  let recent: number[] = [];
  let goodSince: number | undefined;
  let heardAt = 0;
  let pausedUntil = 0;

  const head = el('div', 'drawing');
  const name = el('p', 'big-note');
  const command = el('p', 'command', 'Włączam mikrofon…');
  const hint = el('p', 'muted');
  const needle = el('i');
  const gauge = el('div', 'gauge', el('b'), needle);
  const cents = el('p', 'muted cents');
  const picks = el('div', 'segmented');
  const pickButtons = STRINGS.map((s) => button(`${s.no} ${s.name}`, () => { auto = false; select(s); }));
  picks.append(...pickButtons);
  const mode = button('Sam wykryj strunę', () => { auto = !auto; select(current); });

  function select(s: GuitarString): void {
    current = s;
    recent = [];
    goodSince = undefined;
    show();
    idle();
  }
  function show(): void {
    head.replaceChildren(headDrawing(current.no, tuned));
    name.textContent = `${current.name}`;
    pickButtons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(STRINGS[i] === current));
      b.classList.toggle('tuned', tuned.has(STRINGS[i].no));
    });
    mode.setAttribute('aria-pressed', String(auto));
  }
  function say(text: string, kind = ''): void {
    if (command.textContent !== text) command.textContent = text;
    command.className = `command ${kind}`;
  }
  function idle(): void {
    say(auto ? 'Zagraj dowolną strunę' : `Zagraj strunę ${current.no} (${current.name})`);
    hint.textContent = current.no === 6 && round === 1 ? 'To najgrubsza struna, na górze, gdy trzymasz gitarę.'
      : 'Graj raz na 2–3 sekundy i kręć powoli.';
    cents.textContent = '';
    gauge.classList.remove('on', 'good');
  }

  function finished(): void {
    tuned.add(current.no);
    frame.burst(name);
    pausedUntil = performance.now() + 1200;
    say('Dobrze!', 'good');
    show();
    if (auto) return;
    setTimeout(() => {
      if (stopped || auto) return;
      const next = STRINGS[STRINGS.indexOf(current) + 1];
      if (next) { select(next); return; }
      if (round === 1) {
        // Napięcie jednej struny zmienia pozostałe, dlatego drugie przejście.
        round = 2;
        tuned.clear();
        select(STRINGS[0]);
        hint.textContent = 'Jeszcze raz szybko wszystkie: strojenie jednej struny lekko rozstraja inne.';
      } else {
        say('Gitara nastrojona!', 'good');
        hint.textContent = 'Nowe struny nylonowe rozstrajają się przez kilka dni. To normalne.';
        pausedUntil = Infinity;
        round = 1;
      }
    }, 1200);
  }

  let stopped = false;
  const mic = new Microphone({
    onState: (problem) => {
      frame.setMic(!problem);
      if (problem) say(problem, 'bad');
      else idle();
    },
    onReading: ({ freq }, now) => {
      if (now < pausedUntil) return;
      if (freq === undefined) {
        goodSince = undefined;
        // Ostatni wynik zostaje chwilę na ekranie, żeby zdążyć go odczytać.
        if (heardAt && now - heardAt > 3500) { heardAt = 0; recent = []; idle(); }
        return;
      }
      if (auto) {
        const near = nearestString(freq);
        if (near !== current) { current = near; recent = []; goodSince = undefined; show(); }
      }
      if (heardAt && now - heardAt > 400) recent = [];
      heardAt = now;
      recent.push(tuningCents(freq, current.midi));
      if (recent.length > 7) recent.shift();
      if (recent.length < 3) return;
      const value = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      judge(value, now);
    },
  });

  function judge(value: number, now: number): void {
    gauge.classList.add('on');
    needle.style.transform = `translateX(${Math.max(-50, Math.min(50, value))}cqw)`;
    const rounded = Math.round(value);
    cents.textContent = `${rounded > 0 ? '+' : ''}${rounded} centów`;
    const good = Math.abs(value) <= GOOD;
    gauge.classList.toggle('good', good);
    if (!good) goodSince = undefined;
    if (good) {
      goodSince ??= now;
      say('Dobrze, trzymaj…', 'good');
      if (now - goodSince >= HOLD_MS) finished();
    } else if (value > DANGER) {
      say('Stop, poluzuj!', 'bad');
      hint.textContent = `Dźwięk jest dużo za wysoki. Sprawdź, czy to na pewno struna ${current.no}. Nie dokręcaj jej.`;
    } else if (value > 0) {
      say('Poluzuj', 'warn');
      hint.textContent = 'Zejdź trochę za nisko, a potem dokręć do celu: struna lepiej trzyma strój.';
    } else if (value < -300) {
      say('Dokręcaj powoli', 'warn');
      hint.textContent = `Dźwięk jest dużo za niski. Sprawdź, czy to na pewno struna ${current.no} i czy kręcisz zaznaczonym kluczem.`;
    } else {
      say('Dokręć', 'warn');
      hint.textContent = value < -50 ? 'Kręć powoli i sprawdzaj dźwięk co pół obrotu.' : 'Już blisko.';
    }
  }

  const listen = button('Posłuchaj dźwięku', () => {
    mic.playNote(stringByNo(current.no).midi);
    recent = [];
  });
  frame.body.append(el('div', 'two',
    el('div', 'column', head, picks),
    el('div', 'column center', name, gauge, cents, command, hint, el('div', 'row', listen, mode))));
  show();
  mic.start();
  return { root: frame.root, stop: () => { stopped = true; mic.stop(); frame.stop(); } };
}
