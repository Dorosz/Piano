import { emulatorToggle } from '../emulator/dock';
import { flute, SYSTEM_NAMES } from '../flute/fingering';
import type { Instrument, Profiles, Settings } from '../settings';
import { real } from '../views/real';
import { button, el, errorText } from './dom';
import { avatar, type Tile } from './home';
import { icon, type IconName } from './icons';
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
  title: string;
  /** Czy utwór ma słowa i akordy. */
  words: boolean;
  chords: boolean;
  start(): Promise<void>;
  changed(): void;
  exit(): void;
}

/** Sposób grania utworu. */
export function openSongPage(settings: Settings, actions: SongActions): Screen {
  const message = el('p', 'hint');
  const run = (action: () => Promise<void>): void => {
    message.textContent = '';
    action().catch((e: unknown) => { message.textContent = errorText(e); });
  };
  const set = <K extends keyof Settings>(key: K) => (value: Settings[K]): void => { settings[key] = value; actions.changed(); };
  const piano = settings.instrument === 'piano', guitar = settings.instrument === 'guitar';
  const start = button('', () => run(actions.start), 'primary with-icon');
  start.append(icon('play'), 'Graj');
  return {
    root: page(`Jak gramy: ${actions.title}`, actions.exit,
      el('div', 'columns',
        el('div', 'column',
          ...(piano ? [choice('Którą ręką', [['R', 'Prawa'], ['L', 'Lewa'], ['both', 'Obie']] as const, () => settings.hand, set('hand'))] : []),
          ...(guitar ? [choice('Co gra gitara', [['melody', 'Melodię'], ['strum', 'Uderzenia akordów'], ['chords', 'Akordy palcami']] as const, () => settings.guitarPart ?? 'melody', set('guitarPart'))] : []),
          choice('Tempo', [[50, '50%'], [75, '75%'], [100, '100%']] as const, () => settings.tempo, set('tempo'))),
        el('div', 'column',
          ...(piano ? [choice('Widok', [['falling', 'Spadające nuty'], ['sheet', 'Pięciolinia']] as const, () => settings.view, set('view'))] : []),
          ...(guitar ? [choice('Widok', [['falling', 'Struny'], ['sheet', 'Nuty z tabulaturą']] as const, () => settings.guitarView ?? 'falling', set('guitarView'))] : []),
          group('Dodatki', el('div', 'segmented',
            ...(piano ? [toggle('Litery przy nutach', () => settings.noteNames, set('noteNames'))] : []),
            ...(actions.words ? [toggle('Słowa', () => settings.lyrics !== false, set('lyrics'))] : []),
            toggle('Punkty i serie', () => settings.game, set('game')))),
          ...(guitar && !actions.chords ? [el('p', 'muted', 'Ten utwór nie ma akordów, więc gitara zagra tylko melodię.')] : []))),
      el('div', 'row bottom', message, start)),
    stop: () => {},
  };
}

/** Wybór ćwiczenia, gdy instrument ma ich kilka. */
export function openPracticePage(instrument: Instrument, open: (tile: Tile) => Promise<void>, exit: () => void): Screen {
  const message = el('p', 'hint');
  const items: [Tile, IconName, string, string][] = [
    ...(instrument === 'guitar' ? [['lessons', 'learn', 'Lekcje', 'Od pustych strun do piosenki z akordami'] as [Tile, IconName, string, string]] : []),
    ['warmup', 'warmup', 'Rozgrzewka', instrument === 'piano' ? 'Gamy i ćwiczenia na palce' : instrument === 'guitar' ? 'Pięć ćwiczeń na obie ręce' : instrument === 'kalimba' ? 'Ćwiczenia na oba kciuki' : 'Ćwiczenia na palce i język'],
    ['memory', 'memory', 'Dźwiękowe memory', 'Powtórz melodię ze słuchu'],
    ...(instrument === 'piano' ? [] : [(instrument === 'guitar' ? ['mic', 'mic', 'Test mikrofonu', 'Czy telefon słyszy gitarę'] : ['songs', 'songs', 'Pierwsze melodie', 'Dźwięk po dźwięku, z podpowiedzią']) as [Tile, IconName, string, string],
      ['recordings', 'recordings', 'Moje nagrania', 'Nagraj melodię i zamień na nuty'] as [Tile, IconName, string, string]]),
  ];
  return {
    root: page('Ćwiczenia', exit, el('div', 'tiles', ...items.map(([tile, picture, title, text]) => {
      const b = button('', () => { open(tile).catch((e: unknown) => { message.textContent = errorText(e); }); }, 'tile');
      b.append(icon(picture), el('strong', '', title), el('span', '', text));
      return b;
    })), message),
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
          choice('Wygląd instrumentów', [[false, 'Prosty'], [true, 'Realistyczny']] as const, () => !!settings.realistic, (value) => { settings.realistic = value; real.set(value); changed(); }),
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
