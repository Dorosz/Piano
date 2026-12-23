import type { Category } from './codec';

/**
 * Utwór na dwie ręce z wbudowanej biblioteki.
 * `bars`: takt w linii, a w nim części oddzielone „ ; ”. Pierwsza to znaki taktu: „k-3” tonacja, „m3/8” metrum, „[” i „]” powtórka,
 * „v1(” i „v1)” zakończenie. Kolejne to głosy: numer pięciolinii i znaki. Nuta to dźwięki połączone „+” (znak przed oktawą, „~” łuk), potem „/”
 * i wartość: b dwie całe, 1, 2, 4, 8, 6 szesnastka, 3 trzydziestodwójka, x i y krótsze, dalej kropki i „t3:2” (trzy zamiast dwóch).
 * „g” przed nutą to przednutka, „r” pauza, „_1/4” odstęp, „=G”, „=F” zmiana klucza.
 */
export interface PackedPiece { id: string; title: string; category: Category; origin: string; bpm: number; bars: string }

const TYPES: Record<string, [name: string, log: number]> = {
  b: ['breve', -1], 1: ['whole', 0], 2: ['half', 1], 4: ['quarter', 2], 8: ['eighth', 3], 6: ['16th', 4], 3: ['32nd', 5], x: ['64th', 6], y: ['128th', 7],
};
type Voice = { staff: number; items: Item[] };
interface Item { at: number; length: number; xml?: string; clef?: string; pitches?: string[]; type: string; dots: number; ratio?: [number, number]; grace?: boolean; gap?: boolean }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Najmniejszy podział całej nuty, w którym wszystkie wartości utworu są liczbami całkowitymi. */
function divisionsOf(bars: string): number {
  let all = 128;
  for (const [, d] of bars.matchAll(/t(\d+):/g)) if (all % (256 * Number(d))) all = (all * 256 * Number(d)) / gcd(all, 256 * Number(d));
  for (const [, d] of bars.matchAll(/_\d+\/(\d+)/g)) all = (all * Number(d)) / gcd(all, Number(d));
  return all;
}

function readVoice(text: string, whole: number, name: string): Voice {
  const [staff, ...tokens] = text.trim().split(/\s+/), items: Item[] = [];
  let at = 0;
  for (const t of tokens) {
    if (t[0] === '=') { items.push({ at, length: 0, clef: t.slice(1), type: '', dots: 0 }); continue; }
    if (t[0] === '_') {
      const [n, d = 1] = t.slice(1).split('/').map(Number), length = (whole * n) / d;
      items.push({ at, length, gap: true, type: '', dots: 0 });
      at += length;
      continue;
    }
    const m = /^(g?)(r|[A-G][^/]*)\/([b1-8xy])(\.*)(?:t(\d+):(\d+))?$/.exec(t);
    if (!m) throw new Error(`${name}: nieznany znak „${t}”`);
    const ratio = m[5] ? [Number(m[5]), Number(m[6])] as [number, number] : undefined, dots = m[4].length;
    const length = m[1] ? 0 : (whole / 2 ** TYPES[m[3]][1]) * (2 - 0.5 ** dots) * (ratio ? ratio[1] / ratio[0] : 1);
    items.push({ at, length, type: m[3], dots, ratio, grace: !!m[1], pitches: m[2] === 'r' ? [] : m[2].split('+') });
    at += length;
  }
  return { staff: Number(staff), items };
}

/** Belki w obrębie uderzenia, a w metrum na 3/8, 6/8, 9/8 i 12/8 w obrębie trzech ósemek. */
function beamsOf(items: Item[], pulse: number, before: number): Map<Item, string> {
  const beams = new Map<Item, string>(), log = (i?: Item): number => (i ? TYPES[i.type][1] - 2 : 0);
  let group: Item[] = [], last = NaN;
  const close = (): void => {
    if (group.length > 1) group.forEach((item, i) => {
      let xml = '';
      for (let l = 1; l <= log(item); l++) {
        const p = log(group[i - 1]) >= l, n = log(group[i + 1]) >= l;
        xml += `<beam number="${l}">${p && n ? 'continue' : n ? 'begin' : p ? 'end' : i ? 'backward hook' : 'forward hook'}</beam>`;
      }
      beams.set(item, xml);
    });
    group = [];
  };
  for (const i of items) {
    if (i.grace || i.clef) continue;
    const beat = Math.floor((i.at + before) / pulse + 1e-6);
    if (beat !== last || !i.pitches?.length || log(i) < 1) close();
    last = beat;
    if (i.pitches?.length && log(i) >= 1) group.push(i);
  }
  close();
  return beams;
}

/** Początek i koniec każdej grupy, np. trioli: kończy się tam, gdzie wraca zwykły podział. */
function tupletsOf(items: Item[], whole: number): Map<Item, 'start' | 'stop'> {
  const marks = new Map<Item, 'start' | 'stop'>();
  let first: Item | undefined, sum = 0, ratio = '';
  for (const i of items) {
    if (i.grace || i.clef) continue;
    if (!i.ratio || Math.log2(i.ratio[0]) % 1 === 0) { first = undefined; continue; }
    if (!first || String(i.ratio) !== ratio) { first = i; sum = 0; ratio = String(i.ratio); }
    sum += i.length;
    const parts = (sum / whole) * 128;
    if (first !== i && Math.abs(parts - Math.round(parts)) < 1e-6) { marks.set(first, 'start'); marks.set(i, 'stop'); first = undefined; }
  }
  return marks;
}

const pitchXml = (p: string): string => {
  const [, step, acc, octave] = /^([A-G])(#{0,2}|b{0,2})(-?\d+)~?$/.exec(p)!;
  return `<pitch><step>${step}</step>${acc ? `<alter>${acc[0] === '#' ? acc.length : -acc.length}</alter>` : ''}<octave>${octave}</octave></pitch>`;
};
const clefXml = (staff: number, clef: string): string => `<clef number="${staff}"><sign>${clef[0]}</sign><line>${clef[0] === 'G' ? 2 : 4}</line>${clef[1] ? `<clef-octave-change>${clef[1]}1</clef-octave-change>` : ''}</clef>`;

/** Gdy na pięciolinii jest kilka głosów, najwyższy ma laski w górę, a pozostałe w dół. */
function stemsOf(voices: Voice[]): Map<Voice, string> {
  const height = (v: Voice): number => {
    const all = v.items.flatMap((i) => (i.grace ? [] : i.pitches ?? [])).map((p) => Number(/-?\d+/.exec(p)![0]) * 7 + 'CDEFGAB'.indexOf(p[0]));
    return all.length ? all.reduce((a, b) => a + b, 0) / all.length : -Infinity;
  };
  const stems = new Map<Voice, string>();
  for (const staff of [1, 2]) {
    const own = voices.filter((v) => v.staff === staff && height(v) > -Infinity).sort((a, b) => height(b) - height(a));
    if (own.length > 1) own.forEach((v, i) => stems.set(v, i ? 'down' : 'up'));
  }
  return stems;
}

export function pieceXml(piece: PackedPiece): string {
  const whole = divisionsOf(piece.bars), lines = piece.bars.trim().split('\n');
  let out = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
<work><work-title>${escape(piece.title)}</work-title></work>
<identification><creator type="composer">${escape(piece.origin)}</creator><encoding><software>Doroszowe Melodie</software></encoding></identification>
<part-list><score-part id="P1"><part-name>Fortepian</part-name></score-part></part-list>
<part id="P1">
`;
  let meter = [4, 4];
  const tied = new Set<string>();
  lines.forEach((line, i) => {
    const [head, ...rest] = line.split(' ; '), marks = head.trim().split(/\s+/).filter(Boolean);
    const voices = rest.map((v) => readVoice(v, whole, `${piece.id}, takt ${i + 1}`));
    const length = Math.max(0, ...voices.map((v) => v.items.reduce((s, x) => s + x.length, 0)));
    const own = marks.find((m) => m[0] === 'm'), key = marks.find((m) => m[0] === 'k');
    if (own) meter = own.slice(1).split('/').map(Number);
    const full = (whole * meter[0]) / meter[1], short = length < full - 0.01;
    out += `<measure number="${i + 1}"${short ? ' implicit="yes"' : ''}>\n`;
    const start = marks.map((m) => /^v(\d)\($/.exec(m)?.[1]).find(Boolean), stop = marks.map((m) => /^v(\d)\)$/.exec(m)?.[1]).find(Boolean);
    if (marks.includes('[') || start) {
      out += `<barline location="left">${start ? `<ending number="${start}" type="start"/>` : ''}${marks.includes('[') ? '<repeat direction="forward"/>' : ''}</barline>`;
    }
    // Klucze z początku taktu wpisuje się razem z metrum.
    const opening = voices.flatMap((v) => v.items.filter((x) => x.clef && x.at === 0).map((x) => clefXml(v.staff, x.clef!))).join('');
    if (!i || own || key || opening) {
      out += `<attributes>${i ? '' : `<divisions>${whole / 4}</divisions>`}${key ? `<key><fifths>${key.slice(1)}</fifths></key>` : ''}`
        + `${own ? `<time><beats>${meter[0]}</beats><beat-type>${meter[1]}</beat-type></time>` : ''}${i ? '' : '<staves>2</staves>'}${opening}</attributes>\n`;
    }
    if (!i) out += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${piece.bpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${piece.bpm}"/></direction>\n`;
    const pulse = meter[1] === 8 && meter[0] % 3 === 0 ? (whole * 3) / 8 : whole / 4;
    const count = [0, 0, 0], stems = stemsOf(voices), next = new Set<string>();
    let back = 0;
    for (const part of voices) {
      const { staff, items } = part, stem = stems.get(part);
      if (back) out += `<backup><duration>${back}</duration></backup>\n`;
      const voice = (staff - 1) * 4 + ++count[staff], tuplets = tupletsOf(items, whole);
      // Przedtakt liczymy od końca, żeby belki trafiły na uderzenia.
      const beams = beamsOf(items, pulse, short && !i ? full - length : 0);
      back = 0;
      for (const item of items) {
        if (item.clef) { if (item.at) out += `<attributes>${clefXml(staff, item.clef)}</attributes>\n`; continue; }
        const duration = Math.round(item.length);
        back += duration;
        if (item.gap) { out += `<forward><duration>${duration}</duration><voice>${voice}</voice><staff>${staff}</staff></forward>\n`; continue; }
        (item.pitches!.length ? item.pitches! : ['']).forEach((p, k) => {
          const name = p.replace('~', ''), end = !item.grace && tied.has(`${name}@${item.at}`), begin = p.endsWith('~');
          if (begin) {
            const to = item.at + item.length;
            if (to > length - 0.01) next.add(`${name}@${Math.round(to - length)}`); else tied.add(`${name}@${to}`);
          }
          const ties = [...(end ? ['stop'] : []), ...(begin ? ['start'] : [])], tuplet = k ? undefined : tuplets.get(item);
          const notations = ties.map((t) => `<tied type="${t}"/>`).join('') + (tuplet ? `<tuplet type="${tuplet}"/>` : '');
          out += `<note>${item.grace ? '<grace/>' : ''}${k ? '<chord/>' : ''}${p ? pitchXml(p) : '<rest/>'}${item.grace ? '' : `<duration>${duration}</duration>`}`
            + ties.map((t) => `<tie type="${t}"/>`).join('')
            + `<voice>${voice}</voice><type>${TYPES[item.type][0]}</type>${'<dot/>'.repeat(item.dots)}`
            + (item.ratio ? `<time-modification><actual-notes>${item.ratio[0]}</actual-notes><normal-notes>${item.ratio[1]}</normal-notes></time-modification>` : '')
            + (stem && p && !item.grace ? `<stem>${stem}</stem>` : '')
            + `<staff>${staff}</staff>${k ? '' : beams.get(item) ?? ''}${notations ? `<notations>${notations}</notations>` : ''}</note>\n`;
        });
      }
    }
    if (back < length) out += `<forward><duration>${Math.round(length - back)}</duration></forward>\n`;
    tied.clear();
    next.forEach((t) => tied.add(t));
    if (marks.includes(']') || stop || i === lines.length - 1) {
      out += `<barline location="right">${i === lines.length - 1 ? '<bar-style>light-heavy</bar-style>' : ''}${stop ? `<ending number="${stop}" type="stop"/>` : ''}${marks.includes(']') ? '<repeat direction="backward"/>' : ''}</barline>\n`;
    }
    out += '</measure>\n';
  });
  return `${out}</part>\n</score-partwise>\n`;
}
