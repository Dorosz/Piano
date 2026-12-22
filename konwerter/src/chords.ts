import { findKey, type Arrangement, type Placed } from '../../src/notation/arrange';

/** Polski: H i B (B to dźwięk niżej od H), mała litera to moll. Angielski: B i Bb. */
export type Naming = 'pl' | 'en';
export interface Chord {
  root: number;
  /** Dźwięki w półtonach od podstawy. */
  tones: number[];
  /** Dopisek w zapisie angielskim, np. „m7”. */
  suffix: string;
  bass?: number;
}
/** Kawałek wiersza: akord i tekst, który się pod nim zaczyna. */
export interface Part { chord?: Chord; text: string }
export interface Line { parts: Part[]; heading?: boolean; /** Akordy stoją za tekstem, a nie nad sylabami. */ trailing?: boolean }
export interface Song { title?: string; naming: Naming; lines: Line[]; /** Akordy po kolei z długością w uderzeniach. */ sequence: { chord: Chord; beats: number }[] }

const KINDS: [names: string[], suffix: string, tones: number[]][] = [
  [['', 'dur', '-dur', 'maj', 'M'], '', [0, 4, 7]],
  [['m', 'min', 'mi', 'moll', '-moll'], 'm', [0, 3, 7]],
  [['7', 'dom7'], '7', [0, 4, 7, 10]],
  [['m7', 'min7', 'mi7'], 'm7', [0, 3, 7, 10]],
  [['maj7', 'M7', '7+', 'j7', 'Δ', 'Δ7', '7maj'], 'maj7', [0, 4, 7, 11]],
  [['mmaj7', 'm7+', 'mM7'], 'mmaj7', [0, 3, 7, 11]],
  [['6'], '6', [0, 4, 7, 9]], [['m6'], 'm6', [0, 3, 7, 9]],
  [['9'], '9', [0, 4, 7, 10, 14]], [['m9'], 'm9', [0, 3, 7, 10, 14]], [['maj9', '9+'], 'maj9', [0, 4, 7, 11, 14]],
  [['add9', 'add2', '2', '(add9)'], 'add9', [0, 4, 7, 14]], [['madd9', 'm2'], 'madd9', [0, 3, 7, 14]],
  [['sus2'], 'sus2', [0, 2, 7]], [['sus4', 'sus', '4'], 'sus4', [0, 5, 7]], [['7sus4', '7sus', '7/4'], '7sus4', [0, 5, 7, 10]],
  [['dim', '°', 'zm'], 'dim', [0, 3, 6]], [['dim7', '°7', 'zm7'], 'dim7', [0, 3, 6, 9]],
  [['m7b5', 'ø', 'm7-5', 'm7(b5)'], 'm7b5', [0, 3, 6, 10]],
  [['aug', '+', '5+', '#5', '+5'], 'aug', [0, 4, 8]], [['5'], '5', [0, 7]],
  [['11'], '11', [0, 7, 10, 14, 17]], [['13'], '13', [0, 4, 10, 21]],
];
const KIND = new Map(KINDS.flatMap(([names, suffix, tones]) => names.map((n) => [n, { suffix, tones }] as const)));
const BASE: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11, b: 11 };

/** Nazwa dźwięku i reszta. „As” może być A+s albo początkiem „Asus4”, więc zwraca wszystkie możliwości. */
function readRoot(s: string, naming: Naming): { root: number; minor: boolean; rest: string }[] {
  const letter = s[0]?.toLowerCase();
  if (!(letter in BASE)) return [];
  const minor = s[0] === letter;
  const at = (root: number, length: number) => ({ root: (root + 12) % 12, minor, rest: s.slice(length) });
  const base = BASE[letter];
  const out = [];
  if (/^.(is|#|♯)/.test(s)) out.push(at(base + 1, s[1] === 'i' ? 3 : 2));
  if (/^.es/.test(s)) out.push(at(base - 1, 3));
  if (/^[eEaA]s/.test(s)) out.push(at(base - 1, 2));
  if (/^.[b♭]/.test(s)) out.push(at(base - 1, 2));
  out.push(at(letter === 'b' && naming === 'pl' ? 10 : base, 1));
  return out;
}

export function parseChord(token: string, naming: Naming): Chord | undefined {
  const slash = /^(.+)\/([A-Ha-h](?:is|es|s|#|b|♯|♭)?)$/.exec(token);
  if (slash) {
    const chord = parseChord(slash[1], naming), bass = readRoot(slash[2], naming).find((r) => !r.rest);
    return chord && bass ? { ...chord, bass: bass.root } : undefined;
  }
  for (const { root, minor, rest } of readRoot(token, naming)) {
    // Mała litera oznacza moll: „a7” to a-moll z septymą, a „am” to po prostu a-moll.
    const kind = minor ? KIND.get(/^-?m(?!aj)/.test(rest) ? rest : `m${rest}`) ?? KIND.get(rest) : KIND.get(rest);
    if (kind) return { root, tones: kind.tones, suffix: kind.suffix };
  }
  return undefined;
}

const PL = ['C', 'Cis', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H'];
const EN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PL_MINOR = ['c', 'cis', 'd', 'es', 'e', 'f', 'fis', 'g', 'gis', 'a', 'b', 'h'];
const EN_MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

export function chordName({ root, suffix, bass, tones }: Chord, naming: Naming): string {
  const minor = tones.includes(3) && suffix.startsWith('m');
  const end = bass === undefined || bass === root ? '' : `/${(naming === 'pl' ? PL : EN)[bass]}`;
  if (naming === 'pl' && minor) return PL_MINOR[root] + suffix.slice(1) + end;
  return (naming === 'pl' ? PL : minor ? EN_MINOR : EN)[root] + suffix + end;
}

const SEPARATOR = /^([|:‖/*•,;–—-]+|n\.?c\.?|%)$/i;
const REPEAT = /^\(?(?:[x×](\d)|(\d)[x×])\)?$/i;
/** Rozdziela „a-F-C-G” i „(C)”, ale zostawia „a-moll”. */
const tokens = (s: string): string[] => s.replace(/\|/g, ' | ')
  .replace(/([^\s|])\s*[-–](?!dur|moll|5)(?=[A-Ha-h])/g, '$1 ').split(/\s+/).map((t) => REPEAT.test(t) ? t : t.replace(/^[([]+(?=[A-Ha-h])|[,;]+$/g, '').replace(/^([^(]*)[)\]]+$/, '$1')).filter(Boolean);

function isChordText(s: string, naming: Naming): boolean {
  const list = tokens(s).filter((t) => !SEPARATOR.test(t) && !REPEAT.test(t));
  return list.length > 0 && list.every((t) => parseChord(t, naming));
}

/** Co znaczy „B”: H zdradza zapis polski, Bb angielski, a bez nich decydują sąsiednie akordy. */
export function guessNaming(text: string): Naming {
  const found = text.split(/\r?\n/).flatMap((line) => {
    const inline = [...line.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).filter((t) => parseChord(t, 'en'));
    if (inline.length) return inline;
    if (isChordText(line, 'en')) return tokens(line);
    const tail = /(?:\s{2,}|\t)(\S.*)$/.exec(line.trimEnd());
    return tail && isChordText(tail[1], 'en') ? tokens(tail[1]) : [];
  }).filter((t) => parseChord(t, 'en'));
  if (found.some((t) => /^[Hh]|^[A-Ga-g](is|es)|^[EAea]s(?!us)/.test(t))) return 'pl';
  if (found.some((t) => /^[A-G][b♭]|^Bm/.test(t))) return 'en';
  if (found.some((t) => /^[a-g](7|$)/.test(t))) return 'pl';
  if (!found.some((t) => /^B/.test(t))) return 'en';
  const flat = found.filter((t) => /^(F(?!#)|Gm|Cm|Dm|C)/.test(t)).length;
  return flat > found.filter((t) => /^(E|A|F#|C#m|G#m|D(?!m))/.test(t)).length ? 'pl' : 'en';
}

/**
 * Czyta piosenkę z akordami: nad tekstem, na końcu wiersza, w nawiasach [Am] albo same takty | C | G |.
 * @param beatsPerChord ile uderzeń trwa akord w wierszach bez kresek taktowych
 */
export function parseSong(text: string, options: { naming?: Naming; meter: number; beatsPerChord: number }): Song {
  const naming = options.naming ?? guessNaming(text);
  const song: Song = { naming, lines: [], sequence: [] };
  const rows = text.replace(/\u00a0/g, ' ').split(/\r?\n/).map((r) => r.replace(/\t/g, '    ').trimEnd());
  const add = (line: Line, source?: string): void => {
    song.lines.push(line);
    const chords = line.parts.flatMap((p) => p.chord ?? []);
    const list = source?.includes('|') ? bars(source, naming, options.meter, song.sequence.at(-1)?.chord)
      : chords.map((chord) => ({ chord, beats: options.beatsPerChord }));
    const times = Math.max(1, ...(source ? tokens(source) : []).map((t) => { const m = REPEAT.exec(t); return m ? Number(m[1] ?? m[2]) : 1; }));
    for (let i = 0; i < times; i++) song.sequence.push(...list);
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const directive = /^\s*\{([^:}]+):?([^}]*)\}\s*$/.exec(row);
    if (directive) {
      const name = directive[1].trim().toLowerCase(), value = directive[2].trim();
      if (name === 'title' || name === 't') song.title = value;
      else if (['comment', 'c'].includes(name)) song.lines.push({ parts: [{ text: value }], heading: true });
      continue;
    }
    if (isChordText(row, naming)) {
      const next = rows[i + 1];
      const lyrics = next?.trim() && !row.includes('|') && !isChordText(next, naming) && !isHeading(next) && !next.includes('[') ? next : undefined;
      if (lyrics !== undefined) i++;
      add({ parts: above(row, lyrics ?? '', naming) }, row);
      continue;
    }
    if (isHeading(row, naming)) { song.lines.push({ parts: [{ text: row.trim().replace(/^\[|\]$/g, '') }], heading: true }); continue; }
    const inline = row.split(/\[([^\]]+)\]/);
    if (inline.length > 1 && inline.some((t, k) => k % 2 === 1 && parseChord(t.trim(), naming))) {
      const parts: Part[] = inline[0] ? [{ text: inline[0] }] : [];
      for (let k = 1; k < inline.length; k += 2) parts.push({ chord: parseChord(inline[k].trim(), naming), text: inline[k + 1] });
      add({ parts });
      continue;
    }
    // Szukamy najdłuższego końca wiersza złożonego z samych akordów.
    let split: [string, string] | undefined;
    for (const gap of row.matchAll(/\s{2,}/g)) {
      const end = row.slice(gap.index).trim();
      if (gap.index > 0 && isChordText(end, naming)) { split = [row.slice(0, gap.index), end]; break; }
    }
    if (split) {
      const chords = tokens(split[1]).flatMap((t) => parseChord(t, naming) ?? []);
      add({ trailing: true, parts: [{ text: split[0] }, ...chords.map((chord) => ({ chord, text: '' }))] }, split[1]);
    } else song.lines.push({ parts: [{ text: row }] });
  }
  while (song.lines.length && !song.lines.at(-1)!.parts.some((p) => p.chord || p.text.trim())) song.lines.pop();
  return song;
}

function isHeading(row: string, naming: Naming = 'en'): boolean {
  const s = row.trim(), inside = /^\[([^\]]+)\]$/.exec(s);
  if (inside) return !parseChord(inside[1].trim(), naming) && !parseChord(inside[1].trim(), 'pl');
  return /^(zwrotka|refren|ref|intro|wstęp|bridge|przejście|outro|chorus|verse|zakończenie|solo)\b[^a-ząćęłńóśźż]*$/i.test(s);
}

/** Akordy nad tekstem: każdy trafia nad znak, nad którym stoi. */
function above(row: string, lyrics: string, naming: Naming): Part[] {
  const at: { column: number; chord: Chord }[] = [];
  for (const m of row.matchAll(/[^\s|]+/g)) {
    for (const t of tokens(m[0])) {
      const chord = SEPARATOR.test(t) || REPEAT.test(t) ? undefined : parseChord(t, naming);
      if (chord) at.push({ column: m.index + m[0].indexOf(t), chord });
    }
  }
  const parts: Part[] = at[0]?.column && lyrics ? [{ text: lyrics.slice(0, at[0].column) }] : [];
  at.forEach(({ column, chord }, i) => parts.push({ chord, text: lyrics.slice(column, at[i + 1]?.column) }));
  return parts;
}

/** Takty oddzielone kreskami. Akordy w jednym takcie dzielą go po równo, a % powtarza poprzedni. */
function bars(row: string, naming: Naming, meter: number, before?: Chord): { chord: Chord; beats: number }[] {
  const out: { chord: Chord; beats: number }[] = [];
  for (const bar of row.split(/\|+/)) {
    const list = tokens(bar).flatMap((t) => {
      if (t === '%') return out.at(-1)?.chord ?? before ?? [];
      return parseChord(t, naming) ?? [];
    });
    // Takt dzielimy na całe uderzenia, dłuższe na początku.
    list.forEach((chord, i) => out.push({ chord, beats: Math.floor(((i + 1) * meter) / list.length) - Math.floor((i * meter) / list.length) }));
  }
  return out.filter((c) => c.beats > 0);
}

export type Style = 'held' | 'pulse' | 'broken';

/** Układ na dwie ręce: lewa gra bas, prawa akord w najbliższym przewrocie. */
export function accompany(sequence: Song['sequence'], naming: Naming, meter: 3 | 4, style: Style): Arrangement {
  const notes: Placed[] = [], labels: NonNullable<Arrangement['labels']> = [];
  let slot = 0, previous: number[] | undefined;
  sequence.forEach(({ chord, beats }, i) => {
    const id = [String(i)], length = beats * 4;
    const right = previous = voice(chord, previous);
    const bass = 41 + (((chord.bass ?? chord.root) - 41) % 12 + 12) % 12;
    labels.push({ slot, text: chordName(chord, naming) });
    const add = (at: number, long: number, midis: number[], hand: 'R' | 'L'): void => {
      for (const midi of midis) notes.push({ ids: id, slot: slot + at, length: long, midi, hand });
    };
    // Długi akord powtarzamy co takt, żeby nie zanikł.
    const bar = meter * 4;
    for (let at = 0; at < length;) {
      const long = Math.min(length - at, bar - ((slot + at) % bar));
      add(at, long, [bass], 'L');
      if (style === 'held') add(at, long, right, 'R');
      at += long;
    }
    if (style === 'pulse') for (let at = 0; at < length; at += 4) add(at, 4, right, 'R');
    if (style === 'broken') {
      const top = right.length - 1;
      const order = meter === 3 ? [0, 1, top, 1, top, 1] : [0, 1, top, 1];
      for (let at = 0; at < length; at += 2) add(at, 2, [right[order[(at / 2) % order.length]]], 'R');
    }
    slot += length;
  });
  notes.sort((a, b) => a.slot - b.slot || a.midi - b.midi);
  return { notes, labels, fifths: notes.length ? findKey(notes) : 0, meter, firstBeat: 0, transposed: 0 };
}

/** Przewrót blisko poprzedniego akordu, żeby ręka prawie się nie ruszała. */
function voice(chord: Chord, previous?: number[]): number[] {
  // Najwyżej cztery palce: z większych akordów wypada kwinta, której brak najmniej słychać.
  const tones = chord.tones.length > 4 ? chord.tones.filter((t) => t !== 7) : chord.tones;
  const classes = tones.map((t) => (chord.root + t) % 12);
  const centre = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  let best: number[] = [], cost = Infinity;
  for (let low = 55; low < 69; low++) {
    if (!classes.includes(low % 12)) continue;
    const v = classes.map((c) => low + ((c - low) % 12 + 12) % 12).sort((a, b) => a - b);
    // Lekko trzymamy się okolic środkowego C, żeby ręka nie odpłynęła.
    const c = (previous ? Math.abs(centre(v) - centre(previous)) + 2 * v.filter((m) => !previous.includes(m)).length / v.length : 0) + Math.abs(centre(v) - 64) * 0.3;
    if (c < cost) { cost = c; best = v; }
  }
  return best;
}
