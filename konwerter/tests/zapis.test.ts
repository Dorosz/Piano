import { expect, test } from 'vitest';
import { loadScore } from '../../src/score/loadScore';
import { arrange } from '../../src/notation/arrange';
import { toMusicXml } from '../../src/notation/musicxml';
import { findBeats } from '../../src/notation/rhythm';
import type { Heard } from '../../src/notation/types';

/** Zagrane „na żywo”: melodia ósemkami i bas co pół taktu, 90 uderzeń na minutę, lekko nierówno. */
function played(): Heard[] {
  const beat = 60 / 90;
  const notes: [beat: number, length: number, midi: number][] = [];
  for (let bar = 0; bar < 8; bar++) {
    [72, 74, 76, 77, 79, 77, 76, 74].forEach((m, i) => notes.push([bar * 4 + i / 2, 0.5, m]));
    notes.push([bar * 4, 2, [48, 45, 41, 43][bar % 4]], [bar * 4 + 2, 2, [52, 48, 45, 47][bar % 4]]);
  }
  return notes.map(([b, l, midi], i) => ({
    id: String(i), midi, time: 0.4 + b * beat + Math.sin(i * 7) * 0.02, duration: l * beat * 0.9, loudness: midi < 60 ? 0.7 : 0.6,
  })).sort((a, b) => a.time - b.time);
}

test('zapis wczytuje się w aplikacji z tymi samymi nutami, rytmem i rękami', () => {
  const heard = played();
  const beats = findBeats(heard);
  expect(Math.abs(beats.bpm - 90)).toBeLessThanOrEqual(2);
  const score = loadScore(toMusicXml(arrange(heard, beats, { level: 'full', meter: 4, barShift: 0 }), 'Próba <1> & 2', beats.bpm));
  expect(score.title).toBe('Próba <1> & 2');
  expect(score.notes).toHaveLength(heard.length);
  expect(score.notes.filter((n) => n.hand === 'R').map((n) => n.startBeat)).toEqual(Array.from({ length: 64 }, (_, i) => i / 2));
  expect(score.notes.filter((n) => n.hand === 'L').map((n) => [n.startBeat, n.durationBeats, n.midi]).slice(0, 3))
    .toEqual([[0, 2, 48], [2, 2, 52], [4, 2, 45]]);
});

test('nuta przez kreskę taktową zostaje jednym naciśnięciem', () => {
  const xml = toMusicXml({
    notes: [{ ids: [], slot: 5, length: 14, midi: 61, hand: 'R' }, { ids: [], slot: 0, length: 16, midi: 48, hand: 'L' }],
    fifths: -3, meter: 4, firstBeat: 0, transposed: 0,
  }, 'x', 80);
  expect(loadScore(xml).notes.find((n) => n.hand === 'R')).toMatchObject({ midi: 61, startBeat: 1.25, durationBeats: 3.5, name: 'Des' });
});

test('łatwa wersja: jedna nuta na rękę i białe klawisze', () => {
  const heard = played().map((n) => ({ ...n, midi: n.midi + 4 }));
  const a = arrange(heard, findBeats(heard), { level: 'easy', meter: 4, barShift: 0 });
  expect(a.transposed).toBe(-4);
  expect(a.notes.every((n) => [0, 2, 4, 5, 7, 9, 11].includes(n.midi % 12))).toBe(true);
  expect(new Set(a.notes.map((n) => `${n.hand}${n.slot}`)).size).toBe(a.notes.length);
  const left = a.notes.filter((n) => n.hand === 'L');
  expect(a.notes.some((n) => n.hand === 'R' && left.some((l) => l.midi >= n.midi && n.slot >= l.slot && n.slot < l.slot + l.length))).toBe(false);
});
