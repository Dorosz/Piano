import type { Score, ScoreChord, Syllable } from './types';

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'Cis', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];

/** Nazwa jak w polskich nutach (H i B), z „m” dla moll: Am, Fis, Hm. */
export const chordLabel = (c: Pick<ScoreChord, 'root' | 'minor' | 'seven'>): string => NAMES[c.root] + (c.minor ? 'm' : '') + (c.seven ? '7' : '');

/** Pole MusicXML z dalszymi zwrotkami, których nie ma pod nutami. */
export const VERSES = 'zwrotki';

/** Czyta z MusicXML słowa i akordy. `order` i `beats` to takty w kolejności grania i ich początki. */
export function readText(root: Element, order: number[], beats: number[]): Pick<Score, 'words' | 'chords' | 'verses'> {
  const parts = [...root.querySelectorAll('part')];
  const text = (n: Element | null | undefined): string => n?.textContent?.trim() ?? '';
  const measures: { words: Syllable[]; chords: ScoreChord[] }[] = [];
  const singing = parts.find((p) => p.querySelector('lyric')), playing = parts.find((p) => p.querySelector('harmony'));
  for (const part of new Set([singing, playing])) {
    if (!part) continue;
    let divisions = 1;
    [...part.children].filter((m) => m.nodeName === 'measure').forEach((measure, i) => {
      const own = measures[i] ??= { words: [], chords: [] };
      let at = 0, start = 0;
      for (const node of measure.children) {
        const length = Number(text(node.querySelector(':scope > duration'))) / divisions || 0;
        if (node.nodeName === 'attributes') divisions = Number(text(node.querySelector('divisions'))) || divisions;
        else if (node.nodeName === 'backup') at -= length;
        else if (node.nodeName === 'forward') at += length;
        else if (node.nodeName === 'harmony' && part === playing) {
          const kind = text(node.querySelector('kind')), step = STEPS[text(node.querySelector('root-step'))];
          if (step === undefined || kind === 'none') continue;
          own.chords.push({
            beat: at + (Number(text(node.querySelector('offset'))) / divisions || 0),
            root: (step + Number(text(node.querySelector('root-alter'))) + 12) % 12,
            minor: kind.startsWith('minor') || kind.startsWith('dim') || kind === 'half-diminished',
            ...(kind.startsWith('dominant') ? { seven: true } : {}),
          });
        } else if (node.nodeName === 'note') {
          if (!node.querySelector(':scope > chord')) { start = at; if (!node.querySelector(':scope > grace')) at += length; }
          if (part !== singing) continue;
          const texts: string[] = [];
          for (const lyric of node.querySelectorAll(':scope > lyric')) {
            const joined = /^(begin|middle)$/.test(text(lyric.querySelector('syllabic')));
            const syllable = [...lyric.querySelectorAll('text')].map(text).join(' ');
            const verse = Math.max(0, (parseInt(lyric.getAttribute('number') ?? '1', 10) || 1) - 1);
            while (texts.length < verse) texts.push('');
            if (syllable) texts[verse] = syllable + (joined ? '-' : '');
          }
          if (texts.some(Boolean)) own.words.push({ beat: start, texts: Array.from(texts, (t) => t ?? '') });
        }
      }
    });
  }
  const unrolled = <T extends { beat: number }>(pick: (m: (typeof measures)[number]) => T[]): T[] =>
    order.flatMap((m, i) => measures[m] ? pick(measures[m]).map((x) => ({ ...x, beat: beats[i] + x.beat })) : []);
  const words = unrolled((m) => m.words), chords = unrolled((m) => m.chords);
  const verses = text(root.querySelector(`miscellaneous-field[name="${VERSES}"]`)).split('\n').map((v) => v.trim()).filter(Boolean);
  return { ...(words.length ? { words } : {}), ...(chords.length ? { chords } : {}), ...(verses.length ? { verses } : {}) };
}

/** Wers do śpiewania: kawałki tekstu, każdy od swojej chwili, z akordem, który na niej wypada. */
export interface SongPiece { beat: number; text: string; joined: boolean; chord?: string }
export interface SongLine { pieces: SongPiece[]; /** Koniec ostatniej sylaby. */ end: number; refrain: boolean }

const LONG = 44, SHORT = 16;

/** Dzieli słowa jednej zwrotki na wersy: po znakach przestankowych, a gdy ich nie ma, zanim wers będzie za długi. */
export function songLines(score: Score, verse = 0): SongLine[] {
  const { words = [], chords = [] } = score;
  const several = words.some((w) => w.texts.length > 1);
  const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats));
  const lines: SongLine[] = [];
  let line: SongLine | undefined, length = 0, wasRefrain = false;
  const sung = words.map((w) => {
    // Refren: słowa tylko w pierwszym wierszu, choć zwrotek jest kilka.
    const others = w.texts.slice(1).some(Boolean);
    const text = w.texts[verse] || (others ? '' : w.texts[0] ?? '');
    return { beat: w.beat, refrain: several && !others, text: text.replace(/^\d+\.\s*/, '') };
  }).filter((w) => w.text);
  sung.forEach((w, i) => {
    if (!line || w.refrain !== wasRefrain) { line = { pieces: [], end, refrain: w.refrain }; lines.push(line); length = 0; }
    wasRefrain = w.refrain;
    const joined = w.text.endsWith('-'), text = joined ? w.text.slice(0, -1) : w.text;
    line.pieces.push({ beat: w.beat, text, joined });
    length += text.length + (joined ? 0 : 1);
    if (joined) return;
    const next = sung.slice(i + 1).findIndex((n) => !n.text.endsWith('-'));
    const nextWord = sung.slice(i + 1, i + 2 + next).reduce((sum, n) => sum + n.text.length, 0);
    if ((/[,.;:!?]["”']?$/.test(text) && length >= SHORT) || length + nextWord > LONG) line = undefined;
  });
  lines.forEach((l, i) => { l.end = lines[i + 1]?.pieces[0].beat ?? end; });
  for (const c of chords) {
    const target = [...lines].reverse().find((l) => l.pieces[0].beat <= c.beat + 0.01) ?? lines[0];
    if (!target) break;
    const label = chordLabel(c);
    const after = target.pieces.findIndex((p) => p.beat >= c.beat - 0.01);
    // Akord w trakcie przeciąganej sylaby stoi za nią.
    if (after >= 0 && target.pieces[after].beat <= c.beat + 0.01) target.pieces[after].chord = label;
    else target.pieces.splice(after < 0 ? target.pieces.length : after, 0, { beat: c.beat, text: '', joined: false, chord: label });
  }
  return lines;
}

export interface Stanza { title: string; lines: string[] }

/** Tekst, którego nie ma pod nutami: druga i kolejne zwrotki, bez powtarzania refrenu. */
export function moreVerses(score: Score): Stanza[] {
  const out: Stanza[] = [];
  const count = Math.max(1, ...(score.words ?? []).map((w) => w.texts.length));
  for (let v = 1; v < count; v++) {
    const lines = songLines(score, v).filter((l) => !l.refrain).map((l) => l.pieces.map((p) => p.text + (p.joined ? '' : ' ')).join('').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (lines.length) out.push({ title: `${v + 1}.`, lines });
  }
  for (const text of score.verses ?? []) {
    const numbered = /^(\d+\.)\s*(.*)$/.exec(text);
    if (numbered || !out.length) out.push({ title: numbered?.[1] ?? '', lines: [] });
    out[out.length - 1].lines.push(numbered ? numbered[2] : text);
  }
  return out;
}
