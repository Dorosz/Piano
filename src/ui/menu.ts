import { flute, SYSTEM_NAMES } from '../flute/fingering';
import type { Profiles, Settings } from '../settings';
import { emulatorToggle } from '../emulator/dock';
import { button, el } from './dom';

export type Tile = 'cards' | 'warmup' | 'tuner' | 'mic' | 'songs' | 'duet';

export interface MenuActions {
  profileChanged(): Promise<void>;
  songTitle(): string;
  isOwnSong(): boolean;
  useSample(): Promise<void>;
  pickFile(): Promise<void>;
  start(): Promise<void>;
  /** Ekran wybranego instrumentu. */
  openTile(tile: Tile): Promise<void>;
  openRecordings(): Promise<void>;
  instrumentChanged(): void;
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

function toggle(label: string, get: () => boolean, set: (value: boolean) => void): HTMLElement {
  const b = button(label, () => { set(!get()); b.setAttribute('aria-pressed', String(get())); });
  b.setAttribute('aria-pressed', String(get()));
  return b;
}

/** Wybór osoby. Imiona przewijają się w bok, więc może ich być dowolnie dużo. */
function profileBar(profiles: Profiles, changed: () => Promise<void>): HTMLElement {
  const { active, list } = profiles;
  // Zmiana osoby wczytuje jej utwór; kolejne dotknięcia czekają na nowe menu.
  let busy = false;
  const apply = (change: () => void): void => {
    if (busy) return;
    busy = true;
    change();
    void changed().finally(() => { busy = false; });
  };
  const askName = (question: string, current = ''): string => (prompt(question, current) ?? '').trim().slice(0, 24);

  const names = el('div', 'people');
  names.setAttribute('role', 'group');
  names.setAttribute('aria-label', 'Kto gra');
  for (const profile of list) {
    const b = button(profile.name, () => { if (profile !== active) apply(() => profiles.select(profile)); });
    b.setAttribute('aria-pressed', String(profile === active));
    names.append(b);
    if (profile === active) requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  const bar = el('div', 'profile-bar', names,
    button('+ Osoba', () => {
      const name = askName('Imię nowej osoby');
      if (name) apply(() => profiles.add(name));
    }),
    button('Zmień imię', () => {
      const name = askName('Nowe imię', active.name);
      if (name) apply(() => profiles.rename(name));
    }, 'quiet'));
  if (list.length > 1) {
    bar.append(button('Usuń', () => {
      if (confirm(`Usunąć profil „${active.name}” razem z ustawieniami i nagraniami?`)) apply(() => profiles.removeActive());
    }, 'quiet'));
  }
  return bar;
}

/** Nagłówek wspólny dla wszystkich instrumentów: nazwa, wybór instrumentu i osoby. */
function menuHeader(profiles: Profiles, actions: MenuActions): HTMLElement {
  const { settings } = profiles.active;
  const pick = el('div', 'segmented instrument');
  pick.setAttribute('role', 'group');
  pick.setAttribute('aria-label', 'Instrument');
  for (const [value, label] of [['piano', 'Pianino'], ['guitar', 'Gitara'], ['kalimba', 'Kalimba'], ['flute', 'Flet']] as const) {
    const b = button(label, () => {
      if (settings.instrument === value) return;
      settings.instrument = value;
      actions.instrumentChanged();
    });
    b.setAttribute('aria-pressed', String(settings.instrument === value));
    pick.append(b);
  }
  return el('header', '', el('h1', '', 'Doroszowe Melodie'), pick, profileBar(profiles, actions.profileChanged));
}

export function createMenu(profiles: Profiles, actions: MenuActions, piano: HTMLElement): HTMLElement {
  return profiles.active.settings.instrument === 'piano' ? pianoMenu(profiles, actions, piano) : micMenu(profiles, actions);
}

function systemChoice(): HTMLElement {
  const buttons = SYSTEM_NAMES.map(([value, label]) => button(label, () => { flute.set(value); show(); }));
  const show = (): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(SYSTEM_NAMES[i][0] === flute.system)));
  show();
  return el('div', 'segmented', ...buttons);
}

/** Menu instrumentów, których słucha mikrofon. */
function micMenu(profiles: Profiles, actions: MenuActions): HTMLElement {
  const { settings } = profiles.active;
  const message = el('p', 'hint');
  const tile = (name: Tile, title: string, text: string): HTMLElement => {
    const b = button('', () => {
      message.textContent = '';
      actions.openTile(name).catch((e: unknown) => { message.textContent = e instanceof Error ? e.message : String(e); });
    }, 'tile');
    b.append(el('strong', '', title), el('span', '', text));
    return b;
  };
  const progress = (done: number[] | undefined, all: number): string => done?.length ? `Ukończone karty: ${done.length} z ${all}` : 'Ok. 5 minut';
  const { instrument } = settings;
  const tiles = instrument === 'guitar' ? [
    tile('cards', 'Poznaj gitarę', `Budowa, struny, trzymanie i pierwsze dźwięki. ${progress(settings.guitarCards, 8)}`),
    tile('warmup', 'Rozgrzewka', 'Pięć krótkich ćwiczeń na obie ręce.'),
    tile('tuner', 'Nastrój', 'Stroik pokaże, którym kluczem kręcić i w którą stronę.'),
    tile('mic', 'Test mikrofonu', '30 dźwięków: jak dobrze ten telefon słyszy gitarę.'),
  ] : instrument === 'kalimba' ? [
    tile('cards', 'Poznaj kalimbę', `Co to za instrument, jak trzymać i grać. ${progress(settings.kalimbaCards, 10)}`),
    tile('warmup', 'Rozgrzewka', 'Krótkie ćwiczenia na oba kciuki.'),
    tile('songs', 'Melodie', 'Znane melodie, dźwięk po dźwięku, z cyframi.'),
    tile('tuner', 'Nastrój', 'Stroik na 17 języczków, od C do E.'),
  ] : [
    tile('cards', 'Poznaj flet', `Budowa, dech, język i chwyty. ${progress(settings.fluteCards, 12)}`),
    tile('warmup', 'Rozgrzewka', 'Krótkie ćwiczenia na palce i język.'),
    tile('songs', 'Melodie', 'Sześć melodii z chwytami, od trzech dźwięków.'),
    tile('tuner', 'Nastrój', 'Czy flet brzmi równo z innymi.'),
  ];
  tiles.push(tile('duet', 'Wspólne granie', 'Kilka telefonów, różne instrumenty, jeden utwór.'));
  return el('div', 'menu', el('div', 'menu-grid', menuHeader(profiles, actions), el('div', 'tiles', ...tiles),
    ...(instrument === 'flute' ? [el('div', 'row between wide', el('p', 'muted', 'Mój flet. Nie wiesz, jaki? Zobacz drugą kartę w „Poznaj flet”.'), systemChoice())] : []),
    el('div', 'row between wide', el('p', 'muted', 'Nie masz instrumentu pod ręką? Zagraj na narysowanym.'), emulatorToggle(settings.instrument).root),
    el('p', 'muted wide', `${instrument === 'guitar' ? 'Lekcje i utwory na gitarę powstaną po teście mikrofonu. ' : ''}Dźwięk jest analizowany w telefonie: niczego nie nagrywamy ani nie wysyłamy.`),
    message));
}

function pianoMenu(profiles: Profiles, actions: MenuActions, piano: HTMLElement): HTMLElement {
  const { settings } = profiles.active;
  const message = el('p', 'hint');
  const title = el('p', 'song-title');
  const sample = button('Przykładowy', () => run(actions.useSample));
  const own = button('Wczytaj plik…', () => run(actions.pickFile));
  const recordings = button('Moje nagrania', () => run(actions.openRecordings));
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
    el('div', 'segmented learn', button('Poznaj pianino', () => run(() => actions.openTile('cards'))), button('Rozgrzewka', () => run(() => actions.openTile('warmup'))), recordings),
    el('div', 'segmented',
      toggle('Litery przy nutach', () => settings.noteNames, set('noteNames')),
      toggle('Punkty i serie', () => settings.game, set('game'))),
    message,
    el('div', 'row end', debug, button('Wspólne granie', () => run(() => actions.openTile('duet'))), button('Graj', () => run(actions.start), 'primary')));
  return el('div', 'menu', el('div', 'menu-grid',
    menuHeader(profiles, actions), left, right));
}
