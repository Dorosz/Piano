import type { Score } from '../score/types';
import { songLines, type SongLine } from '../score/text';
import { el } from './dom';

/** Pasek ze słowami: bieżący wers z podświetloną sylabą i początek następnego. */
export function lyricsBar(score: Score): { root: HTMLElement; show(beat: number): void } | undefined {
  const lines = score.words ? songLines(score).filter((l) => l.pieces.some((p) => p.text)) : [];
  if (!lines.length) return undefined;
  const root = el('div', 'lyrics');
  let shown = -1, syllables: { beat: number; node: HTMLElement }[] = [], lit: HTMLElement | undefined;
  const line = (l: SongLine): HTMLElement[] => l.pieces.filter((p) => p.text).map((p) => el('span', '', p.text + (p.joined ? '' : ' ')));
  return {
    root,
    show(beat) {
      let i = lines.findIndex((l) => beat < l.end - 0.01);
      if (i < 0) i = lines.length - 1;
      if (i !== shown) {
        shown = i;
        const now = line(lines[i]);
        syllables = lines[i].pieces.filter((p) => p.text).map((p, k) => ({ beat: p.beat, node: now[k] }));
        root.replaceChildren(el('b', '', ...now), ...(lines[i + 1] ? [el('i', '', ...line(lines[i + 1]))] : []));
        lit = undefined;
      }
      const current = syllables.filter((s) => s.beat <= beat + 0.05).at(-1)?.node;
      if (current === lit) return;
      lit?.classList.remove('now');
      current?.classList.add('now');
      lit = current;
    },
  };
}
