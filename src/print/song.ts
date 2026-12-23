import { LyricsEntry, type Note, type OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { fingering, flute, FLUTE_NOTES, SYSTEM_NAMES } from '../flute/fingering';
import { guitarDiagram } from '../guitar/shapes';
import { lineXml } from '../guitar/tab';
import { digit, side, TINES } from '../kalimba/tines';
import { midiName } from '../mic/pitch';
import { fitTo } from '../practice/fit';
import { isPressed, noteName, staffHands } from '../score/loadScore';
import { chordLabel, moreVerses, type Stanza } from '../score/text';
import type { Score } from '../score/types';
import type { Instrument } from '../settings';
import { polishChords } from '../views/chordNames';
import { HEIGHT, toPdf, WIDTH } from './pdf';

export const NAMES: Record<Instrument, string> = { piano: 'pianino', guitar: 'gitara', kalimba: 'kalimba', flute: 'flet' };

type Draw = CanvasRenderingContext2D;
const MARGIN = 90, INK = '#111', FONT = 'Arial, "Liberation Sans", sans-serif';

function write(g: Draw, text: string, x: number, y: number, size: number, bold = false, align: CanvasTextAlign = 'left'): void {
  g.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillStyle = INK;
  g.fillText(text, x, y);
}

function dot(g: Draw, x: number, y: number, r: number, state: 'closed' | 'half' | 'open'): void {
  g.fillStyle = INK;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.5, r * 0.18);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
  if (state === 'open') return;
  g.beginPath();
  g.arc(x, y, r, 0, state === 'half' ? Math.PI : 7);
  g.fill();
}

/** Chwyt fletu z góry na dół: kciuk z lewej, niżej palce lewej i prawej ręki. `u` to odstęp między otworami. */
function gripMark(g: Draw, midi: number, x: number, y: number, u: number): void {
  const { thumb, holes } = fingering(midi), r = u * 0.38;
  dot(g, x - u * 0.95, y + u * 0.5, r, thumb);
  for (let i = 0; i < 7; i++) dot(g, x, y + u * (i + 0.5 + (i > 2 ? 0.45 : 0)), r, holes.includes(String(i + 1)) ? 'closed' : 'open');
}
/** Miejsce na autora pod tytułem. */
const AUTHOR = 50;
const GRIP_ROWS = 7.45;

/** Cyfra języczka z kropkami oktawy i kciuk, który gra. */
function tineMark(g: Draw, midi: number, x: number, y: number, u: number, thumb = true): void {
  const label = digit(midi), dots = midi >= 84 ? 2 : midi >= 72 ? 1 : 0;
  write(g, label[0], x, y + u * 2.3, u * 2, true, 'center');
  for (let i = 0; i < dots; i++) { g.beginPath(); g.arc(x + (i - (dots - 1) / 2) * u * 0.6, y + u * 0.42, u * 0.17, 0, 7); g.fill(); }
  if (thumb) write(g, side(midi) === 'środkowy' ? '•' : side(midi) === 'lewy' ? 'L' : 'P', x, y + u * 3.7, u * 1.15, false, 'center');
}

interface Head { height: number; draw(g: Draw, y: number): void }

const kalimbaHead = (used: Set<number>): Head => ({
  height: 330,
  draw(g, y) {
    const w = 52, left = WIDTH / 2 - TINES.length * w / 2;
    TINES.forEach((midi, i) => {
      const x = left + i * w, long = 250 - Math.abs(i - 8) * 13;
      g.fillStyle = used.has(midi) ? '#d8d8d8' : '#fff';
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(x + 4, y, w - 8, long, [0, 0, 18, 18]);
      g.fill();
      g.stroke();
      tineMark(g, midi, x + w / 2, y + long - 105, 15, false);
      write(g, midiName(midi), x + w / 2, y + long - 34, 21, false, 'center');
    });
    write(g, 'Szare języczki grają w tym utworze. Kropka nad cyfrą: oktawa wyżej. L – lewy kciuk, P – prawy, • – środkowy języczek.', WIDTH / 2, y + 295, 23, false, 'center');
  },
});

const fluteHead = (used: Set<number>): Head => ({
  height: 330,
  draw(g, y) {
    const notes = FLUTE_NOTES.filter((n) => used.has(n)), w = Math.min(105, (WIDTH - MARGIN * 2) / notes.length);
    notes.forEach((midi, i) => {
      const x = WIDTH / 2 + (i - (notes.length - 1) / 2) * w;
      write(g, midiName(midi) + (midi >= 84 ? '˙' : ''), x, y + 28, 28, true, 'center');
      gripMark(g, midi, x + 6, y + 42, 28);
    });
    const system = SYSTEM_NAMES.find(([id]) => id === flute.system)![1].toLowerCase();
    write(g, `Kółko z lewej to kciuk, niżej palce 1–7. Pełne: zakryj, puste: odkryj, połowa: uchyl. Flet ${system}.`, WIDTH / 2, y + 295, 23, false, 'center');
  },
});

async function guitarHead(score: Score): Promise<Head | undefined> {
  const names = new Map((score.chords ?? []).map((c) => [chordLabel(c), c]));
  if (!names.size) return undefined;
  const images = await Promise.all([...names].map(async ([label, c]) => {
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(guitarDiagram({ root: c.root, suffix: (c.minor ? 'm' : '') + (c.seven ? '7' : '') }, label).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif" '))}`;
    await image.decode();
    return image;
  }));
  const w = 147, h = 179, row = 10;
  return {
    height: Math.ceil(images.length / row) * (h + 12) + 12,
    draw(g, y) {
      images.forEach((image, i) => {
        const line = Math.floor(i / row), count = Math.min(row, images.length - line * row);
        g.drawImage(image, WIDTH / 2 + (i % row - count / 2) * w, y + line * (h + 12), w, h);
      });
    },
  };
}

interface Box { x: number; top: number; bottom: number; width: number; text: string }
type Osmd = OpenSheetMusicDisplay;

/** Pierwsze wiersze pod nutami: zakrywa tekst, który wpisał tam OSMD, i oddaje jego miejsca, osobno dla każdej nuty. */
function clearRows(g: Draw, page: Osmd['GraphicSheet']['MusicPages'][number], rows: number, unit: number): Box[][] {
  const found: Box[][] = [];
  for (const system of page.MusicSystems) for (const line of system.StaffLines) for (const measure of line.Measures) for (const entry of measure.staffEntries) {
    const boxes = entry.LyricsEntries.filter((l) => Number(l.LyricsEntry.VerseNumber) <= rows).map(({ GraphicalLabel, LyricsEntry: { Text } }): Box => {
      const { AbsolutePosition: at, BorderLeft, BorderRight, BorderTop, BorderBottom } = GraphicalLabel.PositionAndShape;
      return { x: (at.x + (BorderLeft + BorderRight) / 2) * unit, top: (at.y + BorderTop) * unit, bottom: (at.y + BorderBottom) * unit, width: (BorderRight - BorderLeft) * unit, text: Text };
    });
    if (boxes.length) found.push(boxes);
  }
  g.fillStyle = '#fff';
  for (const b of found.flat()) g.fillRect(b.x - b.width / 2 - 3, b.top - 2, b.width + 6, b.bottom - b.top + 4);
  return found;
}

/** W wierszach stoi numer dźwięku: zamiast niego rysujemy znak instrumentu. */
function drawMarks(pages: Draw[], osmd: Osmd, rows: number, unit: number, height: number, mark: (g: Draw, midi: number, x: number, y: number) => void): void {
  osmd.GraphicSheet.MusicPages.forEach((page, i) => {
    for (const boxes of clearRows(pages[i], page, rows, unit)) {
      const top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom));
      mark(pages[i], Number(boxes[0].text), boxes[0].x, top + Math.max(0, bottom - top - height) / 2);
    }
  });
}

/** Wiersz słów w zapisie na pianino: litery akordu zajmują wiersze nad nim. */
const WORDS_ROW = 20;

/** Litery pod nutami obu rąk, od najwyższej; słowa zostają pod literami. */
function addLetters(osmd: Osmd): void {
  const sheet = osmd.Sheet, hands = staffHands(sheet);
  for (const measure of sheet.SourceMeasures) for (const column of measure.VerticalSourceStaffEntryContainers) for (const entry of column.StaffEntries) {
    if (!entry || !hands.has(entry.ParentStaff.idInMusicSheet)) continue;
    const byKey = new Map<number, Note>();
    for (const voice of entry.VoiceEntries) for (const note of voice.Notes) if (isPressed(note)) byKey.set(note.halfTone, note);
    const instrument = entry.ParentStaff.ParentInstrument;
    [...byKey.values()].sort((a, b) => b.halfTone - a.halfTone).forEach((note, i, all) => {
      const verse = String(i + 1), parent = all[0].ParentVoiceEntry;
      parent.LyricsEntries.setValue(verse, new LyricsEntry(noteName(note), verse, undefined!, parent));
      if (!instrument.LyricVersesNumbers.includes(verse)) instrument.LyricVersesNumbers.push(verse);
      instrument.HasLyrics = measure.hasLyrics = true;
    });
  }
  for (const { LyricVersesNumbers } of sheet.Instruments) LyricVersesNumbers.sort((a, b) => Number(a) - Number(b));
  osmd.updateGraphic();
}

/** Dalsze zwrotki pod nutami, w dwóch kolumnach, a gdy brakuje miejsca, na kolejnych kartkach. */
function drawVerses(stanzas: Stanza[], pages: Draw[], bottom: number, addPage: () => Draw): void {
  if (!stanzas.length) return;
  const size = 30, step = 40, width = (WIDTH - MARGIN * 2 - 60) / 2, end = HEIGHT - 130;
  let g = pages[pages.length - 1], top = bottom + 70, column = 0, y = top;
  const wrap = (text: string): string[] => {
    g.font = `400 ${size}px ${FONT}`;
    const out = [''];
    for (const word of text.split(' ')) {
      const longer = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word;
      if (g.measureText(longer).width > width - 50 && out[out.length - 1]) out.push(word);
      else out[out.length - 1] = longer;
    }
    return out;
  };
  const blocks = stanzas.map((s) => ({ title: s.title, lines: s.lines.flatMap(wrap) }));
  const total = blocks.reduce((sum, b) => sum + b.lines.length * step + 24, 0);
  // Pół na pół, żeby kolumny były podobnej długości.
  const half = total / 2 + step * 2;
  const next = (): void => {
    if (column === 0) { column = 1; y = top; return; }
    g = addPage();
    column = 0;
    y = top = 120;
  };
  if (top + Math.min(half, step * 4) > end) { g = addPage(); y = top = 120; }
  for (const b of blocks) {
    const height = b.lines.length * step;
    if (y > top && (y + height > end || (column === 0 && y - top + height > half))) next();
    b.lines.forEach((line, i) => {
      if (y > end) next();
      const x = MARGIN + column * (width + 60);
      if (!i && b.title) write(g, b.title, x, y, size, true);
      write(g, line, x + 50, y, size);
      y += step;
    });
    y += 24;
  }
}

/**
 * Kartki A4 z utworem na wybrany instrument, w tonacji, w której gra go aplikacja.
 * @param letters dla dzieci: większe nuty i nazwa pod każdą z nich
 */
export async function songPdf(source: Score, instrument: Instrument, letters = false): Promise<Uint8Array<ArrayBuffer>> {
  polishChords();
  const fitted = instrument === 'piano' ? undefined : fitTo(source, instrument);
  if (instrument !== 'piano' && !fitted) throw new Error(`Ten utwór nie mieści się na instrumencie: ${NAMES[instrument]}.`);
  const score = fitted?.score ?? source, used = new Set(fitted?.notes.map((n) => n.midi));
  const zoom = letters ? 1.9 : 1.5, unit = zoom * 10, size = unit * 2.1;
  const letter = (g: Draw, midi: number, x: number, y: number): void => write(g, midiName(midi), x, y + size * 0.8, size, true, 'center');
  let xml: string, head: Head | undefined, height = 0, rows = 0;
  let mark: ((g: Draw, midi: number, x: number, y: number) => void) | undefined;
  if (!fitted) {
    // Pierwsza zwrotka pod nutami, pozostałe niżej: tak czyta się najwygodniej.
    xml = source.xml.replace(/<lyric[^>]*number="(?!1")[^"]*"[^]*?<\/lyric>/g, '');
    if (letters) xml = xml.replace(/<lyric(\s[^>]*)?>/g, `<lyric number="${WORDS_ROW}">`);
  } else if (instrument === 'guitar') {
    if (letters) { rows = 1; height = size; mark = letter; }
    xml = lineXml(score, fitted.notes, fitted.shift, { tab: true, marks: rows });
    head = await guitarHead(score);
  } else {
    const isFlute = instrument === 'flute', u = unit * (isFlute ? 1.3 : 1.1), name = letters ? size * 1.05 : 0;
    rows = (isFlute ? 5 : 2) + (letters ? 1 : 0);
    height = name + (isFlute ? GRIP_ROWS : 3.8) * u;
    // Szkolny flet zapisuje się oktawę niżej, niż brzmi.
    xml = lineXml(score, fitted.notes, fitted.shift, { marks: rows, written: isFlute ? -12 : 0 });
    head = isFlute ? fluteHead(used) : kalimbaHead(used);
    mark = (g, midi, x, y) => {
      if (letters) letter(g, midi, x, y);
      if (isFlute) gripMark(g, midi, x + u * 0.3, y + name, u); else tineMark(g, midi, x, y + name, u);
    };
  }
  const author = /<creator[^>]*>([^<]*)</.exec(source.xml)?.[1].replace(/&#(\d+);/g, (_, c: string) => String.fromCharCode(Number(c))).replace(/&amp;/g, '&').trim();
  const above = (author ? AUTHOR : 0) + (head?.height ?? 0);
  return toPdf(xml, {
    zoom,
    head: above,
    prepare: letters && !fitted ? addLetters : undefined,
    draw(pages, osmd, addPage) {
      if (mark) drawMarks(pages, osmd, rows, unit, height, mark);
      else if (letters) {
        osmd.GraphicSheet.MusicPages.forEach((page, i) => {
          for (const b of clearRows(pages[i], page, WORDS_ROW - 1, unit).flat()) write(pages[i], b.text, b.x, b.bottom - size * 0.12, size, true, 'center');
        });
      }
      const systems = osmd.GraphicSheet.MusicPages.map((p) => p.MusicSystems);
      const first = systems[0][0].PositionAndShape, last = systems[systems.length - 1].at(-1)!.PositionAndShape;
      const top = (first.AbsolutePosition.y + first.BorderTop) * unit;
      if (author) {
        const g = pages[0], full = WIDTH - MARGIN * 2;
        g.font = `400 24px ${FONT}`;
        write(g, author, WIDTH / 2, top - above + 8, Math.min(24, 24 * full / g.measureText(author).width), false, 'center');
      }
      head?.draw(pages[0], top - head.height);
      drawVerses(moreVerses(score), pages, (last.AbsolutePosition.y + last.BorderBottom) * unit, addPage);
      pages.forEach((g, i) => {
        write(g, `${source.title} · ${NAMES[instrument]}`, MARGIN, HEIGHT - 55, 21);
        write(g, `${i + 1} / ${pages.length}`, WIDTH - MARGIN, HEIGHT - 55, 21, false, 'right');
      });
    },
  });
}
