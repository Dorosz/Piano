// @vitest-environment node
import { expect, test } from 'vitest';
import { filled } from '../../src/notation/sheet';
import { readPdf, type Glyph, type Line, type Page } from '../src/pdf';
import { readSheet } from '../src/readSheet';

const GAP = 5, TOP = 100, BOTTOM = 120;
/** Główka na danym stopniu, liczonym od E na dolnej linii. */
const y = (step: number): number => BOTTOM - step * GAP / 2;

function page(extra: { glyphs?: Glyph[]; lines?: Line[]; fills?: Line[] }): Page {
  const music = (text: string, x: number, at: number, width = 6): Glyph => ({ text, x, y: at, width, size: 20, font: 'nuty' });
  return {
    width: 420, height: 600, curves: [], fills: extra.fills ?? [],
    lines: [
      ...[0, 1, 2, 3, 4].map((i) => ({ x1: 30, x2: 390, y1: TOP + i * GAP, y2: TOP + i * GAP })),
      ...[180, 390].map((x) => ({ x1: x, x2: x, y1: TOP, y2: BOTTOM })),
      ...(extra.lines ?? []),
    ],
    glyphs: [
      { text: 'Próba', x: 180, y: 40, width: 50, size: 18, font: 'tytul' },
      music('&', 34, 115, 14), music('#', 52, y(8), 4), music('3', 64, 110, 7), music('4', 64, 120, 7),
      // F przy kluczu z krzyżykiem to Fis; dalej kropka, chorągiewka i pauza.
      music('œ', 80, y(1)), music('.', 88, y(1), 2), music('œ', 100, y(2)), music('j', 105, y(7)), music('˙', 120, y(3)),
      ...(extra.glyphs ?? []),
    ],
  };
}

test('czyta wysokość, rytm, metrum, akordy i sylaby', () => {
  const { sheet, doubts } = readSheet([page({
    // Dwie ósemki pod belką, potem ćwierćnuta z krzyżykiem i pauza.
    glyphs: [
      ...([[200, 4], [230, 5]] as const).map(([x, s]) => ({ text: 'œ', x, y: y(s), width: 6, size: 20, font: 'nuty' })),
      { text: '#', x: 262, y: y(5), width: 4, size: 20, font: 'nuty' },
      { text: 'œ', x: 270, y: y(5), width: 6, size: 20, font: 'nuty' },
      { text: 'Œ', x: 320, y: 110, width: 6, size: 20, font: 'nuty' },
      { text: 'G', x: 79, y: 90, width: 6, size: 9, font: 'akord' }, { text: 'a', x: 199, y: 90, width: 5, size: 9, font: 'akord' }, { text: '7', x: 204, y: 90, width: 4, size: 8, font: 'akord' },
      ...[['La', 78, 10], ['-', 92, 4], ['la', 99, 9], ['ha', 118, 10]].map(([text, x, width]) => ({ text, x, y: 140, width, size: 12, font: 'slowa' }) as Glyph),
    ],
    lines: [
      { x1: 205.8, x2: 205.8, y1: y(4), y2: 92 }, { x1: 235.8, x2: 235.8, y1: y(5), y2: 92 },
      ...[0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1].map((d) => ({ x1: 205.8, x2: 235.8, y1: 92 + d, y2: 92 + d })),
    ],
  })]);
  expect(sheet).toMatchObject({ title: 'Próba', fifths: 1 });
  expect(sheet.bars.map((b) => [b.meter, filled(b)])).toEqual([[[3, 4], 4], [[3, 4], 3]]);
  expect(doubts).toEqual([1]);
  expect(sheet.bars[0].notes.map((n) => [n.midi, n.value, n.dots, n.words?.[0]])).toEqual([[66, 1, 1, 'La-'], [67, 0.5, 0, 'la'], [69, 2, 0, 'ha']]);
  expect(sheet.bars[1].notes.map((n) => [n.midi, n.value])).toEqual([[71, 0.5], [72, 0.5], [73, 1], [undefined, 1]]);
  expect(sheet.bars.map((b) => b.chords)).toEqual([[{ beat: 0, name: 'G' }], [{ beat: 0, name: 'a7' }]]);
  expect(sheet.lines[0].texts).toEqual(['Lala ha']);
});

test('wyjmuje z pliku PDF znaki i kreski z ich położeniem', async () => {
  const content = 'q 2 0 0 2 10 20 cm BT /F1 9 Tf 5 7 Td (A) Tj ET 0 0 m 30 0 l S Q';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pdf = `%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join('')}trailer << /Root 1 0 R /Size 6 >>\n%%EOF`;
  const [p] = await readPdf(new TextEncoder().encode(pdf));
  expect(p.glyphs).toHaveLength(1);
  expect(p.glyphs[0]).toMatchObject({ text: 'A', x: 20, y: 66, size: 18 });
  expect(p.lines).toEqual([{ x1: 10, y1: 80, x2: 70, y2: 80 }]);
  expect(() => readSheet([p])).toThrow('Nie widzę');
});
