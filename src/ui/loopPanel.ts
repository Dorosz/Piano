import { button, el } from './dom';

/** Wybór taktów do powtarzania. Takty liczymy od 1, tak jak w nutach. */
export function loopPanel(count: number, from: number, to: number, active: boolean,
  actions: { start(from: number, to: number): void; off(): void; close(): void }): HTMLElement {
  const stepper = (label: string, get: () => number, change: (by: number) => void): HTMLElement => {
    const value = el('b');
    const show = (): void => { value.textContent = String(get() + 1); };
    refresh.push(show);
    return el('div', 'stepper', el('span', '', label),
      button('−', () => { change(-1); refresh.forEach((f) => f()); }), value,
      button('+', () => { change(1); refresh.forEach((f) => f()); }));
  };
  const refresh: (() => void)[] = [];
  const panel = el('div', 'overlay loop-panel', el('p', 'done', 'Powtarzaj fragment'),
    el('div', 'row',
      stepper('Od taktu', () => from, (by) => { from = Math.min(count - 1, Math.max(0, from + by)); to = Math.max(from, to); }),
      stepper('do taktu', () => to, (by) => { to = Math.min(count - 1, Math.max(0, to + by)); from = Math.min(from, to); })),
    el('div', 'row', button('Powtarzaj', () => actions.start(from, to), 'primary'),
      ...(active ? [button('Wyłącz powtarzanie', actions.off)] : []), button('Anuluj', actions.close)));
  refresh.forEach((f) => f());
  return panel;
}
