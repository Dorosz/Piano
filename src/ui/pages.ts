import { emulatorToggle } from '../emulator/dock';
import { flute, SYSTEM_NAMES } from '../flute/fingering';
import type { Profiles, Settings } from '../settings';
import { button, el, errorText } from './dom';
import { avatar } from './home';
import { icon } from './icons';
import type { Screen } from './screen';

function group(label: string, ...content: HTMLElement[]): HTMLElement {
  return el('section', 'field', el('h2', '', label), ...content);
}

function choice<T>(label: string, options: readonly (readonly [T, string])[], get: () => T, set: (value: T) => void): HTMLElement {
  const buttons = options.map(([value, text]) => button(text, () => { set(value); refresh(); }));
  const refresh = (): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
  const row = el('div', 'segmented', ...buttons);
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  refresh();
  return group(label, row);
}

function toggle(label: string, get: () => boolean, set: (value: boolean) => void): HTMLElement {
  const b = button(label, () => { set(!get()); b.setAttribute('aria-pressed', String(get())); });
  b.setAttribute('aria-pressed', String(get()));
  return b;
}

const page = (title: string, exit: () => void, ...content: HTMLElement[]): HTMLElement =>
  el('div', 'screen page', el('header', '', el('h1', '', title), button('Menu', exit)), ...content);

export interface SongActions {
  title(): string;
  isOwn(): boolean;
  useSample(): Promise<void>;
  pickFile(): Promise<void>;
  start(): Promise<void>;
  changed(): void;
  exit(): void;
}

/** Wybór utworu i sposobu grania. */
export function openSongPage(settings: Settings, actions: SongActions): Screen {
  const message = el('p', 'hint');
  const title = el('p', 'song-title');
  const run = (action: () => Promise<void>): void => {
    message.textContent = '';
    action().catch((e: unknown) => { message.textContent = errorText(e); }).finally(refresh);
  };
  const sample = button('Przykładowy', () => run(actions.useSample));
  const own = button('Wczytaj plik…', () => run(actions.pickFile));
  const refresh = (): void => {
    title.textContent = actions.title();
    sample.setAttribute('aria-pressed', String(!actions.isOwn()));
    own.setAttribute('aria-pressed', String(actions.isOwn()));
  };
  refresh();
  const set = <K extends keyof Settings>(key: K) => (value: Settings[K]): void => { settings[key] = value; actions.changed(); };
  const start = button('', () => run(actions.start), 'primary with-icon');
  start.append(icon('play'), 'Graj');
  return {
    root: page('Utwór', actions.exit,
      el('div', 'columns',
        el('div', 'column',
          group('Co gramy', title, el('div', 'segmented', sample, own)),
          choice('Którą ręką', [['R', 'Prawa'], ['L', 'Lewa'], ['both', 'Obie']] as const, () => settings.hand, set('hand')),
          choice('Tempo', [[50, '50%'], [75, '75%'], [100, '100%']] as const, () => settings.tempo, set('tempo'))),
        el('div', 'column',
          choice('Widok', [['falling', 'Spadające nuty'], ['sheet', 'Pięciolinia']] as const, () => settings.view, set('view')),
          group('Dodatki', el('div', 'segmented',
            toggle('Litery przy nutach', () => settings.noteNames, set('noteNames')),
            toggle('Punkty i serie', () => settings.game, set('game')))))),
      el('div', 'row bottom', message, start)),
    stop: () => {},
  };
}

/** Połączenie, brzmienie i reszta rzeczy, które ustawia się raz. */
export function openSettingsPage(settings: Settings, piano: { root: HTMLElement; refresh(): void }, changed: () => void, exit: () => void): Screen {
  const onScreen = emulatorToggle();
  return {
    root: page('Ustawienia', exit,
      el('div', 'columns',
        el('div', 'column', piano.root),
        el('div', 'column',
          group('Nie masz instrumentu pod ręką?', el('div', 'row', onScreen.root)),
          choice('Mój flet', SYSTEM_NAMES, () => flute.system, (value) => flute.set(value)),
          el('p', 'muted', 'Nie wiesz, jaki masz flet? Zobacz drugą kartę w „Poznaj flet”.'),
          group('Dla ciekawych', el('div', 'row', toggle('Diagnostyka', () => settings.debug, (value) => { settings.debug = value; changed(); })))))),
    noteOn: () => piano.refresh(),
    noteOff: () => piano.refresh(),
    stop: () => onScreen.stop(),
  };
}

/** Wybór osoby. `changed` wczytuje jej utwór i wraca na start. */
export function openPeoplePage(profiles: Profiles, changed: () => Promise<void>, exit: () => void): Screen {
  const { active, list } = profiles;
  // Kolejne dotknięcia czekają, aż wczyta się utwór wybranej osoby.
  let busy = false;
  const apply = (change: () => void): void => {
    if (busy) return;
    busy = true;
    change();
    void changed().finally(() => { busy = false; });
  };
  const askName = (question: string, current = ''): string => (prompt(question, current) ?? '').trim().slice(0, 24);
  const people = el('div', 'persons', ...list.map((profile) => {
    const b = button('', () => { if (profile === active) exit(); else apply(() => profiles.select(profile)); });
    b.append(avatar(profile.name), el('span', '', profile.name));
    b.setAttribute('aria-pressed', String(profile === active));
    return b;
  }));
  const add = button('', () => {
    const name = askName('Imię nowej osoby');
    if (name) apply(() => profiles.add(name));
  }, 'quiet');
  add.append(avatar('+'), el('span', '', 'Dodaj osobę'));
  people.append(add);
  const manage = el('div', 'row', button('Zmień imię', () => {
    const name = askName('Nowe imię', active.name);
    if (name) apply(() => profiles.rename(name));
  }, 'quiet'));
  if (list.length > 1) {
    manage.append(button('Usuń osobę', () => {
      if (confirm(`Usunąć profil „${active.name}” razem z ustawieniami i nagraniami?`)) apply(() => profiles.removeActive());
    }, 'quiet'));
  }
  return {
    root: page('Kto gra?', exit, people, el('div', 'row bottom', el('p', 'muted', 'Każda osoba ma własny utwór, postępy i nagrania.'), manage)),
    stop: () => {},
  };
}
