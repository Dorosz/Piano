import type { Settings } from '../settings';
import { button, el } from './dom';

export interface MenuActions {
  songTitle(): string;
  isOwnSong(): boolean;
  useSample(): Promise<void>;
  pickFile(): Promise<void>;
  start(): Promise<void>;
  changed(): void;
}

function choice<T>(label: string, options: [T, string][], get: () => T, set: (value: T) => void): HTMLElement {
  const row = el('div', 'segmented');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  const buttons = options.map(([value, text]) => button(text, () => { set(value); refresh(); }));
  const refresh = (): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
  row.append(...buttons);
  refresh();
  return el('div', 'field', el('h2', '', label), row);
}

export function createMenu(settings: Settings, actions: MenuActions, piano: HTMLElement): HTMLElement {
  const message = el('p', 'hint');
  const title = el('p', 'song-title');
  const sample = button('Przykładowy', () => run(actions.useSample));
  const own = button('Wczytaj plik…', () => run(actions.pickFile));
  const refreshSong = (): void => {
    title.textContent = actions.songTitle();
    sample.setAttribute('aria-pressed', String(!actions.isOwnSong()));
    own.setAttribute('aria-pressed', String(actions.isOwnSong()));
  };
  const run = (action: () => Promise<void>): void => {
    message.textContent = '';
    action()
      .catch((e: unknown) => { message.textContent = e instanceof Error ? e.message : String(e); })
      .finally(refreshSong);
  };
  const set = <K extends keyof Settings>(key: K) => (value: Settings[K]): void => {
    settings[key] = value;
    actions.changed();
  };
  refreshSong();

  const songField = el('div', 'field', el('h2', '', 'Utwór'), el('div', 'segmented', sample, own), title);
  const left = el('section', 'panel', songField,
    choice('Widok', [['falling', 'Spadające nuty'], ['sheet', 'Pięciolinia']], () => settings.view, set('view')),
    choice('Ręka', [['R', 'Prawa'], ['L', 'Lewa'], ['both', 'Obie']], () => settings.hand, set('hand')),
    choice('Tempo', [[50, '50%'], [75, '75%'], [100, '100%']], () => settings.tempo, set('tempo')));
  const debug = button('Diagnostyka', () => {
    set('debug')(!settings.debug);
    debug.setAttribute('aria-pressed', String(settings.debug));
  }, 'quiet');
  debug.setAttribute('aria-pressed', String(settings.debug));

  const right = el('div', 'panel', piano,
    choice('Litery przy nutach', [[false, 'Wyłączone'], [true, 'Włączone']], () => settings.noteNames, set('noteNames')),
    message,
    el('div', 'row end', debug, button('Graj', () => run(actions.start), 'primary')));
  return el('div', 'menu', el('div', 'menu-grid', el('h1', '', 'PianoTrainer'), left, right));
}
