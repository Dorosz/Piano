import { VERSES } from '../score/text';

/** Pieśń zapisana jak w śpiewniku: melodia, akordy i słowa. Długości liczymy w ćwierćnutach. */
export interface SheetNote {
  /** undefined to pauza. */
  midi?: number;
  /** Wartość nuty bez kropki: 4 cała, 2 półnuta, 1 ćwierćnuta, 0.5 ósemka, 0.25 szesnastka. */
  value: number;
  dots: number;
  triplet?: boolean;
  /** Łuk do następnej nuty o tej samej wysokości. */
  tie?: boolean;
  /** Sylaby kolejnych zwrotek; łącznik na końcu znaczy, że słowo trwa dalej. */
  words?: string[];
  /** Miejsce na gitarze. */
  tab?: { string: number; fret: number };
}
export interface SheetChord { beat: number; name: string }
export interface SheetBar {
  /** Metrum, np. [3, 4]. */
  meter: [number, number];
  notes: SheetNote[];
  chords: SheetChord[];
  repeatStart?: boolean;
  repeatEnd?: boolean;
}
/** Wers słów z akordami; `at` to miejsce akordu w pierwszym tekście. */
export interface SheetLine { texts: string[]; chords: { at: number; name: string }[] }
export interface Sheet {
  title: string;
  fifths: number;
  bars: SheetBar[];
  lines: SheetLine[];
  /** Dalsze zwrotki, wydrukowane pod nutami. */
  verses: string[];
}

export const lengthOf = (n: SheetNote): number => n.value * (2 - 0.5 ** n.dots) * (n.triplet ? 2 / 3 : 1);
export const barLength = ([beats, unit]: [number, number]): number => beats * 4 / unit;
export const filled = (b: SheetBar): number => b.notes.reduce((sum, n) => sum + lengthOf(n), 0);

const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, h: 11 };
export interface ChordParts { root: number; minor: boolean; suffix: string; bass?: number }

/** Akord z polskiego albo angielskiego zapisu: „a7”, „Am7”, „fis”, „F#m”, „G/H”. Małe litery to moll, H i B-dur jak w śpiewniku. */
export function parseChord(name: string, german = false): ChordParts | undefined {
  const m = /^([A-Ha-h])(is|es|s(?!us)|#|♯|b|♭)?(m(?!aj)|-)?([^/]*)(?:\/(.+))?$/.exec(name.trim());
  if (!m) return undefined;
  const letter = m[1].toLowerCase();
  let root = STEPS[letter] + (/^(is|#|♯)$/.test(m[2] ?? '') ? 1 : m[2] ? -1 : 0);
  if (german && letter === 'b' && !m[2]) root = 10;
  const bass = m[5] ? parseChord(m[5], german)?.root : undefined;
  return { root: (root + 12) % 12, minor: m[1] === letter || !!m[3], suffix: m[4], bass };
}

const MAJOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
/** Nazwa akordu po angielsku, jak na tabulaturach: Am, F#, Bb. */
export const chordName = (c: ChordParts): string => MAJOR[c.root] + (c.minor ? 'm' : '') + c.suffix;

/** Przenosi pieśń o podaną liczbę półtonów, razem z akordami. */
export function transpose(sheet: Sheet, by: number): Sheet {
  if (!by) return sheet;
  let fifths = sheet.fifths + ((by * 7) % 12 + 12) % 12;
  fifths = ((fifths + 5) % 12 + 12) % 12 - 5;
  const name = (n: string): string => {
    const c = parseChord(n);
    if (!c) return n;
    const s = chordName({ ...c, root: (c.root + by + 12) % 12 });
    return c.bass === undefined ? s : `${s}/${MAJOR[(c.bass + by + 12) % 12]}`;
  };
  return {
    ...sheet, fifths,
    bars: sheet.bars.map((b) => ({
      ...b,
      notes: b.notes.map((n) => n.midi === undefined ? n : { ...n, midi: n.midi + by }),
      chords: b.chords.map((c) => ({ ...c, name: name(c.name) })),
    })),
    lines: sheet.lines.map((l) => ({ ...l, chords: l.chords.map((c) => ({ ...c, name: name(c.name) })) })),
  };
}
/** O ile półtonów przenieść, żeby przy kluczu nie było znaków. */
export const toWhiteKeys = (fifths: number): number => { const n = ((-fifths * 7) % 12 + 12) % 12; return n > 6 ? n - 12 : n; };

const DIVISIONS = 12;
const TYPES: Record<number, string> = { 4: 'whole', 2: 'half', 1: 'quarter', 0.5: 'eighth', 0.25: '16th' };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Pisownia dźwięku w tonacji: podwyższony 1., 4. i 5. stopień to krzyżyk, obniżony 3. i 7. to bemol. */
function spell(midi: number, fifths: number): string {
  const degree = ((midi - fifths * 7) % 12 + 12) % 12;
  const flat = [3, 10].includes(degree) || (fifths < 0 && ![1, 6, 8].includes(degree));
  return (flat ? FLAT : SHARP)[midi % 12];
}
const escape = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * MusicXML na pianino: melodia w prawej ręce, w lewej podstawy akordów. Słowa i akordy są nad i pod nutami.
 * @param below co jest na dolnej pięciolinii: lewa ręka, tabulatura gitary albo nic
 */
export function sheetXml(sheet: Sheet, bpm: number, author = '', below: boolean | 'tab' = true): string {
  const leftHand = below === true, tab = below === 'tab';
  const { fifths, bars } = sheet;
  let out = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>${escape(sheet.title)}</work-title></work>
<identification>${author ? `<creator type="composer">${escape(author)}</creator>` : ''}<encoding><software>Doroszowe Melodie</software></encoding>${sheet.verses.length ? `<miscellaneous><miscellaneous-field name="${VERSES}">${escape(sheet.verses.join('\n'))}</miscellaneous-field></miscellaneous>` : ''}</identification>
<part-list><score-part id="P1"><part-name>Fortepian</part-name></score-part></part-list>
<part id="P1">
`;
  const inWord: boolean[] = [];
  let chord: ChordParts | undefined, meter = '', tied: number | undefined;
  bars.forEach((bar, i) => {
    const own = bar.meter.join('/'), length = filled(bar), short = length < barLength(bar.meter) - 0.01;
    out += `<measure number="${i + (short && !i ? 0 : 1)}"${short ? ' implicit="yes"' : ''}>\n`;
    if (bar.repeatStart) out += '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>\n';
    if (!i || own !== meter) {
      out += `<attributes><divisions>${DIVISIONS}</divisions>${i ? '' : `<key><fifths>${fifths}</fifths></key>`}<time><beats>${bar.meter[0]}</beats><beat-type>${bar.meter[1]}</beat-type></time>`
        + `${i ? '' : `<staves>${below ? 2 : 1}</staves><clef number="1"><sign>G</sign><line>2</line>${tab ? '<clef-octave-change>-1</clef-octave-change>' : ''}</clef>${tab ? '<clef number="2"><sign>TAB</sign><line>5</line></clef><staff-details number="2"><staff-lines>6</staff-lines></staff-details>' : ''}${leftHand ? '<clef number="2"><sign>F</sign><line>4</line></clef>' : ''}`}</attributes>\n`;
      meter = own;
    }
    if (!i) out += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${bpm}"/></direction>\n`;
    let beat = 0;
    const beams = findBeams(bar);
    bar.notes.forEach((n, k) => {
      const end = beat + lengthOf(n);
      for (const c of bar.chords) if (c.beat >= beat - 0.01 && c.beat < end - 0.01) out += harmony(c, beat, fifths);
      const ties = n.midi === undefined ? [] : [...(tied === n.midi ? ['stop'] : []), ...(n.tie ? ['start'] : [])];
      const third = n.triplet ? place(bar.notes, k) : 0;
      const marks = ties.map((t) => `<tied type="${t}"/>`).join('') + (third === 1 ? '<tuplet type="start"/>' : third === 3 ? '<tuplet type="stop"/>' : '');
      out += `<note>${n.midi === undefined ? '<rest/>' : pitch(n.midi, fifths)}<duration>${Math.round(lengthOf(n) * DIVISIONS)}</duration>`
        + ties.map((t) => `<tie type="${t}"/>`).join('')
        + `<voice>1</voice><type>${TYPES[n.value]}</type>${'<dot/>'.repeat(n.dots)}`
        + (n.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '')
        + `<staff>1</staff>${(beams.get(k) ?? []).map((b, l) => `<beam number="${l + 1}">${b}</beam>`).join('')}`
        + (marks ? `<notations>${marks}</notations>` : '')
        + (n.words ?? []).map((w, v) => {
          if (!w) return '';
          const on = w.endsWith('-'), was = inWord[v];
          inWord[v] = on;
          return `<lyric number="${v + 1}"><syllabic>${was ? (on ? 'middle' : 'end') : on ? 'begin' : 'single'}</syllabic><text>${escape(w.replace(/-$/, ''))}</text></lyric>`;
        }).join('')
        + '</note>\n';
      tied = n.tie ? n.midi : undefined;
      beat = end;
    });
    if (below) out += `<backup><duration>${Math.round(length * DIVISIONS)}</duration></backup>\n`;
    if (leftHand) for (const p of bass(bar, length, chord)) {
      out += `<note>${p.chord ? pitch(low(p.chord), fifths) : '<rest/>'}<duration>${Math.round(p.length * DIVISIONS)}</duration>`
        + `<voice>5</voice>${typeOf(p.length)}<staff>2</staff></note>\n`;
    }
    if (tab) for (const n of bar.notes) {
      out += `<note>${n.midi === undefined ? '<rest/>' : pitch(n.midi, fifths)}<duration>${Math.round(lengthOf(n) * DIVISIONS)}</duration><voice>5</voice><type>${TYPES[n.value]}</type>${'<dot/>'.repeat(n.dots)}`
        + (n.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '')
        + `<staff>2</staff>${n.tab ? `<notations><technical><string>${n.tab.string}</string><fret>${n.tab.fret}</fret></technical></notations>` : ''}</note>\n`;
    }
    chord = parts(bar.chords.at(-1)) ?? chord;
    const last = i === bars.length - 1;
    if (bar.repeatEnd || last) out += `<barline location="right"><bar-style>light-heavy</bar-style>${bar.repeatEnd ? '<repeat direction="backward"/>' : ''}</barline>\n`;
    out += '</measure>\n';
  });
  return `${out}</part>\n</score-partwise>\n`;
}

const parts = (c?: SheetChord): ChordParts | undefined => c && parseChord(c.name);
/** Podstawa akordu od F do E w małej oktawie, zawsze pod melodią. */
const low = (c: ChordParts): number => { const n = c.bass ?? c.root; return n >= 5 ? 36 + n : 48 + n; };

/** Która to nuta w trioli: 1, 2 albo 3. */
function place(notes: SheetNote[], k: number): number {
  let from = k;
  while (notes[from - 1]?.triplet) from--;
  return (k - from) % 3 + 1;
}

/** Lewa ręka: jedna nuta na akord, nie krótsza niż uderzenie i zapisana bez łuków. */
function bass(bar: SheetBar, length: number, before?: ChordParts): { length: number; chord?: ChordParts }[] {
  const pulse = bar.meter[1] === 8 && bar.meter[0] % 3 === 0 ? 1.5 : bar.meter[1] === 8 ? 0.5 : 1;
  const out: { length: number; chord?: ChordParts }[] = [];
  const values = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
  // Przedtakt bez własnego akordu nie ma lewej ręki.
  const sounds = bar.chords.filter((c) => c.beat < length - 0.01).map((c) => ({ beat: Math.floor(c.beat / pulse + 0.01) * pulse, chord: parts(c) }));
  const points = sounds.filter((s, i) => s.chord && sounds[i + 1]?.beat !== s.beat);
  if (!points.length || points[0].beat > 0) points.unshift({ beat: 0, chord: before });
  points.forEach((p, i) => {
    for (let at = p.beat, end = points[i + 1]?.beat ?? length; at < end - 0.01;) {
      const v = values.find((x) => x <= end - at + 0.01) ?? end - at;
      // Resztka krótsza niż uderzenie to pauza.
      out.push({ length: v, chord: at > p.beat && v < pulse ? undefined : p.chord });
      at += v;
    }
  });
  return out;
}

function typeOf(length: number): string {
  const dots = TYPES[length] ? 0 : 1;
  return `<type>${TYPES[dots ? length / 1.5 : length] ?? '16th'}</type>${dots ? '<dot/>' : ''}`;
}

/** Belki w obrębie uderzenia, a w metrum na 3/8 i 6/8 w obrębie trzech ósemek. */
function findBeams(bar: SheetBar): Map<number, string[]> {
  const pulse = bar.meter[1] === 8 ? 1.5 : 1, beams = new Map<number, string[]>();
  let beat = 0, group: number[] = [], last = -1;
  const close = (): void => {
    if (group.length > 1) {
      const deep = (k?: number): boolean => k !== undefined && bar.notes[k].value === 0.25;
      group.forEach((k, i) => {
        const own = [i === 0 ? 'begin' : i === group.length - 1 ? 'end' : 'continue'];
        if (deep(k)) {
          const l = deep(group[i - 1]), r = deep(group[i + 1]);
          own.push(l && r ? 'continue' : r ? 'begin' : l ? 'end' : i ? 'backward hook' : 'forward hook');
        }
        beams.set(k, own);
      });
    }
    group = [];
  };
  bar.notes.forEach((n, k) => {
    const at = Math.floor(beat / pulse + 0.01);
    if (at !== last || n.midi === undefined || n.value > 0.5) close();
    last = at;
    if (n.midi !== undefined && n.value <= 0.5) group.push(k);
    beat += lengthOf(n);
  });
  close();
  return beams;
}

function harmony(c: SheetChord, beat: number, fifths: number): string {
  const p = parts(c);
  if (!p) return '';
  const name = (tag: string, n: number): string => {
    const s = spell(n, fifths);
    return `<${tag}-step>${s[0]}</${tag}-step>${s[1] ? `<${tag}-alter>${s[1] === '#' ? 1 : -1}</${tag}-alter>` : ''}`;
  };
  const seven = p.suffix === '7';
  const offset = Math.round((c.beat - beat) * DIVISIONS);
  return `<harmony><root>${name('root', p.root)}</root><kind>${p.minor ? (seven ? 'minor-seventh' : 'minor') : seven ? 'dominant' : 'major'}</kind>`
    + `${p.bass === undefined ? '' : `<bass>${name('bass', p.bass)}</bass>`}${offset ? `<offset>${offset}</offset>` : ''}<staff>1</staff></harmony>\n`;
}

function pitch(midi: number, fifths: number): string {
  const name = spell(midi, fifths);
  return `<pitch><step>${name[0]}</step>${name[1] ? `<alter>${name[1] === '#' ? 1 : -1}</alter>` : ''}<octave>${Math.floor(midi / 12) - 1}</octave></pitch>`;
}
