import type { Arrangement, Hand, Placed } from './arrange';

const TYPES: Record<number, [type: string, dots: number]> = {
  1: ['16th', 0], 2: ['eighth', 0], 3: ['eighth', 1], 4: ['quarter', 0], 6: ['quarter', 1],
  8: ['half', 0], 12: ['half', 1], 16: ['whole', 0],
};
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

interface Piece { slot: number; length: number; midis: number[]; tieIn: boolean; tieOut: boolean }

/** Zapisuje układ jako MusicXML: fortepian, dwie pięciolinie, jeden głos na rękę. @param solo nazwa instrumentu, który ma tylko jedną pięciolinię */
export function toMusicXml(a: Arrangement, title: string, bpm: number, author = '', solo = ''): string {
  const bar = a.meter * 4;
  const end = Math.max(...a.notes.map((n) => n.slot + n.length));
  const bars = Math.ceil(end / bar);
  const right = pieces(a.notes, 'R', bar, bars * bar);
  const left = pieces(a.notes, 'L', bar, bars * bar);
  let out = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>${escape(title)}</work-title></work>
<identification>${author ? `<creator type="composer">${escape(author)}</creator>` : ''}<encoding><software>Doroszowe Melodie</software></encoding></identification>
<part-list><score-part id="P1"><part-name>${solo || 'Fortepian'}</part-name></score-part></part-list>
<part id="P1">
`;
  for (let i = 0; i < bars; i++) {
    out += `<measure number="${i + 1}">\n`;
    if (i === 0) {
      out += `<attributes><divisions>4</divisions><key><fifths>${a.fifths}</fifths></key>`
        + `<time><beats>${a.meter}</beats><beat-type>4</beat-type></time><staves>${solo ? 1 : 2}</staves>`
        + `<clef number="1"><sign>G</sign><line>2</line></clef>${solo ? '' : '<clef number="2"><sign>F</sign><line>4</line></clef>'}</attributes>\n`
        + `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${bpm}"/></direction>\n`;
    }
    const mine = (p: Piece): boolean => Math.floor(p.slot / bar) === i;
    out += voice(right.filter(mine), 1, a.fifths, new Map(a.labels?.map((l) => [l.slot, l.text])));
    if (!solo) out += `<backup><duration>${bar}</duration></backup>\n${voice(left.filter(mine), 2, a.fifths)}`;
    if (i === bars - 1) out += '<barline location="right"><bar-style>light-heavy</bar-style></barline>\n';
    out += '</measure>\n';
  }
  return `${out}</part>\n</score-partwise>\n`;
}

/** Dzieli nuty i pauzy na wartości, które da się zapisać, łącząc je łukami. */
function pieces(notes: Placed[], hand: Hand, bar: number, end: number): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  const add = (from: number, to: number, midis: number[]): void => {
    for (let slot = from; slot < to;) {
      const length = nextLength(slot % bar, Math.min(to - slot, bar - (slot % bar)));
      out.push({ slot, length, midis, tieIn: slot > from, tieOut: slot + length < to });
      slot += length;
    }
  };
  const mine = notes.filter((n) => n.hand === hand);
  for (let i = 0; i < mine.length;) {
    const { slot, length } = mine[i];
    const midis: number[] = [];
    while (mine[i]?.slot === slot) midis.push(mine[i++].midi);
    if (slot > at) add(at, slot, []);
    add(slot, slot + length, midis);
    at = slot + length;
  }
  if (at < end) add(at, end, []);
  return out;
}

/** Najdłuższa wartość, która nie zaciera miejsca uderzeń w takcie. */
function nextLength(inBar: number, room: number): number {
  const inBeat = inBar % 4;
  if (inBeat) {
    const toBeat = 4 - inBeat;
    // Synkopa ósemka–ćwierćnuta jest czytelna bez dzielenia.
    if (inBeat === 2 && room === 4) return 4;
    return Math.min(room, toBeat);
  }
  const allowed = inBar === 0 ? [16, 12, 8, 6, 4, 3, 2, 1] : inBar === 8 || inBar === 4 ? [8, 6, 4, 3, 2, 1] : [4, 3, 2, 1];
  return allowed.find((l) => l <= room)!;
}

function voice(list: Piece[], staff: 1 | 2, fifths: number, labels?: ReadonlyMap<number, string>): string {
  const beams = findBeams(list);
  return list.map((p, i) => {
    const [type, dots] = TYPES[p.length];
    const pitches = p.midis.length ? p.midis : [undefined];
    const label = labels?.get(p.slot);
    const above = label ? `<direction placement="above"><direction-type><words font-weight="bold">${escape(label)}</words></direction-type><staff>${staff}</staff></direction>\n` : '';
    return above + pitches.map((midi, k) => {
      const ties = midi === undefined ? [] : [...(p.tieIn ? ['stop'] : []), ...(p.tieOut ? ['start'] : [])];
      return `<note>${k ? '<chord/>' : ''}${midi === undefined ? '<rest/>' : pitch(midi, fifths)}<duration>${p.length}</duration>`
        + ties.map((t) => `<tie type="${t}"/>`).join('')
        + `<voice>${staff === 1 ? 1 : 5}</voice><type>${type}</type>${'<dot/>'.repeat(dots)}<staff>${staff}</staff>`
        + (k ? '' : (beams.get(i) ?? []).map((b, n) => `<beam number="${n + 1}">${b}</beam>`).join(''))
        + (ties.length ? `<notations>${ties.map((t) => `<tied type="${t}"/>`).join('')}</notations>` : '')
        + '</note>\n';
    }).join('');
  }).join('');
}

/** Belki łączą ósemki i szesnastki w obrębie jednego uderzenia. */
function findBeams(list: Piece[]): Map<number, string[]> {
  const beams = new Map<number, string[]>();
  let group: number[] = [];
  const close = (): void => {
    if (group.length > 1) {
      const short = (i: number | undefined): boolean => i !== undefined && list[i].length === 1;
      group.forEach((i, k) => {
        const role = k === 0 ? 'begin' : k === group.length - 1 ? 'end' : 'continue';
        const own = [role];
        if (short(i)) {
          const before = k > 0 && short(group[k - 1]), after = short(group[k + 1]);
          own.push(before && after ? 'continue' : after ? 'begin' : before ? 'end' : k ? 'backward hook' : 'forward hook');
        }
        beams.set(i, own);
      });
    }
    group = [];
  };
  list.forEach((p, i) => {
    if (!p.midis.length || p.length > 3) { close(); return; }
    if (group.length && Math.floor(list[group[0]].slot / 4) !== Math.floor(p.slot / 4)) close();
    group.push(i);
  });
  close();
  return beams;
}

function pitch(midi: number, fifths: number): string {
  const name = (fifths < 0 ? FLAT : SHARP)[midi % 12];
  const alter = name[1] === '#' ? '<alter>1</alter>' : name[1] === 'b' ? '<alter>-1</alter>' : '';
  return `<pitch><step>${name[0]}</step>${alter}<octave>${Math.floor(midi / 12) - 1}</octave></pitch>`;
}

const escape = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
