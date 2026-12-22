import { Recordings } from './recorder/recording';
import type { SoundId } from './piano/sounds';
import type { FluteSystem } from './flute/fingering';
import type { HandChoice } from './score/types';

export type ViewKind = 'falling' | 'sheet';

export type Instrument = 'piano' | 'guitar' | 'kalimba' | 'flute';

export interface Settings {
  instrument: Instrument;
  /** Ukończone karty „Poznaj…”. */
  pianoCards?: number[];
  guitarCards?: number[];
  kalimbaCards?: number[];
  fluteCards?: number[];
  /** System chwytów szkolnego fletu tej osoby. */
  fluteSystem?: FluteSystem;
  /** Brzmienie pianina w telefonie i w FP-30X; bez wyboru pianino gra tak, jak je ustawiono. */
  pianoSound?: SoundId;
  /** Najlepsze czasy rozgrzewek i melodii w sekundach. */
  times?: Record<string, number>;
  view: ViewKind;
  hand: HandChoice;
  /** Procent tempa z pliku. */
  tempo: 50 | 75 | 100;
  /** Litery przy nutach. */
  noteNames: boolean;
  /** Realistyczny wygląd instrumentów i światła. */
  realistic?: boolean;
  /** Słowa podczas grania; brak oznacza włączone. */
  lyrics?: boolean;
  /** Co gra gitara: melodię na tabulaturze czy akordy. */
  guitarPart?: 'melody' | 'chords' | 'strum';
  /** Struny czy nuty z tabulaturą. */
  guitarView?: ViewKind;
  /** Gwiazdki za lekcje gitary. */
  guitarStars?: Record<string, number>;
  /** Trudne takty w utworach, które ta osoba gra: klucz jak w `records`. */
  trouble?: Record<string, Record<number, number>>;
  /** Najdłuższa powtórzona melodia w memory: instrument i poziom. */
  memory?: Record<string, number>;
  /** Ulubione utwory tej osoby. */
  favorites?: string[];
  /** Zabawa: punkty, serie i mocniejsze efekty. */
  game: boolean;
  /** Najlepsze wyniki: „tytuł|ręka” → punkty. */
  records?: Record<string, number>;
  debug: boolean;
  /** Gra na instrumencie narysowanym na ekranie. */
  emulator?: boolean;
  /** Wybrany utwór z listy na telefonie; brak oznacza przykładowy. */
  songId?: string;
  /** Plik sprzed listy utworów. `main.ts` przenosi go na listę. */
  song?: { fileName: string; xml: string };
}

export interface Profile { id: string; name: string; settings: Settings }

const KEY = 'pianotrainer';
const DEFAULTS: Settings = { instrument: 'piano', view: 'falling', hand: 'R', tempo: 75, noteNames: false, game: false, debug: false };

const songKey = (id: string): string => `${KEY}.utwor.${id}`;

function read<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Brak miejsca: stara wartość byłaby myląca, a bez zapisu też da się grać.
    try { localStorage.removeItem(key); } catch { /* localStorage jest wyłączone */ }
  }
}

/** Osoby korzystające z aplikacji, bez limitu liczby. Każda ma własne ustawienia i wybrany utwór. */
export class Profiles {
  readonly list: Profile[];
  active: Profile;

  constructor() {
    const saved = read<{ activeId: string; list: Profile[] }>(KEY);
    this.list = (Array.isArray(saved?.list) ? saved.list : []).map((p) => ({
      id: p.id, name: p.name, settings: { ...DEFAULTS, ...p.settings, song: read<Settings['song']>(songKey(p.id)) },
    }));
    if (!this.list.length) this.list.push(this.create('Gracz 1'));
    this.active = this.list.find((p) => p.id === saved?.activeId) ?? this.list[0];
  }

  add(name: string): void {
    this.active = this.create(name);
    this.list.push(this.active);
    this.save();
  }

  select(profile: Profile): void {
    this.active = profile;
    this.save();
  }

  rename(name: string): void {
    this.active.name = name;
    this.save();
  }

  /** Usuwa aktywną osobę. Ostatniej nie można usunąć. */
  removeActive(): void {
    if (this.list.length < 2) return;
    const index = this.list.indexOf(this.active);
    this.list.splice(index, 1);
    write(songKey(this.active.id), undefined);
    Recordings.removeAll(this.active.id);
    this.active = this.list[Math.max(0, index - 1)];
    this.save();
  }

  save(): void {
    const list = this.list.map((p) => ({ ...p, settings: { ...p.settings, song: undefined } }));
    write(KEY, { activeId: this.active.id, list });
  }

  /** Plik jest już na liście utworów, więc stara kopia jest zbędna. */
  songMoved(profile: Profile, songId: string): void {
    profile.settings.songId = songId;
    profile.settings.song = undefined;
    this.save();
    write(songKey(profile.id), undefined);
  }

  private create(name: string): Profile {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return { id, name, settings: { ...DEFAULTS } };
  }
}
