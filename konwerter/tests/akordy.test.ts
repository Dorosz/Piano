import { expect, test } from 'vitest';
import { toMusicXml } from '../../src/notation/musicxml';
import { loadScore } from '../../src/score/loadScore';
import { accompany, chordName, guessNaming, parseChord, parseSong } from '../src/chords';
import { guitarShape } from '../../src/guitar/shapes';

const names = (text: string, naming?: 'pl' | 'en') => {
  const song = parseSong(text, { naming, meter: 4, beatsPerChord: 4 });
  return song.sequence.map((s) => `${chordName(s.chord, 'en')}:${s.beats}`).join(' ');
};

test('nazwy akordów po polsku i angielsku', () => {
  const read = (s: string, n: 'pl' | 'en') => { const c = parseChord(s, n); return c && chordName(c, 'en'); };
  expect(['a', 'h', 'B', 'fis', 'Es', 'As7', 'Asus4', 'e7', 'cis', 'G7', 'D/Fis', 'C7+', 'a-moll', 'am', 'b'].map((s) => read(s, 'pl')))
    .toEqual(['Am', 'Bm', 'Bb', 'F#m', 'Eb', 'Ab7', 'Asus4', 'Em7', 'C#m', 'G7', 'D/F#', 'Cmaj7', 'Am', 'Am', 'Bbm']);
  expect(['Am', 'Bm', 'B', 'Bb', 'F#m7', 'Cmaj7', 'Dsus4', 'G/B', 'Bdim', 'Eb', 'Cadd9'].map((s) => read(s, 'en')))
    .toEqual(['Am', 'Bm', 'B', 'Bb', 'F#m7', 'Cmaj7', 'Dsus4', 'G/B', 'Bdim', 'Eb', 'Cadd9']);
  expect(['Ala', 'do', 'Baby', 'Hej', 'i', 'Gdy', 'Dam', 'Ej'].map((s) => read(s, 'pl'))).toEqual(Array(8).fill(undefined));
  expect(chordName(parseChord('Bm7', 'en')!, 'pl')).toBe('h7');
});

test('akordy nad tekstem trafiają nad właściwe sylaby', () => {
  const song = parseSong('Zwrotka 1:\nC        G\nWlazł kotek na płotek\na        F      C\ni mruga, i mruga', { meter: 4, beatsPerChord: 2 });
  expect(song.lines[0]).toEqual({ heading: true, parts: [{ text: 'Zwrotka 1:' }] });
  expect(song.lines[1].parts.map((p) => p.text)).toEqual(['Wlazł kot', 'ek na płotek']);
  expect(song.sequence.map((s) => chordName(s.chord, 'pl')).join(' ')).toBe('C G a F C');
  expect(song.sequence.every((s) => s.beats === 2)).toBe(true);
});

test('akordy na końcu wiersza, w nawiasach i w taktach', () => {
  expect(names('Wlazł kotek na płotek    a d E a\ni mruga, i mruga\t\tF G C')).toBe('Am:4 Dm:4 E:4 Am:4 F:4 G:4 C:4');
  expect(names('{title: Kotek}\n[C]Wlazł ko[G7]tek\n[Refren]\n[Am]mruga')).toBe('C:4 G7:4 Am:4');
  expect(names('| C | G/B Am | F | % |')).toBe('C:4 G/B:2 Am:2 F:4 F:4');
  expect(names('a-F-C-G x2')).toBe('Am:4 F:4 C:4 G:4 Am:4 F:4 C:4 G:4');
  expect(names('| C C G C |')).toBe('C:1 C:1 G:1 C:1');
});

test('B czytane zależnie od sąsiednich akordów', () => {
  expect(['a h E', 'Am Bb F', 'F B C', 'E A B', 'C G Am F', 'C G a F'].map(guessNaming)).toEqual(['pl', 'en', 'pl', 'en', 'en', 'pl']);
});

test('plik do ćwiczeń: pełne takty, akordy pod ręką, bas w lewej', () => {
  const { sequence } = parseSong('C G Am F | C7 F | G | C', { meter: 4, beatsPerChord: 4 });
  for (const style of ['held', 'pulse', 'broken'] as const) {
    for (const meter of [3, 4] as const) {
      const seq = parseSong('| C | G Am | F | C7 F G |', { meter, beatsPerChord: meter }).sequence;
      const score = loadScore(toMusicXml(accompany(seq, 'pl', meter, style), 'Test', 90));
      expect(score.measureBeats).toEqual([0, 1, 2, 3].map((i) => i * meter));
      const right = score.notes.filter((n) => n.hand === 'R'), left = score.notes.filter((n) => n.hand === 'L');
      expect(Math.min(...right.map((n) => n.midi))).toBeGreaterThanOrEqual(55);
      expect(Math.max(...right.map((n) => n.midi))).toBeLessThanOrEqual(80);
      expect(Math.max(...left.map((n) => n.midi))).toBeLessThan(55);
      if (style === 'held') expect(new Set(right.filter((n) => n.startBeat === 0).map((n) => n.midi % 12))).toEqual(new Set([0, 4, 7]));
    }
  }
  expect(sequence.length).toBeGreaterThan(5);
});

test('każdy chwyt gitarowy gra tylko dźwięki akordu i ma podstawę', () => {
  const open = [4, 9, 2, 7, 11, 4];
  for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
    for (const kind of ['', 'm', '7', 'm7', 'maj7', '6', 'm6', '9', 'sus2', 'sus4', '7sus4', 'dim', 'dim7', 'm7b5', 'aug', '5', 'add9', 'm9', '13']) {
      const chord = parseChord(root + kind, 'en')!;
      const { shape, simplified } = guitarShape(chord);
      const played = shape.flatMap((f, i) => f < 0 ? [] : [(open[i] + f) % 12]);
      const allowed = chord.tones.map((t) => (chord.root + t) % 12);
      expect(played, root + kind).toContain(chord.root);
      if (!simplified) expect(played.filter((p) => !allowed.includes(p)), `${root}${kind} ${shape}`).toEqual([]);
      const frets = shape.filter((f) => f > 0);
      expect(Math.max(...frets) - Math.min(...frets), `${root}${kind} ${shape}`).toBeLessThanOrEqual(3);
    }
  }
});
