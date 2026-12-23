import { emulatorToggle } from '../emulator/dock';
import type { Instrument, Profile, Settings } from '../settings';
import { button, el, errorText } from './dom';
import { icon, type IconName } from './icons';
import { desktop } from '../desktop';

export type Tile = 'cards' | 'warmup' | 'tuner' | 'mic' | 'songs' | 'duet' | 'recordings' | 'practice' | 'memory' | 'lessons';
export type Page = 'song' | 'settings' | 'people';

export interface HomeActions {
  song(): { title: string; words: boolean };
  start(): Promise<void>;
  /** Nuty, tekst i akordy bez grania. */
  openPreview(): Promise<void>;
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

/** Obok karty z utworem każdy instrument ma cztery kafelki w tych samych miejscach. */
function content(instrument: Instrument, s: Settings): TileInfo[] {
  const learn = (title: string, done: number[] | undefined, all: number): TileInfo => ['cards', 'learn', title, cards(done, all)];
  if (instrument === 'guitar') {
    return [learn('Poznaj gitarę', s.guitarCards, 8), ['practice', 'warmup', 'Ćwiczenia', 'Lekcje, rozgrzewka, memory'], ['tuner', 'tuner', 'Nastrój', 'Który kluczek i w którą stronę'], DUET];
  }
  if (instrument === 'kalimba') {
    return [learn('Poznaj kalimbę', s.kalimbaCards, 10), ['practice', 'warmup', 'Ćwiczenia', 'Rozgrzewka, memory, melodie'], ['tuner', 'tuner', 'Nastrój', '17 języczków, od C do E'], DUET];
  }
  if (instrument === 'flute') {
    return [learn('Poznaj flet', s.fluteCards, 12), ['practice', 'warmup', 'Ćwiczenia', 'Rozgrzewka, memory, melodie'], ['tuner', 'tuner', 'Nastrój', 'Czy flet brzmi równo'], DUET];
  }
  return [learn('Poznaj pianino', s.pianoCards, 25), ['practice', 'warmup', 'Ćwiczenia', 'Rozgrzewka i dźwiękowe memory'], ['recordings', 'recordings', 'Moje nagrania', 'Nagraj i zamień na nuty'], DUET];
}

/** Jednym zdaniem, jak zagramy utwór. */
function how(s: Settings): string {
  const text: string[] = [];
  const own = s.instrument === 'piano' ? [HANDS[s.hand], `${s.tempo}%`, s.view === 'falling' ? 'spadające nuty' : 'pięciolinia']
    : s.instrument === 'guitar' ? [{ melody: 'melodia', strum: 'uderzenia akordów', chords: 'akordy palcami' }[s.guitarPart ?? 'melody'], `tempo ${s.tempo}%`] : [`tempo ${s.tempo}%`];
  return [...own, ...text].join(' · ');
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

  const song = actions.song();
  const start = button('', () => run(actions.start), 'primary with-icon');
  start.append(icon('play'), 'Graj');
  const change = button('', () => actions.openPage('song'), 'how');
  change.append(el('span', '', how(settings)), el('b', '', 'Zmień'));
  const hero = el('section', 'hero', icon(instrument), el('p', 'muted', 'Twój utwór'), el('h2', '', song.title),
    el('div', 'row', start), el('div', 'row', button('Utwory', () => run(actions.openSongs)), button('Podgląd', () => run(actions.openPreview))), change);

  const grid = el('div', 'tiles', ...content(instrument, settings).map(([tile, picture, title, text]) => {
    const b = button('', () => run(() => actions.openTile(tile)), 'tile');
    b.append(icon(picture), el('strong', '', title), el('span', '', text));
    return b;
  }));

  const toggle = emulatorToggle(instrument);
  let line: HTMLElement = el('p', 'status', `Dźwięk z mikrofonu zostaje w ${desktop ? 'komputerze' : 'telefonie'}.`);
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
