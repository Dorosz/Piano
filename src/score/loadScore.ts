import { strFromU8, unzipSync } from 'fflate';
import {
  IXmlElement, MusicPartManagerIterator, MusicSheetReader, TieTypes,
  type MusicSheet, type Note, type Tie,
} from 'opensheetmusicdisplay';
import type { Hand, HandChoice, NoteEvent, Score, Step } from './types';

const DEFAULT_BPM = 80;
/** Nuty bliższe niż tyle ćwierćnut uznajemy za jednoczesne (błędy zaokrągleń trioli). */
const SAME_TIME = 1e-3;

/** Czyta .musicxml, .xml i .mxl. Rzuca Error z komunikatem dla użytkownika. */
export function loadScore(data: Uint8Array | string, fileName = 'Utwór'): Score {
  const xml = typeof data === 'string' ? data : toXml(data);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Plik jest uszkodzony albo nie jest plikiem MusicXML.');
  const root = doc.documentElement;
  if (root.nodeName === 'score-timewise') {
    throw new Error('Ten rodzaj MusicXML (timewise) nie jest obsługiwany. Wyeksportuj plik ponownie z MuseScore.');
  }
  if (root.nodeName !== 'score-partwise') throw new Error('To nie jest plik MusicXML z nutami.');

  const reader = new MusicSheetReader();
  let sheet: MusicSheet | undefined;
  try {
    sheet = reader.createMusicSheet(new IXmlElement(root), fileName);
  } catch (e) {
    console.error(e);
  }
  if (!sheet) {
    console.error(reader.ReadingError);
    throw new Error('Nie udało się odczytać nut. Otwórz plik w MuseScore i wyeksportuj go ponownie do MusicXML.');
  }

  const { notes, measureBeats } = readNotes(sheet);
  if (!notes.length) throw new Error('W tym pliku nie ma żadnych nut do zagrania.');
  const title = root.querySelector('work > work-title')?.textContent?.trim()
    || root.querySelector('movement-title')?.textContent?.trim()
    || fileName.replace(/\.(musicxml|xml|mxl)$/i, '');
  return { title, bpm: readBpm(root), notes, measureBeats, xml };
}

/** Która ręka gra daną pięciolinię; undefined, gdy to nie jest partia pianina (np. głos wokalny). */
export function staffHands(sheet: MusicSheet): Map<number, Hand> {
  const piano = sheet.Instruments.find((i) => i.Staves.length >= 2);
  const staves = piano ? piano.Staves : sheet.Instruments.flatMap((i) => i.Staves);
  return new Map(staves.map((s, i) => [s.idInMusicSheet, i === 0 ? 'R' : 'L']));
}

/** Kroki wymagane dla wybranej ręki. */
export function buildSteps(score: Score, hand: HandChoice): Step[] {
  const steps: Step[] = [];
  for (const note of score.notes) {
    if (hand !== 'both' && note.hand !== hand) continue;
    const last = steps[steps.length - 1];
    if (last && note.startBeat - last.beat < SAME_TIME) last.notes.push(note);
    else steps.push({ index: steps.length, beat: note.startBeat, notes: [note] });
  }
  return steps;
}

function readNotes(sheet: MusicSheet): { notes: NoteEvent[]; measureBeats: number[] } {
  const hands = staffHands(sheet);
  const found = new Map<string, Omit<NoteEvent, 'id'>>();
  const measureBeats: number[] = [];
  const it = new MusicPartManagerIterator(sheet);

  for (; !it.EndReached; it.moveToNext()) {
    // „Enrolled” to czas z rozwiniętymi powtórkami, ułamek całej nuty.
    const beat = it.CurrentEnrolledTimestamp.RealValue * 4;
    const measureBeat = beat - it.CurrentRelativeInMeasureTimestamp.RealValue * 4;
    const lastMeasure = measureBeats[measureBeats.length - 1];
    if (lastMeasure === undefined || measureBeat - lastMeasure > SAME_TIME) measureBeats.push(measureBeat);

    for (const entry of it.CurrentVoiceEntries ?? []) {
      if (entry.IsGrace) continue;
      for (const note of entry.Notes) {
        const hand = hands.get(note.ParentStaff.idInMusicSheet);
        if (!hand || !isPlayable(note)) continue;
        const tie = simpleTie(note);
        if (tie && tie.StartNote !== note) continue;
        const durationBeats = (tie ? tie.Duration : note.Length).RealValue * 4;
        const midi = note.halfTone + 12;
        // Dwa głosy na tym samym klawiszu to jedno naciśnięcie.
        const key = `${hand}:${midi}:${Math.round(beat / SAME_TIME)}`;
        const same = found.get(key);
        if (same) same.durationBeats = Math.max(same.durationBeats, durationBeats);
        else found.set(key, { midi, hand, name: noteName(note), startBeat: beat, durationBeats });
      }
    }
  }
  const notes = [...found.values()]
    .sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi)
    .map((n, id) => ({ id, ...n }));
  return { notes, measureBeats };
}

/** Pierwsze tempo w pliku, w ćwierćnutach na minutę. OSMD ustala je dopiero przy rysowaniu, więc czytamy XML. */
function readBpm(root: Element): number {
  const sound = Number(root.querySelector('sound[tempo]')?.getAttribute('tempo'));
  if (sound > 0) return sound;
  const mark = root.querySelector('metronome');
  const perMinute = parseFloat(mark?.querySelector('per-minute')?.textContent ?? '');
  if (!(perMinute > 0)) return DEFAULT_BPM;
  const unit = { whole: 4, half: 2, eighth: 0.5, '16th': 0.25 }[mark!.querySelector('beat-unit')?.textContent ?? ''] ?? 1;
  return perMinute * unit * (mark!.querySelector('beat-unit-dot') ? 1.5 : 1);
}

const simpleTie = (note: Note): Tie | undefined => note.NoteTies.find((t) => t.Type === TieTypes.SIMPLE);

/** Czy w tym miejscu naciska się klawisz (a nie np. przedłuża nutę związaną łukiem). */
export function isPressed(note: Note): boolean {
  const tie = simpleTie(note);
  return isPlayable(note) && (!tie || tie.StartNote === note);
}

/** Nazwa używana w Polsce: H zamiast B, a B to obniżone H. */
export function noteName(note: Note): string {
  const pitch = note.TransposedPitch ?? note.Pitch;
  const step = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'H' }[pitch.FundamentalNote as number]!;
  const shift = Math.round(pitch.AccidentalHalfTones);
  if (shift >= 0) return step + 'is'.repeat(shift);
  if (step === 'H' && shift === -1) return 'B';
  // Es i As zamiast „Ees” i „Aes”.
  return step + (step === 'E' || step === 'A' ? 's' : 'es') + 'es'.repeat(-shift - 1);
}

function isPlayable(note: Note): boolean {
  return !note.isRest() && !!note.Pitch && !note.IsGraceNote && !note.IsCueNote && note.PrintObject;
}

function toXml(data: Uint8Array): string {
  if (data[0] === 0x50 && data[1] === 0x4b) return unpackMxl(data);
  if (strFromU8(data.subarray(0, 4), true) === 'MThd') {
    throw new Error('To jest plik MIDI. Aplikacja czyta MusicXML (.musicxml, .xml, .mxl).');
  }
  return decode(data);
}

function unpackMxl(data: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error('Plik .mxl jest uszkodzony.');
  }
  const container = files['META-INF/container.xml'];
  const path = container && /full-path\s*=\s*["']([^"']+)["']/.exec(decode(container))?.[1];
  const file = (path && files[path])
    || Object.entries(files).find(([n]) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith('META-INF/'))?.[1];
  if (!file) throw new Error('W tym pliku .mxl nie ma nut.');
  return decode(file);
}

function decode(data: Uint8Array): string {
  const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le'
    : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(data);
}
