import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

// Czytnik PDF działa w tej samej karcie, bo plik otwarty z dysku nie może uruchomić osobnego wątku.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;

/** Znak na stronie: `x`, `y` to początek linii pisma, w punktach od lewego górnego rogu. */
export interface Glyph { text: string; x: number; y: number; width: number; size: number; font: string }
export interface Line { x1: number; y1: number; x2: number; y2: number }
/** `curves` to końce łuków, a `fills` prostokąty otaczające zamalowane kształty. */
export interface Page { width: number; height: number; glyphs: Glyph[]; lines: Line[]; curves: Line[]; fills: Line[] }

type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const point = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Wyjmuje z PDF znaki i kreski razem z ich położeniem. */
export async function readPdf(data: Uint8Array): Promise<Page[]> {
  const doc = await getDocument({ data, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const pages: Page[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const { fnArray, argsArray } = await page.getOperatorList();
      pages.push(trace(fnArray, argsArray, view.transform as Matrix, view.width, view.height));
    }
    return pages;
  } finally {
    void doc.loadingTask.destroy();
  }
}

interface PdfGlyph { unicode?: string; width?: number; isSpace?: boolean }
const STROKES = new Set<number>([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const FILLS = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);

function trace(ops: number[], args: unknown[], base: Matrix, width: number, height: number): Page {
  const out: Page = { width, height, glyphs: [], lines: [], curves: [], fills: [] };
  const start = { ctm: base, font: '', size: 0, charSpace: 0, wordSpace: 0, scale: 1, leading: 0, rise: 0 };
  let s = { ...start };
  const saved: (typeof s)[] = [];
  let text: Matrix = [1, 0, 0, 1, 0, 0], line = text;
  const move = (x: number, y: number): void => { text = line = times(line, [1, 0, 0, 1, x, y]); };

  ops.forEach((op, i) => {
    const a = args[i] as number[];
    switch (op) {
      case OPS.save: saved.push({ ...s }); break;
      case OPS.restore: s = saved.pop() ?? s; break;
      case OPS.transform: s.ctm = times(s.ctm, a as Matrix); break;
      case OPS.paintFormXObjectBegin: {
        saved.push({ ...s });
        const matrix = (args[i] as [Matrix | null])[0];
        if (matrix) s.ctm = times(s.ctm, matrix);
        break;
      }
      case OPS.paintFormXObjectEnd: s = saved.pop() ?? s; break;
      case OPS.beginText: text = line = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setFont: s.font = String(a[0]); s.size = a[1]; break;
      case OPS.setCharSpacing: s.charSpace = a[0]; break;
      case OPS.setWordSpacing: s.wordSpace = a[0]; break;
      case OPS.setHScale: s.scale = a[0] / 100; break;
      case OPS.setLeading: s.leading = -a[0]; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.leading = a[1]; move(a[0], a[1]); break;
      case OPS.nextLine: move(0, s.leading); break;
      case OPS.setTextMatrix: text = line = [...(args[i] as [ArrayLike<number>])[0] as unknown as number[]] as Matrix; break;
      case OPS.showText: {
        let x = 0;
        for (const g of (args[i] as [(PdfGlyph | number)[]])[0]) {
          if (typeof g === 'number') { x -= g / 1000 * s.size * s.scale; continue; }
          const m = times(s.ctm, text);
          const [px, py] = point(m, x, s.rise);
          const advance = ((g.width ?? 0) / 1000 * s.size + s.charSpace + (g.isSpace ? s.wordSpace : 0)) * s.scale;
          const stretch = Math.hypot(m[0], m[1]);
          out.glyphs.push({ text: g.unicode ?? '', x: px, y: py, width: advance * stretch, size: Math.abs(s.size) * Math.hypot(m[2], m[3]), font: s.font });
          x += advance;
        }
        text = times(text, [1, 0, 0, 1, x, 0]);
        break;
      }
      case OPS.constructPath: path(out, s.ctm, args[i] as [number, [ArrayLike<number> | null]]); break;
    }
  });
  return out;
}

/** Ścieżka w pdf.js to liczby: 0 x y – początek, 1 x y – odcinek, 2 (6 liczb) i 3 (4 liczby) – łuki, 4 – zamknięcie. */
function path(out: Page, m: Matrix, [paint, [data]]: [number, [ArrayLike<number> | null]]): void {
  if (!data) return;
  const stroke = STROKES.has(paint), fill = FILLS.has(paint);
  let from: [number, number] = [0, 0], first = from, curved = false;
  let box: Line | undefined;
  const reach = ([x, y]: [number, number]): void => {
    box = box ? { x1: Math.min(box.x1, x), y1: Math.min(box.y1, y), x2: Math.max(box.x2, x), y2: Math.max(box.y2, y) } : { x1: x, y1: y, x2: x, y2: y };
  };
  const draw = (to: [number, number]): void => {
    if (stroke) out.lines.push({ x1: from[0], y1: from[1], x2: to[0], y2: to[1] });
    reach(from); reach(to);
    from = to;
  };
  const finish = (): void => {
    if (box && curved) out.curves.push(box);
    else if (box && fill) out.fills.push(box);
    box = undefined; curved = false;
  };
  for (let i = 0; i < data.length;) {
    const op = data[i++];
    if (op === 0) { finish(); from = first = point(m, data[i], data[i + 1]); i += 2; }
    else if (op === 1) { draw(point(m, data[i], data[i + 1])); i += 2; }
    else if (op === 2 || op === 3) {
      const n = op === 2 ? 6 : 4;
      reach(from); from = point(m, data[i + n - 2], data[i + n - 1]); reach(from);
      curved = true; i += n;
    } else if (op === 4) draw(first);
    else break;
  }
  finish();
}
