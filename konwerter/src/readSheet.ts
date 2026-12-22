import { barLength, filled, lengthOf, parseChord, type Sheet, type SheetBar, type SheetLine, type SheetNote } from '../../src/notation/sheet';
import type { Glyph, Line, Page } from './pdf';

export interface Reading { sheet: Sheet; /** Takty (od 1), w których suma nut nie zgadza się z metrum. */ doubts: number[] }

// Znaki w czcionkach nutowych Finale i Sibeliusa (Maestro, Petrucci, Opus) oraz w standardzie SMuFL (MuseScore).
const HEADS: Record<string, number> = { 'œ': 1, '˙': 2, 'w': 4, '\uE0A4': 1, '\uE0A3': 2, '\uE0A2': 4 };
const RESTS: Record<string, number> = { 'Œ': 1, '‰': 0.5, 'Ó': 2, '∑': 4, '≈': 0.25, '\uE4E5': 1, '\uE4E6': 0.5, '\uE4E4': 2, '\uE4E3': 4, '\uE4E7': 0.25 };
const FLAGS: Record<string, number> = { j: 1, J: 1, r: 2, R: 2, '\uE240': 1, '\uE241': 1, '\uE242': 2, '\uE243': 2 };
const ACCIDENTALS: Record<string, number> = { '#': 1, b: -1, n: 0, '\uE262': 1, '\uE260': -1, '\uE261': 0 };
const CLEFS = '&\uE050', COMMON = 'c\uE08A', CUT = 'C\uE08B', DOTS = '.\uE1E7\uE044';
const digit = (t: string): number | undefined => /^\d$/.test(t) ? Number(t) : t >= '\uE080' && t <= '\uE089' ? t.charCodeAt(0) - 0xE080 : undefined;
/** Od E na dolnej linii: C D E F G A H w półtonach. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];

interface Staff { left: number; right: number; top: number; bottom: number; gap: number }
interface Head { x: number; y: number; width: number; note: SheetNote; step?: number }
interface Band { x1: number; x2: number; y1: number; y2: number; thick: number }

/** Odczytuje melodię, akordy i słowa z PDF, w którym nuty są zapisane znakami, a nie zdjęciem. */
export function readSheet(pages: Page[]): Reading {
  const bars: SheetBar[] = [], lines: SheetLine[] = [], verses: string[] = [];
  let title = '', timed = false, fifths = 0, meter: [number, number] = [4, 4], open: SheetBar | undefined, voices = 0;

  for (const page of pages) {
    const staves = findStaves(page.lines);
    const clef = page.glyphs.find((g) => CLEFS.includes(g.text) && staves.some((s) => within(g, s)));
    if (!clef) { if (bars.length) verses.push(...stanzas(page.glyphs)); continue; }
    const music = page.glyphs.filter((g) => g.font === clef.font && g.size > clef.size * 0.8);
    const words = page.glyphs.filter((g) => g.font !== clef.font && g.text.trim());
    const slurs = [...page.curves, ...page.fills].filter((c) => c.x2 - c.x1 > 6 && c.y2 - c.y1 < 25);
    const upright = bands(page.lines.filter((l) => Math.abs(l.x1 - l.x2) < 0.3), true);
    const flat = bands(page.lines.filter((l) => Math.abs(l.x1 - l.x2) > 3), false);
    const heading = textRows(words.filter((g) => g.y < staves[0].top - 12));
    title ||= heading.sort((a, b) => b.size - a.size)[0]?.text ?? '';

    staves.forEach((staff, n) => {
      const { gap, top, bottom } = staff;
      const next = staves[n + 1];
      const near = music.filter((g) => g.y > top - gap * 5 && g.y < bottom + gap * 5).sort((a, b) => a.x - b.x);
      const stepOf = (y: number): number => Math.round((bottom - y) / (gap / 2));
      const walls = barlines(upright, staff, near);

      const heads: Head[] = [];
      for (const g of near) {
        const value = HEADS[g.text] ?? RESTS[g.text];
        if (value === undefined) continue;
        const note: SheetNote = { value, dots: 0 };
        const head: Head = { x: g.x, y: g.y, width: g.width, note };
        if (g.text in HEADS) {
          head.step = stepOf(g.y);
          if (value === 1) {
            const flag = near.find((f) => f.text in FLAGS && f.x > g.x - 2 && f.x < g.x + g.width + 1.5 && Math.abs(f.y - g.y) < gap * 5);
            note.value = 0.5 ** (flag ? FLAGS[flag.text] : beamsOf(head, upright, flat, gap));
          }
        }
        note.dots = near.filter((d) => DOTS.includes(d.text) && d.x > g.x + g.width - 1 && d.x < g.x + g.width + gap * 1.6 && Math.abs(d.y - g.y) < gap * 0.8
          && !near.some((e) => e !== d && DOTS.includes(e.text) && Math.abs(e.x - d.x) < 1 && Math.abs(e.y - d.y) > gap * 0.7 && Math.abs(e.y - d.y) < gap * 1.3)).length;
        const twin = heads.at(-1);
        // Dwie główki jedna nad drugą: melodią jest górna.
        if (twin?.step !== undefined && head.step !== undefined && Math.abs(twin.x - g.x) < g.width * 0.7) {
          if (head.step > twin.step) heads[heads.length - 1] = head;
          continue;
        }
        heads.push(head);
      }
      const first = heads[0]?.x ?? staff.right;

      const key = near.filter((g) => g.text in ACCIDENTALS && g.x > clef.x && g.x < first - gap * 3.4)
        .filter((g, i, all) => i === 0 ? g.x < clef.x + gap * 6 : g.x - all[i - 1].x < gap * 2);
      if (n === 0 && !bars.length) fifths = key.reduce((sum, g) => sum + ACCIDENTALS[g.text], 0);
      const signs = near.filter((g) => g.text in ACCIDENTALS && !key.includes(g));
      const inKey = signature(fifths);

      for (const [i, h] of heads.entries()) {
        if (h.step === undefined) continue;
        const wall = Math.max(staff.left, ...walls.filter((w) => w.x < h.x).map((w) => w.x));
        const sign = signs.filter((s) => s.x > wall - 1 && s.x < h.x && stepOf(s.y) === h.step).at(-1);
        const letter = (h.step + 2 + 700) % 7, octave = Math.floor((h.step + 2) / 7);
        h.note.midi = 60 + octave * 12 + WHITE[letter] + (sign ? ACCIDENTALS[sign.text] : inKey[letter]);
        const after = heads[i + 1];
        if (after?.step === h.step && slurs.some((c) => near2(c.x1, h.x + h.width / 2, gap * 1.8) && near2(c.x2, after.x + after.width / 2, gap * 1.8)
          && c.y1 < h.y + gap * 3 && c.y2 > h.y - gap * 3)) h.note.tie = true;
      }
      for (const three of page.glyphs.filter((g) => digit(g.text) === 3 && g.size < clef.size * 0.75 && g.y > top - gap * 6 && g.y < bottom + gap * 5
        && (g.y < top || g.y > bottom))) markTriplet(three, heads, flat, gap);

      // Metrum: dwie cyfry jedna nad drugą albo C. Na końcu linii to tylko zapowiedź.
      const meters: { x: number; meter: [number, number] }[] = [];
      for (const g of near) {
        if (g.y < top || g.y > bottom + 1) continue;
        if (COMMON.includes(g.text)) meters.push({ x: g.x, meter: [4, 4] });
        else if (CUT.includes(g.text)) meters.push({ x: g.x, meter: [2, 2] });
        else if (digit(g.text) !== undefined && g.y < bottom - gap * 1.5) {
          const upper = near.filter((d) => digit(d.text) !== undefined && Math.abs(d.y - g.y) < 1 && Math.abs(d.x - g.x) < gap * 2.4);
          const lower = near.filter((d) => digit(d.text) !== undefined && d.y > g.y + gap && Math.abs(d.x - g.x) < gap * 2.4);
          const number = (list: Glyph[]): number => Number(list.map((d) => digit(d.text)).join(''));
          if (lower.length && upper[0] === g) meters.push({ x: g.x, meter: [number(upper), number(lower)] });
        }
      }

      timed ||= meters.length > 0;

      const chords = chordNames(words.filter((g) => g.y < top - gap * 0.2 && g.y > top - gap * 7 && (n === 0 || g.y > staves[n - 1].bottom + gap)), top);
      const edges = [staff.left, ...walls.filter((w) => w.x > first).map((w) => w.x)];
      if (staff.right - edges[edges.length - 1] > gap * 2) edges.push(staff.right + 1);
      for (let k = 0; k + 1 < edges.length; k++) {
        const mine = heads.filter((h) => h.x >= edges[k] - 1 && h.x < edges[k + 1]);
        if (!mine.length) continue;
        meter = meters.filter((m) => m.x > edges[k] - gap * 4 && m.x < mine[0].x).at(-1)?.meter ?? meter;
        const bar: SheetBar = open ?? { meter, notes: [], chords: [] };
        const from = filled(bar);
        bar.chords.push(...onBeats(chords.filter((c) => c.x >= edges[k] - gap && c.x < edges[k + 1] - gap), mine).map((c) => ({ ...c, beat: c.beat + from })));
        bar.notes.push(...mine.map((h) => h.note));
        const wall = walls.find((w) => w.x === edges[k + 1]);
        if (walls.some((w) => w.repeat === 'start' && w.x < mine[0].x && w.x > edges[k] - 1)) bar.repeatStart = true;
        if (wall?.repeat === 'end') bar.repeatEnd = true;
        // Takt przełamany między liniami kończy się dopiero w następnej.
        open = wall || filled(bar) >= barLength(meter) - 0.01 ? undefined : bar;
        if (!bars.includes(bar)) bars.push(bar);
      }

      const under = textRows(words.filter((g) => g.y > bottom + gap && g.y < (next ? next.top - gap * 1.5 : bottom + gap * 60)
        && !chordFont(g, chords)), true);
      const sung: Row[] = [];
      for (const row of under) {
        const last = sung.at(-1);
        // Pod ostatnią pięciolinią zaraz za słowami do nut zaczynają się dalsze zwrotki.
        if (last && (row.y - last.y > row.size * 1.6 || (!next && (sung.length >= voices || /^\d+\./.test(row.text))))) break;
        sung.push(row);
      }
      if (!lines.length) voices = Math.max(1, sung.length);
      if (sung.length) {
        sung.forEach((row, v) => row.syllables.forEach((s) => {
          const target = heads.filter((h) => h.step !== undefined).sort((a, b) => Math.abs(a.x + a.width / 2 - s.x) - Math.abs(b.x + b.width / 2 - s.x))[0];
          if (!target) return;
          const list = target.note.words ??= [];
          while (list.length < v) list.push('');
          list[v] = list[v] ? `${list[v]} ${s.text}` : s.text;
        }));
        const at = (x: number): number => { const k = sung[0].places.findIndex((p) => p >= x - gap); return k < 0 ? sung[0].text.length : k; };
        lines.push({ texts: sung.map((r) => r.text), chords: chords.map((c) => ({ at: at(c.x), name: c.name })) });
      }
      if (!next) verses.push(...stanzas(words.filter((g) => g.y > (sung.at(-1)?.y ?? bottom + gap) + 2)));
    });
  }
  if (!bars.length) {
    throw new Error('Nie widzę w tym pliku nut, które da się odczytać. Program czyta PDF-y zapisane z programu do nut, z jedną linią melodii. Skanów i zdjęć nie odczyta.');
  }
  // Stare śpiewy nie mają metrum: takt trwa tyle, ile jego nuty.
  if (!timed) for (const b of bars) { const eighths = Math.round(filled(b) * 2); b.meter = eighths % 2 ? [eighths, 8] : [eighths / 2, 4]; }
  const sheet = { title: title.trim(), fifths, bars, lines, verses: verses.map((v) => v.trim()).filter(Boolean) };
  return { sheet, doubts: doubtful(bars) };
}

const near2 = (a: number, b: number, d: number): boolean => Math.abs(a - b) <= d;
const within = (g: Glyph, s: Staff): boolean => g.y > s.top - s.gap && g.y < s.bottom + s.gap;

/** Przedtakt i urwany ostatni takt mogą być krótsze, reszta musi się zgadzać z metrum. */
function doubtful(bars: SheetBar[]): number[] {
  const bad: number[] = [];
  bars.forEach((b, i) => {
    const has = filled(b), want = barLength(b.meter);
    if (near2(has, want, 0.02)) return;
    const pickup = i === 0 && has < want;
    // Takt rozdzielony kreską powtórki albo końcem części dopełnia sąsiad.
    const pair = has < want && [bars[i - 1], bars[i + 1], bars[0], bars[bars.length - 1]].some((o) => o && o !== b && near2(filled(o) + has, want, 0.02));
    if (!pickup && !pair) bad.push(i + 1);
  });
  return bad;
}

function findStaves(lines: Line[]): Staff[] {
  const rows = bands(lines.filter((l) => Math.abs(l.y1 - l.y2) < 0.2 && Math.abs(l.x1 - l.x2) > 80), false).sort((a, b) => a.y1 - b.y1);
  const out: Staff[] = [];
  for (let i = 0; i + 4 < rows.length;) {
    const five = rows.slice(i, i + 5), y = five.map((r) => (r.y1 + r.y2) / 2), gap = (y[4] - y[0]) / 4;
    if (gap > 2 && gap < 15 && y.every((v, k) => near2(v, y[0] + k * gap, gap * 0.15))) {
      out.push({ left: five[0].x1, right: five[0].x2, top: y[0], bottom: y[4], gap });
      i += 5;
    } else i++;
  }
  return out;
}

/** Program do nut rysuje grubą kreskę wieloma cienkimi obok siebie; skleja je w jedną. */
function bands(lines: Line[], upright: boolean): Band[] {
  const list = lines.map((l) => upright
    ? { a1: Math.min(l.y1, l.y2), a2: Math.max(l.y1, l.y2), b1: l.x1, b2: l.x2 }
    : l.x1 <= l.x2 ? { a1: l.x1, a2: l.x2, b1: l.y1, b2: l.y2 } : { a1: l.x2, a2: l.x1, b1: l.y2, b2: l.y1 });
  list.sort((p, q) => Math.round(p.a1 * 2) - Math.round(q.a1 * 2) || Math.round(p.a2 * 2) - Math.round(q.a2 * 2) || p.b1 - q.b1);
  const out: (typeof list[number] & { from: number; to: number })[] = [];
  for (const l of list) {
    const last = out.find((o) => near2(o.a1, l.a1, 0.6) && near2(o.a2, l.a2, 0.6) && l.b1 >= o.from - 0.4 && l.b1 <= o.to + 0.4);
    if (last) { last.from = Math.min(last.from, l.b1); last.to = Math.max(last.to, l.b1); } else out.push({ ...l, from: l.b1, to: l.b1 });
  }
  return out.map((o) => {
    const mid = (o.from + o.to) / 2, thick = o.to - o.from;
    return upright ? { x1: mid, x2: mid, y1: o.a1, y2: o.a2, thick } : { x1: o.a1, x2: o.a2, y1: mid, y2: mid + o.b2 - o.b1, thick };
  });
}

interface Wall { x: number; repeat?: 'start' | 'end' }
function barlines(upright: Band[], s: Staff, near: Glyph[]): Wall[] {
  const found = upright.filter((b) => near2(b.y1, s.top, s.gap * 0.2) && near2(b.y2, s.bottom, s.gap * 0.2) && b.x1 > s.left + s.gap && b.x1 < s.right + 2).sort((a, b) => a.x1 - b.x1);
  const walls: { from: number; x: number; repeat?: 'start' | 'end' }[] = [];
  for (const b of found) {
    const last = walls.at(-1);
    if (last && b.x1 - last.x < s.gap * 1.6) last.x = b.x1; else walls.push({ from: b.x1, x: b.x1 });
  }
  // Powtórka to dwie kropki jedna nad drugą tuż przy kresce.
  const dots = near.filter((g) => DOTS.includes(g.text) && g.y > s.top && g.y < s.bottom);
  const pairs = dots.filter((a) => dots.some((b) => Math.abs(a.x - b.x) < 1 && near2(b.y - a.y, s.gap, s.gap * 0.3)));
  for (const w of walls) {
    if (pairs.some((d) => d.x > w.x - 1 && d.x < w.x + s.gap * 2)) w.repeat = 'start';
    else if (pairs.some((d) => d.x < w.from && d.x > w.from - s.gap * 2.5)) w.repeat = 'end';
  }
  return walls;
}

/** Liczba belek przy lasce nuty: 0 to ćwierćnuta. */
function beamsOf(h: Head, upright: Band[], flat: Band[], gap: number): number {
  const stem = upright.find((u) => (near2(u.x1, h.x, 1) || near2(u.x1, h.x + h.width, 1)) && (near2(u.y1, h.y, gap) || near2(u.y2, h.y, gap)) && u.y2 - u.y1 > gap * 1.5);
  if (!stem) return 0;
  const tip = near2(stem.y1, h.y, gap) ? stem.y2 : stem.y1;
  return flat.filter((b) => b.thick > gap * 0.25 && b.x2 - b.x1 < 150 && stem.x1 > b.x1 - 1 && stem.x1 < b.x2 + 1).filter((b) => {
    const y = b.y1 + (b.y2 - b.y1) * (stem.x1 - b.x1) / (b.x2 - b.x1);
    return near2(y, tip, gap * 1.9) && Math.abs(y - h.y) > gap;
  }).length;
}

function markTriplet(three: Glyph, heads: Head[], flat: Band[], gap: number): void {
  const middle = three.x + three.width / 2;
  const arms = flat.filter((b) => b.thick < gap * 0.3 && near2(b.y1, three.y - three.size * 0.35, gap));
  const left = arms.filter((b) => b.x2 <= middle && middle - b.x2 < gap * 2).at(-1), right = arms.find((b) => b.x1 >= middle && b.x1 - middle < gap * 2);
  // Bez klamry to może być numer zwrotki albo część akordu.
  if (!left || !right) return;
  for (const h of heads) if (h.x + h.width / 2 > left.x1 - 2 && h.x + h.width / 2 < right.x2 + 2) h.note.triplet = true;
}

/** Ile półtonów zmieniają znaki przy kluczu, dla liter od C do H. */
function signature(fifths: number): number[] {
  const out = [0, 0, 0, 0, 0, 0, 0], sharps = [3, 0, 4, 1, 5, 2, 6];
  for (let i = 0; i < Math.abs(fifths); i++) out[fifths > 0 ? sharps[i] : sharps[6 - i]] = Math.sign(fifths);
  return out;
}

interface Placed { x: number; name: string; font: string }
function chordNames(glyphs: Glyph[], top: number): Placed[] {
  const rows = new Map<number, Glyph[]>();
  for (const g of glyphs) {
    const row = [...rows.keys()].find((y) => near2(y, g.y, 5.5));
    if (row === undefined) rows.set(g.y, [g]); else rows.get(row)!.push(g);
  }
  // Akordy są w wierszu najbliżej pięciolinii.
  for (const y of [...rows.keys()].sort((a, b) => Math.abs(top - a) - Math.abs(top - b))) {
    const names: (Placed & { end: number })[] = [];
    for (const g of rows.get(y)!.sort((a, b) => a.x - b.x)) {
      const last = names.at(-1);
      if (last && g.x - last.end < 1.6) { last.name += g.text; last.end = g.x + g.width; } else names.push({ x: g.x, name: g.text, end: g.x + g.width, font: g.font });
    }
    const good = names.filter((n) => parseChord(n.name) && !/[^A-Ha-hims#b♯♭dugj0-9+\-/°()]/.test(n.name));
    if (good.length && good.length >= names.filter((n) => !/^\d$/.test(n.name)).length * 0.7) return good;
  }
  return [];
}
const chordFont = (g: Glyph, chords: Placed[]): boolean => chords.some((c) => c.font === g.font) && g.size < 10;

/** Akord nad nutą zaczyna się z nią, a między nutami w trakcie dłuższej. */
function onBeats(chords: Placed[], heads: Head[]): { beat: number; name: string }[] {
  const starts: number[] = [];
  let beat = 0;
  for (const h of heads) { starts.push(beat); beat += lengthOf(h.note); }
  return chords.map((c) => {
    let i = 0;
    while (i + 1 < heads.length && heads[i + 1].x - 6 <= c.x) i++;
    const length = lengthOf(heads[i].note);
    const wide = (heads[i + 1]?.x ?? heads[i].x + 60) - heads[i].x;
    const inside = c.x - heads[i].x > 8 && length >= 1 ? Math.max(0.5, Math.round((c.x - heads[i].x) / wide * length * 2) / 2) : 0;
    return { beat: starts[i] + Math.min(inside, length - 0.5 > 0 ? length - 0.5 : 0), name: c.name };
  }).filter((c, i, all) => i === 0 || c.name !== all[i - 1].name || c.beat !== all[i - 1].beat);
}

interface Row { y: number; size: number; text: string; places: number[]; syllables: { x: number; text: string }[] }
/** Składa znaki w wiersze. W słowach pod nutami łączniki dzielą sylaby, więc znikają z tekstu. */
function textRows(glyphs: Glyph[], sung = false): Row[] {
  const rows: Glyph[][] = [];
  for (const g of [...glyphs].filter((g) => g.text.trim()).sort((a, b) => a.y - b.y)) {
    const row = rows.find((r) => near2(r[0].y, g.y, 2.5));
    if (row) row.push(g); else rows.push([g]);
  }
  return rows.filter((row) => row.some((g) => g.size > 8) && !row.every((g) => /^[b#♭♯]$/.test(g.text))).map((row) => {
    row.sort((a, b) => a.x - b.x);
    const size = Math.max(...row.map((g) => g.size));
    const syllables: { x: number; text: string }[] = [], places: number[] = [];
    let text = '', from = row[0].x, piece = '', end = row[0].x;
    const cut = (to: number, joined: boolean): void => { if (piece && !/^\d+\.$/.test(piece)) syllables.push({ x: (from + to) / 2, text: piece + (joined ? '-' : '') }); piece = ''; };
    let glued = false;
    for (const g of row) {
      const gap = g.x - end > size * 0.17;
      if (sung && g.text === '-') {
        if (piece) cut(end, true); else if (syllables.length && !syllables[syllables.length - 1].text.endsWith('-')) syllables[syllables.length - 1].text += '-';
        glued = true; end = g.x + g.width; continue;
      }
      if (gap && !glued && text) { cut(end, false); text += ' '; places.push(g.x); }
      if (!piece) from = g.x;
      for (const c of g.text) { text += c; places.push(g.x); }
      piece += g.text; glued = false; end = g.x + g.width;
    }
    cut(end, glued);
    if (sung && glued) { text += '-'; places.push(end); }
    return { y: row[0].y, size, text: text.trim(), places, syllables };
  }).sort((a, b) => a.y - b.y);
}

/** Dalsze zwrotki, wiersz po wierszu. Druk bywa dwukolumnowy, więc wiersze trafiają pod swój numer zwrotki. */
function stanzas(glyphs: Glyph[]): string[] {
  const cells: { x: number; y: number; text: string }[] = [];
  for (const row of textRows(glyphs)) {
    const mine = glyphs.filter((g) => g.text.trim() && near2(g.y, row.y, 2.5)).sort((a, b) => a.x - b.x);
    let from = 0;
    mine.forEach((g, i) => {
      const next = mine[i + 1];
      if (next && next.x - g.x - g.width < 14) return;
      const part = mine.slice(from, i + 1);
      // Kolumny bywają przesunięte o ułamek punktu i ten sam napis trafia do dwóch wierszy.
      if (!cells.some((c) => near2(c.y, row.y, 3) && c.x === part[0].x)) cells.push({ x: part[0].x, y: row.y, text: textRows(part)[0]?.text ?? '' });
      from = i + 1;
    });
  }
  const groups: { x: number; y: number; no: number; lines: string[] }[] = [{ x: -Infinity, y: -Infinity, no: 0, lines: [] }];
  for (const c of cells) {
    const no = /^(\d+)\./.exec(c.text)?.[1];
    if (no) groups.push({ x: c.x, y: c.y, no: Number(no), lines: [c.text] });
    else {
      const own = groups.filter((g) => c.x > g.x - 6 && c.y > g.y);
      own.reduce((a, b) => (b.x > a.x + 60 || b.y > a.y) ? b : a).lines.push(c.text);
    }
  }
  return groups.sort((a, b) => a.no - b.no).flatMap((g) => g.lines).filter(Boolean);
}
