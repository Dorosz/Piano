import type { Score } from '../score/types';
import type { Category } from './codec';

/** Wbudowane pieśni mają numery z tym początkiem, więc nie pomylą się z plikami z telefonu. */
export const BUILT_IN = 'bi:';
export const isBuiltIn = (id: string): boolean => id.startsWith(BUILT_IN);

export const CATEGORIES: Record<Category, string> = {
  koledy: 'Kolędy', adwent: 'Adwent', post: 'Wielki Post', wielkanoc: 'Wielkanoc', maryjne: 'Maryjne', piesni: 'Pieśni',
  dzieci: 'Dla dzieci', patriotyczne: 'Patriotyczne', klasyka: 'Klasyka',
};

export interface CatalogEntry { id: string; title: string; category: Category; origin: string; words: boolean; chords: boolean }

const songs = async () => { const [{ SONGS }, { THEMES }] = await Promise.all([import('./data'), import('./classics')]); return [...SONGS, ...THEMES]; };
const pieces = () => import('./classics').then((m) => m.PIECES);

export async function catalog(): Promise<CatalogEntry[]> {
  return [
    ...(await songs()).map((s) => ({ ...s, words: s.words.length > 0, chords: true })),
    ...(await pieces()).map((p) => ({ ...p, words: false, chords: false })),
  ].map(({ id, title, category, origin, words, chords }) => ({ id: BUILT_IN + id, title, category, origin, words, chords }))
    .sort((a, b) => a.title.localeCompare(b.title, 'pl'));
}

/** Składa utwór. Pieśń to melodia dla prawej ręki i podstawy akordów dla lewej, a klasyka ma pełny zapis na dwie ręce. */
export async function builtInSong(id: string): Promise<Score> {
  const { loadScore } = await import('../score/loadScore');
  const piece = (await pieces()).find((p) => BUILT_IN + p.id === id);
  if (piece) return loadScore((await import('./piece')).pieceXml(piece), piece.title);
  const song = (await songs()).find((s) => BUILT_IN + s.id === id);
  if (!song) throw new Error('Nie ma tego utworu w tej wersji aplikacji.');
  const [{ unpack }, { sheetXml }] = await Promise.all([import('./codec'), import('../notation/sheet')]);
  return loadScore(sheetXml(unpack(song), song.bpm, song.origin), song.title);
}
