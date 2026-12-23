import type { Score } from '../score/types';
import type { Category } from './codec';

/** Wbudowane pieśni mają numery z tym początkiem, więc nie pomylą się z plikami z telefonu. */
export const BUILT_IN = 'bi:';
export const isBuiltIn = (id: string): boolean => id.startsWith(BUILT_IN);

export const CATEGORIES: Record<Category, string> = {
  koledy: 'Kolędy', adwent: 'Adwent', post: 'Wielki Post', wielkanoc: 'Wielkanoc', maryjne: 'Maryjne', piesni: 'Pieśni',
  dzieci: 'Dla dzieci', patriotyczne: 'Patriotyczne',
};

export interface CatalogEntry { id: string; title: string; category: Category; origin: string }

const data = () => import('./data').then((m) => m.SONGS);

export async function catalog(): Promise<CatalogEntry[]> {
  return (await data()).map(({ id, title, category, origin }) => ({ id: BUILT_IN + id, title, category, origin }))
    .sort((a, b) => a.title.localeCompare(b.title, 'pl'));
}

/** Składa pieśń: melodia dla prawej ręki, podstawy akordów dla lewej. */
export async function builtInSong(id: string): Promise<Score> {
  const song = (await data()).find((s) => BUILT_IN + s.id === id);
  if (!song) throw new Error('Nie ma tej pieśni w tej wersji aplikacji.');
  const [{ unpack }, { sheetXml }, { loadScore }] = await Promise.all([import('./codec'), import('../notation/sheet'), import('../score/loadScore')]);
  return loadScore(sheetXml(unpack(song), song.bpm, song.origin), song.title);
}
