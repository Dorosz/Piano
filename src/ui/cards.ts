import type { Instrument } from '../settings';
import { button, el } from './dom';
import { screenFrame, type Screen } from './screen';

/** Działające zadanie. Klawisze i pedał dostają tylko karty pianina. */
export type Task = Partial<Pick<Screen, 'noteOn' | 'noteOff' | 'pedal' | 'releaseAll'>> & { stop?(): void };
export interface CardContext {
  /** Miejsce na rysunek; zadanie może go podmieniać. */
  drawing: HTMLElement;
  box: HTMLElement;
  frame: ReturnType<typeof screenFrame>;
  complete(at: Element): void;
}
export interface Card {
  title: string;
  text: string;
  draw(): Element;
  extra?: string;
  /** Bez zadania karta jest ukończona po przeczytaniu. */
  task?(ctx: CardContext): Task | void;
}

/** Karty do nauki: rysunek, krótki tekst i zadanie. @param done numery ukończonych kart tej osoby */
export function openDeck(title: string, instrument: Instrument, cards: Card[], done: number[], save: (done: number[]) => void, exit: () => void): Screen {
  const frame = screenFrame(title, exit, instrument);
  let index = Math.max(0, cards.findIndex((_, i) => !done.includes(i)));
  let task: Task | undefined;

  const mark = (): void => {
    if (!done.includes(index)) { done = [...done, index]; save(done); }
  };
  const complete = (at: Element): void => {
    mark();
    frame.burst(at);
    next.classList.add('primary');
    dots();
  };
  const go = (to: number): void => {
    if (to >= cards.length) { exit(); return; }
    index = to;
    show();
  };
  const back = button('← Wstecz', () => go(index - 1));
  const next = button('Dalej →', () => {
    if (!cards[index].task) mark();
    go(index + 1);
  });
  const progress = el('div', 'dots');
  const dots = (): void => {
    progress.replaceChildren(...cards.map((c, i) => {
      const b = button(done.includes(i) ? '✓' : String(i + 1), () => go(i));
      b.setAttribute('aria-label', `Karta ${i + 1}: ${c.title}`);
      b.setAttribute('aria-pressed', String(i === index));
      return b;
    }));
    // Przy wielu kartach numery się przewijają.
    const now = progress.children[index] as HTMLElement;
    progress.scrollLeft = now.offsetLeft - progress.offsetLeft - (progress.clientWidth - now.offsetWidth) / 2;
  };
  const content = el('div', 'two');
  frame.body.append(content, el('div', 'row nav', back, progress, next));

  function show(): void {
    task?.stop?.();
    const card = cards[index];
    const drawing = el('div', 'drawing', card.draw());
    const box = el('div', 'task');
    task = card.task?.({ drawing, box, frame, complete }) ?? undefined;
    frame.play(!!task);
    content.replaceChildren(drawing, el('div', 'column', el('h2', 'card-title', card.title), el('p', '', card.text), box,
      ...(card.extra ? [el('p', 'muted', card.extra)] : [])));
    back.disabled = index === 0;
    next.textContent = index === cards.length - 1 ? 'Zakończ' : 'Dalej →';
    next.classList.toggle('primary', !card.task || done.includes(index));
    dots();
  }

  show();
  return {
    root: frame.root,
    stop: () => { task?.stop?.(); frame.stop(); },
    noteOn: (midi, velocity) => task?.noteOn?.(midi, velocity),
    noteOff: (midi) => task?.noteOff?.(midi),
    pedal: (value) => task?.pedal?.(value),
    releaseAll: () => task?.releaseAll?.(),
  };
}

/** „Obejrzyj nazwy, a potem sprawdź się”: dotykanie części instrumentu na rysunku. */
export function findTask<P extends string>(options: {
  names: Record<P, string>; ask: P[]; done: string;
  draw(onPick: (part: P) => void): Element;
  /** Części, które wolno wziąć za szukaną. */
  accept?(picked: P, wanted: P): boolean;
}): NonNullable<Card['task']> {
  const { names, ask: parts, accept } = options;
  return ({ drawing, box, complete }) => {
    const question = el('p', 'command small', 'Obejrzyj nazwy, a potem sprawdź się.');
    const start = button('Sprawdź się', () => {
      let at = 0;
      const ask = (prefix = ''): void => { question.textContent = `${prefix}Dotknij: gdzie jest ${names[parts[at]]}?`; };
      drawing.replaceChildren(options.draw((part) => {
        if (at >= parts.length) return;
        if (part !== parts[at] && !accept?.(part, parts[at])) { question.textContent = `To ${names[part]}. Gdzie jest ${names[parts[at]]}?`; return; }
        at++;
        if (at < parts.length) ask('Dobrze! ');
        else { question.textContent = options.done; complete(question); }
      }));
      start.remove();
      ask();
    });
    box.append(question, start);
  };
}

/** Lista rzeczy do sprawdzenia przy instrumencie. */
export function checkTask(items: string[]): NonNullable<Card['task']> {
  return ({ box, complete }) => {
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
  };
}
