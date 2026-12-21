import type { HandChoice } from './score/types';

export type ViewKind = 'falling' | 'sheet';

export interface Settings {
  view: ViewKind;
  hand: HandChoice;
  /** Procent tempa z pliku. */
  tempo: 50 | 75 | 100;
  /** Litery przy nutach. */
  noteNames: boolean;
  debug: boolean;
  /** Ostatnio wczytany własny plik jako MusicXML. */
  song?: { fileName: string; xml: string };
}

const KEY = 'pianotrainer';
const DEFAULTS: Settings = { view: 'falling', hand: 'R', tempo: 75, noteNames: false, debug: false };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Za duży plik albo brak miejsca: ustawienia zapamiętujemy bez utworu.
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...settings, song: undefined }));
    } catch { /* bez zapisu też da się grać */ }
  }
}
