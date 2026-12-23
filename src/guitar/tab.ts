import type { PartNote } from '../duet/parts';
import { barLength, chordName, sheetXml, type SheetBar, type SheetNote } from '../notation/sheet';
import type { Score } from '../score/types';

const LENGTHS: [length: number, value: number, dots: number, triplet?: boolean][] = [
  [4, 4, 0], [3, 2, 1], [2, 2, 0], [1.5, 1, 1], [1, 1, 0], [0.75, 0.5, 1], [2 / 3, 1, 0, true], [0.5, 0.5, 0], [1 / 3, 0.5, 0, true], [0.25, 0.25, 0],
];

/** Długość jako kolejne nuty połączone łukiem. */
function split(length: number): SheetNote[] {
  const out: SheetNote[] = [];
  while (length > 0.02) {
    const exact = LENGTHS.find(([l]) => Math.abs(l - length) < 0.02) ?? LENGTHS.find(([l, , , triplet]) => !triplet && l < length);
    if (!exact) throw new Error('Rytmu tego utworu nie da się zapisać w ten sposób.');
    out.push({ value: exact[1], dots: exact[2], ...(exact[3] ? { triplet: true } : {}) });
    length -= exact[0];
  }
  return out;
}

/** Nuty z tabulaturą pod spodem dla utworu ułożonego na gitarę. */
export const tabXml = (score: Score, notes: PartNote[], shift: number): string => lineXml(score, notes, shift, { tab: true });

export interface LineOptions {
  /** Pod nutami jest tabulatura gitary. */
  tab?: boolean;
  /** Tyle wierszy pod nutami zostaje na znaki instrumentu, a w wierszu jest numer MIDI dźwięku. */
  marks?: number;
  /** O ile półtonów zapis różni się od brzmienia. */
  written?: number;
}

/**
 * Jedna melodia na pięciolinii dla utworu ułożonego na instrument. Powtórki są już rozwinięte.
 * @param shift o ile półtonów utwór jest przeniesiony względem pliku
 */
export function lineXml(score: Score, notes: PartNote[], shift: number, { tab = false, marks = 0, written = 0 }: LineOptions): string {
  const doc = new DOMParser().parseFromString(score.xml, 'application/xml');
  const meters = [...doc.querySelectorAll('time')].map((t): [number, number] => [Number(t.querySelector('beats')?.textContent), Number(t.querySelector('beat-type')?.textContent)]).filter(([a, b]) => a > 0 && b > 0);
  const main = meters[0] ?? [4, 4];
  const starts = score.measureBeats, end = Math.max(...notes.map((n) => n.startBeat + n.durationBeats));
  const words = new Map((score.words ?? []).map((w) => [Math.round(w.beat * 48), w.texts[0]]));
  const bars = starts.map((from, i): SheetBar => {
    const to = starts[i + 1] ?? Math.max(end, from + barLength(main)), length = to - from;
    const meter = meters.find((m) => Math.abs(barLength(m) - length) < 0.02)
      ?? (length < barLength(main) ? main : Number.isInteger(length) ? [length, 4] as [number, number] : [Math.round(length * 2), 8] as [number, number]);
    const list: SheetNote[] = [];
    let at = from;
    for (const n of notes) {
      const a = Math.max(n.startBeat, at), b = Math.min(n.startBeat + n.durationBeats, to);
      if (b - a < 0.02) continue;
      list.push(...split(a - at));
      const first = n.startBeat >= from - 0.02, word = first ? words.get(Math.round(n.startBeat * 48)) : undefined;
      const texts = [...Array<string>(marks).fill(first ? String(n.midi) : ''), word ?? ''];
      const parts = split(b - a), goesOn = n.startBeat + n.durationBeats > to + 0.02;
      list.push(...parts.map((p, k): SheetNote => ({
        ...p, midi: n.midi + written, ...(tab ? { tab: { string: n.lane! + 1, fret: Number(n.label) } } : {}), tie: k < parts.length - 1 || goesOn, ...(texts.some(Boolean) && !k ? { words: texts } : {}),
      })));
      at = b;
    }
    list.push(...split(to - at));
    return {
      meter, notes: list,
      chords: (score.chords ?? []).filter((c) => c.beat >= from - 0.02 && c.beat < to - 0.02).map((c) => ({ beat: c.beat - from, name: chordName({ root: c.root, minor: c.minor, suffix: c.seven ? '7' : '' }) })),
    };
  });
  const fifths = Number(doc.querySelector('key > fifths')?.textContent ?? 0) + shift * 7;
  return sheetXml({ title: score.title, fifths: ((fifths + 5) % 12 + 12) % 12 - 5, bars, lines: [], verses: [] }, score.bpm, composer(doc), tab ? 'tab' : false);
}

const composer = (doc: Document): string => doc.querySelector('creator')?.textContent?.trim() ?? '';
