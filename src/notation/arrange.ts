import { findDownbeat, position, type Beats } from './rhythm';
import type { Heard } from './types';

export type Level = 'easy' | 'medium' | 'full';
export type Hand = 'R' | 'L';
/** Nuta do zapisu. Czas w szesnastkach od początku pierwszego taktu. */
export interface Placed { ids: string[]; slot: number; length: number; midi: number; hand: Hand }
export interface Arrangement {
  notes: Placed[];
  /** Liczba krzyżyków (dodatnia) albo bemoli (ujemna). */
  fifths: number;
  meter: number;
  /** Numer uderzenia, od którego zaczyna się pierwszy takt. */
  firstBeat: number;
  /** O ile półtonów przesunięto utwór względem nagrania. */
  transposed: number;
  /** Napisy nad prawą ręką, np. akordy. */
  labels?: { slot: number; text: string }[];
}
export interface ArrangeOptions {
  level: Level;
  meter: 3 | 4;
  /** Przesunięcie początku taktu o tyle ósemek. */
  barShift: number;
  /** Nuty usunięte ręcznie. Nadal pomagają znaleźć początek taktu, żeby układ się nie przesuwał. */
  removed?: ReadonlySet<string>;
  /** Wszystko na jednej pięciolinii, bez podziału na ręce. */
  oneHand?: boolean;
}

const PER_BEAT = 4;

export function arrange(heard: Heard[], beats: Beats, options: ArrangeOptions): Arrangement {
  const { level, meter } = options;
  const bar = meter * PER_BEAT;
  /** Szesnastka, od której zaczyna się któryś z taktów. */
  const down = (findDownbeat(heard, beats.times, meter) + options.barShift) * 2;
  // Łatwa wersja nie ma nut krótszych niż ósemki.
  const grid = level === 'easy' ? 2 : 1;

  const merged = new Map<string, Placed & { loudness: number }>();
  for (const n of heard) {
    if (options.removed?.has(n.id)) continue;
    const start = position(beats.times, n.time) * PER_BEAT;
    const end = position(beats.times, n.time + n.duration) * PER_BEAT;
    const slot = Math.round(start / grid) * grid;
    const length = Math.max(grid, Math.round((end - start) / grid) * grid);
    const key = `${slot}:${n.midi}`;
    const same = merged.get(key);
    if (same) {
      same.ids.push(n.id);
      same.length = Math.max(same.length, length);
      same.loudness = Math.max(same.loudness, n.loudness);
    } else merged.set(key, { ids: [n.id], slot, length, midi: n.midi, hand: 'R', loudness: n.loudness });
  }
  let notes = [...merged.values()].sort((a, b) => a.slot - b.slot || a.midi - b.midi);
  if (!notes.length) return { notes: [], fifths: 0, meter, firstBeat: 0, transposed: 0 };

  if (!options.oneHand) splitHands(notes);
  notes = simplify(notes, level, meter, down);
  let fifths = findKey(notes, options.oneHand);
  let transposed = 0;
  if (level === 'easy') {
    // Do C-dur lub a-moll, najkrótszą drogą.
    transposed = ((-fifths * 7) % 12 + 12) % 12;
    if (transposed > 6) transposed -= 12;
    fifths = 0;
    for (const n of notes) n.midi += transposed;
    centre(notes, 'R', 72);
    centre(notes, 'L', 52);
    // Po przesunięciu ręce mogłyby trafić na ten sam klawisz albo się skrzyżować.
    const left = notes.filter((n) => n.hand === 'L');
    notes = notes.filter((n) => n.hand === 'L' || !left.some((l) => l.midi >= n.midi && n.slot < l.slot + l.length && n.slot + n.length > l.slot));
  }

  const origin = down + Math.floor((notes[0].slot - down) / bar) * bar;
  for (const n of notes) n.slot -= origin;
  joinGaps(notes, bar);
  return {
    notes: notes.map(({ ids, slot, length, midi, hand }) => ({ ids, slot, length, midi, hand })),
    fifths, meter, firstBeat: origin / PER_BEAT, transposed,
  };
}

/** Szuka granicy między rękami, która może się powoli przesuwać. */
function splitHands(notes: Placed[]): void {
  const slots = groupBySlot(notes);
  const LOW = 48, COUNT = 25;
  let cost = Array.from({ length: COUNT }, (_, i) => Math.abs(LOW + i - 60) * 0.1);
  const choices: number[][] = [];
  for (const group of slots) {
    const next: number[] = [], choice: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const split = LOW + i;
      let best = Infinity, bestFrom = 0;
      for (let j = 0; j < COUNT; j++) {
        const c = cost[j] + Math.abs(i - j) * 0.35;
        if (c < best) { best = c; bestFrom = j; }
      }
      const left = group.filter((n) => n.midi < split), right = group.filter((n) => n.midi >= split);
      const stretch = (hand: Placed[]): number => hand.length < 2 ? 0
        : Math.max(0, hand[hand.length - 1].midi - hand[0].midi - 12) + Math.max(0, hand.length - 4) * 3;
      next.push(best + stretch(left) * 1.5 + stretch(right) * 1.5 + Math.abs(split - 60) * 0.05);
      choice.push(bestFrom);
    }
    cost = next;
    choices.push(choice);
  }
  let i = cost.indexOf(Math.min(...cost));
  for (let s = slots.length - 1; s >= 0; s--) {
    for (const n of slots[s]) n.hand = n.midi < LOW + i ? 'L' : 'R';
    i = choices[s][i];
  }
}

function simplify<T extends Placed & { loudness: number }>(notes: T[], level: Level, meter: number, down: number): T[] {
  if (level === 'full') return notes;
  const keep = new Set<T>();
  const tops = groupBySlot(notes.filter((n) => n.hand === 'R')).map((g) => g[g.length - 1]);
  tops.forEach((n, i) => {
    // Niski dźwięk między dwoma wyższymi to zwykle akompaniament, a nie melodia.
    const dip = Math.min(tops[i - 1]?.midi ?? 0, tops[i + 1]?.midi ?? 0) - n.midi;
    if (level === 'medium' || dip < 5) keep.add(n);
  });
  // Lewa ręka: najniższy dźwięk co uderzenie, a w łatwej wersji co pół taktu (na 3/4 co takt).
  const span = level === 'medium' ? PER_BEAT : (meter === 3 ? 3 : 2) * PER_BEAT;
  const lowest = new Map<number, T>();
  for (const n of notes) {
    if (n.hand !== 'L') continue;
    const part = Math.floor((n.slot - down) / span);
    const now = lowest.get(part);
    if (!now || n.midi < now.midi) lowest.set(part, n);
  }
  for (const [part, n] of lowest) {
    if (level === 'easy') { n.slot = part * span + down; n.length = span; }
    keep.add(n);
  }
  return notes.filter((n) => keep.has(n)).sort((a, b) => a.slot - b.slot || a.midi - b.midi);
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Tonacja metodą Krumhansla: który profil najlepiej pasuje do użytych dźwięków. @param tune sama melodia ma mało dźwięków, więc liczy się też to, ile z nich leży poza gamą */
export function findKey(notes: Placed[], tune = false): number {
  const used = new Array<number>(12).fill(0);
  for (const n of notes) used[n.midi % 12] += Math.min(n.length, 8);
  const fit = (profile: number[], tonic: number): number => {
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / 12;
    const mu = mean(used), mp = mean(profile);
    let ab = 0, aa = 1e-9, bb = 1e-9;
    for (let i = 0; i < 12; i++) {
      const a = used[(i + tonic) % 12] - mu, b = profile[i] - mp;
      ab += a * b; aa += a * a; bb += b * b;
    }
    const start = profile === MAJOR ? tonic : tonic + 3;
    const outside = tune ? [1, 3, 6, 8, 10].reduce((sum, i) => sum + used[(start + i) % 12], 0) / (mu * 12) : 0;
    return ab / Math.sqrt(aa * bb) - outside * 3;
  };
  let best = -Infinity, major = 0;
  for (let tonic = 0; tonic < 12; tonic++) {
    if (fit(MAJOR, tonic) > best) { best = fit(MAJOR, tonic); major = tonic; }
    if (fit(MINOR, tonic) > best) { best = fit(MINOR, tonic); major = (tonic + 3) % 12; }
  }
  const fifths = (major * 7) % 12;
  return fifths > 6 ? fifths - 12 : fifths;
}

/** Przesuwa rękę o całe oktawy w wygodne miejsce klawiatury. */
function centre(notes: Placed[], hand: Hand, target: number): void {
  const mine = notes.filter((n) => n.hand === hand);
  if (!mine.length) return;
  const mean = mine.reduce((s, n) => s + n.midi, 0) / mine.length;
  const shift = Math.round((target - mean) / 12) * 12;
  for (const n of mine) n.midi += shift;
}

/** Jedna ręka to jeden głos: nuty jednej chwili trwają tak samo i kończą się przed następną. */
function joinGaps(notes: Placed[], bar: number): void {
  for (const hand of ['R', 'L'] as const) {
    const groups = groupBySlot(notes.filter((n) => n.hand === hand));
    groups.forEach((group, i) => {
      const next = groups[i + 1]?.[0].slot ?? Math.ceil((group[0].slot + 1) / bar) * bar;
      const room = next - group[0].slot;
      const played = Math.max(...group.map((n) => n.length));
      // Krótką przerwę wypełniamy, żeby zapis nie roił się od pauz.
      const length = room - played <= PER_BEAT ? room : played;
      for (const n of group) n.length = Math.max(1, Math.min(room, length));
    });
  }
}

function groupBySlot<T extends Placed>(notes: T[]): T[][] {
  const groups: T[][] = [];
  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && last[0].slot === n.slot) last.push(n);
    else groups.push([n]);
  }
  return groups;
}
