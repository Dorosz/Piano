import { parseChord, type Sheet, type SheetBar, type SheetNote } from '../notation/sheet';

/**
 * Pieśń z wbudowanej biblioteki, zapisana tak, żeby dało się ją poprawić ręcznie.
 * `music`: takty oddzielone „|”. Nuta to numer dźwięku (r to pauza) i wartość: w cała, h pół, q ćwierć, e ósemka, s szesnastka,
 * dalej „.” kropka, „t” triola, „~” łuk. „[a]” to akord, „[G+1]” akord ćwierćnutę po początku nuty, „3/4:” zmiana metrum.
 * `words`: zwrotki pod nutami, sylaba na nutę; „-” na końcu znaczy, że słowo trwa, „_” to brak sylaby, „~” odstęp w sylabie.
 */
export interface PackedSong {
  id: string; title: string; category: Category; origin: string; bpm: number;
  music: string; words: string[]; verses?: string[];
}
export type Category = 'koledy' | 'adwent' | 'post' | 'wielkanoc' | 'maryjne' | 'piesni' | 'dzieci' | 'patriotyczne' | 'klasyka';

const VALUES: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

export function unpack(song: PackedSong): Sheet {
  const words = song.words.map((w) => w.split(' '));
  let meter: [number, number] = [4, 4], place = 0, tied = false;
  const bars = song.music.split('|').map((text): SheetBar => {
    const notes: SheetNote[] = [], chords: SheetBar['chords'] = [];
    let beat = 0;
    for (const t of text.trim().split(/\s+/)) {
      const time = /^(\d+)\/(\d+):$/.exec(t);
      if (time) { meter = [Number(time[1]), Number(time[2])]; continue; }
      const chord = /^\[([^+\]]+)(?:\+([\d.]+))?\]$/.exec(t);
      if (chord) { chords.push({ beat: beat + Number(chord[2] ?? 0), name: chord[1] }); continue; }
      const m = /^(r|\d+)([whqes])(\.*)(t?)(~?)$/.exec(t);
      if (!m || !parseable(chords)) throw new Error(`${song.id}: nieznany znak „${t}”`);
      const note: SheetNote = { value: VALUES[m[2]], dots: m[3].length };
      if (m[4]) note.triplet = true;
      if (m[1] !== 'r') {
        note.midi = Number(m[1]);
        // Nuta po łuku nie ma własnej sylaby.
        if (!tied) {
          const own = words.map((w) => (w[place] ?? '_') === '_' ? '' : w[place].replace(/~/g, ' '));
          while (own.length && !own[own.length - 1]) own.pop();
          if (own.length) note.words = own;
          place++;
        }
        tied = !!m[5];
        if (tied) note.tie = true;
      }
      notes.push(note);
      beat += note.value * (2 - 0.5 ** note.dots) * (note.triplet ? 2 / 3 : 1);
    }
    return { meter, notes, chords };
  });
  return { title: song.title, fifths: keyOf(bars), bars, lines: [], verses: song.verses ?? [] };
}
const parseable = (chords: { name: string }[]): boolean => chords.every((c) => parseChord(c.name));

/** Znaki przy kluczu: jak najmniej znaków przy nutach, a przy remisie tonacja ostatniego akordu. */
function keyOf(bars: SheetBar[]): number {
  const notes = bars.flatMap((b) => b.notes).filter((n) => n.midi !== undefined);
  const last = parseChord(bars.flatMap((b) => b.chords).at(-1)?.name ?? 'C')!;
  const home = (last.root + (last.minor ? 3 : 0)) * 7;
  const cost = (fifths: number): number => notes.filter((n) => ![0, 2, 4, 5, 7, 9, 11].includes(((n.midi! - fifths * 7) % 12 + 12) % 12)).length
    + ((fifths - home) % 12 ? 0.5 : 0) + Math.abs(fifths) / 100;
  return [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].reduce((a, b) => (cost(b) < cost(a) ? b : a));
}
