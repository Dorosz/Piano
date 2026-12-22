import { emulatorToggle } from '../emulator/dock';
import type { Instrument, Profile, Settings } from '../settings';
import { button, el, errorText } from './dom';
import { icon, type IconName } from './icons';

export type Tile = 'cards' | 'warmup' | 'tuner' | 'mic' | 'songs' | 'duet' | 'recordings';
export type Page = 'song' | 'settings' | 'people';

export interface HomeActions {
  songTitle(): string;
  start(): Promise<void>;
  /** Ekran wybranego instrumentu. */
  openTile(tile: Tile): Promise<void>;
  openSongs(): Promise<void>;
  openPage(page: Page): void;
  pickInstrument(instrument: Instrument): void;
}

const INSTRUMENTS: [Instrument, string][] = [['piano', 'Pianino'], ['guitar', 'Gitara'], ['kalimba', 'Kalimba'], ['flute', 'Flet']];
const HANDS = { R: 'prawa ręka', L: 'lewa ręka', both: 'obie ręce' };

const cards = (done: number[] | undefined, all: number): string => done?.length ? `Karty: ${done.length} z ${all}` : `${all} krótkich kart`;

type TileInfo = [tile: Tile, icon: IconName, title: string, text: string];
const DUET: TileInfo = ['duet', 'duet', 'Wspólne granie', 'Od 2 do 4 telefonów'];

/** Każdy instrument ma jedną główną kartę i cztery kafelki w tych samych miejscach. */
function content(instrument: Instrument, s: Settings): { main?: TileInfo; action?: string; tiles: TileInfo[] } {
  if (instrument === 'guitar') {
    return {
      main: ['cards', 'learn', 'Poznaj gitarę', `Budowa, struny i pierwsze dźwięki. ${cards(s.guitarCards, 8)}.`], action: s.guitarCards?.length ? 'Ucz się dalej' : 'Zacznij',
      tiles: [['warmup', 'warmup', 'Rozgrzewka', 'Pięć ćwiczeń na obie ręce'], ['tuner', 'tuner', 'Nastrój', 'Który kluczek i w którą stronę'],
        ['mic', 'mic', 'Test mikrofonu', 'Czy telefon słyszy gitarę'], DUET],
    };
  }
  const learn = (title: string, done: number[] | undefined, all: number): TileInfo => ['cards', 'learn', title, cards(done, all)];
  if (instrument === 'kalimba') {
    return {
      main: ['songs', 'songs', 'Zagraj melodię', 'Znane melodie dźwięk po dźwięku, z cyframi na języczkach.'], action: 'Wybierz melodię',
      tiles: [learn('Poznaj kalimbę', s.kalimbaCards, 10), ['warmup', 'warmup', 'Rozgrzewka', 'Ćwiczenia na oba kciuki'], ['tuner', 'tuner', 'Nastrój', '17 języczków, od C do E'], DUET],
    };
  }
  if (instrument === 'flute') {
    return {
      main: ['songs', 'songs', 'Zagraj melodię', 'Sześć melodii z chwytami, od trzech dźwięków.'], action: 'Wybierz melodię',
      tiles: [learn('Poznaj flet', s.fluteCards, 12), ['warmup', 'warmup', 'Rozgrzewka', 'Ćwiczenia na palce i język'], ['tuner', 'tuner', 'Nastrój', 'Czy flet brzmi równo'], DUET],
    };
  }
  return {
    tiles: [learn('Poznaj pianino', s.pianoCards, 16), ['warmup', 'warmup', 'Rozgrzewka', 'Gamy i ćwiczenia na palce'], ['recordings', 'recordings', 'Moje nagrania', 'Nagraj i zamień na nuty'], DUET],
  };
}

/** Ekran startowy. @param pianoLine stan połączenia z pianinem, odświeżany na bieżąco */
export function createHome(profile: Profile, actions: HomeActions, pianoLine: HTMLElement): HTMLElement {
  const { settings } = profile, { instrument } = settings;
  const message = el('p', 'hint');
  const run = (action: () => Promise<void>): void => {
    message.textContent = '';
    action().catch((e: unknown) => { message.textContent = errorText(e); });
  };

  const person = button('', () => actions.openPage('people'), 'person');
  person.setAttribute('aria-label', `Kto gra: ${profile.name}. Zmień osobę`);
  person.append(avatar(profile.name), el('span', '', profile.name));
  const options = button('', () => actions.openPage('settings'), 'with-icon');
  options.append(icon('settings'), 'Ustawienia');

  const rail = el('nav', 'rail');
  rail.setAttribute('aria-label', 'Instrument');
  for (const [value, label] of INSTRUMENTS) {
    const b = button('', () => { if (value !== instrument) actions.pickInstrument(value); });
    b.append(icon(value), label);
    b.setAttribute('aria-pressed', String(value === instrument));
    rail.append(b);
  }

  const { main, action, tiles } = content(instrument, settings);
  const hero = el('section', 'hero', icon(instrument));
  if (main) {
    hero.append(el('h2', '', main[2]), el('p', 'muted', main[3]),
      el('div', 'row', button(action!, () => run(() => actions.openTile(main[0])), 'primary')));
  } else {
    const start = button('', () => run(actions.start), 'primary with-icon');
    start.append(icon('play'), 'Graj');
    const how = button('', () => actions.openPage('song'), 'how');
    how.append(el('span', '', `${HANDS[settings.hand]} · ${settings.tempo}% · ${settings.view === 'falling' ? 'spadające nuty' : 'pięciolinia'}`), el('b', '', 'Zmień'));
    hero.append(el('p', 'muted', 'Twój utwór'), el('h2', '', actions.songTitle()),
      el('div', 'row', start, button('Utwory', () => run(actions.openSongs))), how);
  }

  const grid = el('div', 'tiles', ...tiles.map(([tile, picture, title, text]) => {
    const b = button('', () => run(() => actions.openTile(tile)), 'tile');
    b.append(icon(picture), el('strong', '', title), el('span', '', text));
    return b;
  }));

  const toggle = emulatorToggle(instrument);
  let line: HTMLElement = el('p', 'status', 'Dźwięk z mikrofonu zostaje w telefonie.');
  if (instrument === 'piano') {
    line = button('', () => actions.openPage('settings'), 'status-line');
    line.append(pianoLine);
  }
  return el('div', 'home',
    el('header', '', el('h1', '', 'Doroszowe Melodie'), person, options),
    rail, hero, grid,
    el('footer', '', message, line, toggle.root));
}

export function avatar(name: string): HTMLElement {
  const node = el('b', 'avatar', [...name.trim()][0]?.toUpperCase() ?? '?');
  node.setAttribute('aria-hidden', 'true');
  return node;
}
