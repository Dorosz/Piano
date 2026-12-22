import { polishChords } from './chordNames';
import { LyricsEntry, OpenSheetMusicDisplay, type GraphicalNote, type MusicSheet, type Note } from 'opensheetmusicdisplay';
import type { PracticeState } from '../practice/WaitMode';
import { isPressed, noteName, staffHands } from '../score/loadScore';
import type { Hand, NoteEvent } from '../score/types';
import type { Spot } from '../emulator/touch';
import { Keyboard, fitCanvas, keyRange } from './keyboard';
import { theme } from './theme';
import { KeyLights, type Lesson, type View } from './View';

const NOTE_COLORING = { applyToNoteheads: true, applyToStem: true, applyToBeams: false, applyToFlag: true };
const SAME_TIME = 1e-3;

export class SheetView implements View {
  private root = document.createElement('div');
  private scroller = document.createElement('div');
  private paper = document.createElement('div');
  private canvas = document.createElement('canvas');
  private resize = new ResizeObserver(() => this.layoutKeyboard());
  private lights = new KeyLights();
  private lesson!: Lesson;
  private osmd!: OpenSheetMusicDisplay;
  private hands = new Map<number, Hand>();
  private keyboard!: Keyboard;

  /** Krok, na którym stoi kursor; wcześniejsze są już zielone. */
  private shownStep = 0;
  private colored: GraphicalNote[] = [];
  private scrollX = 0;

  async mount(el: HTMLElement, lesson: Lesson): Promise<void> {
    this.lesson = lesson;
    this.root.className = 'sheet';
    this.scroller.className = 'sheet-scroll';
    this.scroller.style.background = theme.sheet.background;
    this.paper.className = 'sheet-paper';
    this.canvas.className = 'sheet-keys';
    this.scroller.append(this.paper);
    this.root.append(this.scroller, ...(lesson.tab ? [] : [this.canvas]));
    // OSMD musi rysować w widocznym kontenerze o znanej szerokości.
    el.append(this.root);

    this.osmd = new OpenSheetMusicDisplay(this.paper, {
      backend: 'svg',
      autoResize: false,
      renderSingleHorizontalStaffline: true,
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawLyricist: false,
      drawCredits: false,
      drawPartNames: false,
      drawPartAbbreviations: false,
      cursorsOptions: [{ type: 0, color: theme.sheet.cursor, alpha: 0.45, follow: false }],
    });
    // Jedna zwrotka, żeby pięciolinia nie malała. Wszystkie są w podglądzie.
    await this.osmd.load(lesson.score.xml.replace(lesson.lyrics ? /<lyric[^>]*number="(?!1")[^"]*"[^]*?<\/lyric>/g : /<lyric[\s>][^]*?<\/lyric>/g, ''));
    polishChords();
    this.hands = staffHands(this.osmd.Sheet);
    // Obok partii pianina plik może mieć np. głos wokalny. Zajmowałby miejsce, więc go chowamy.
    for (const instrument of this.osmd.Sheet.Instruments) {
      if (!instrument.Staves.some((s) => this.hands.has(s.idInMusicSheet))) instrument.Visible = false;
    }
    if (lesson.noteNames) {
      addNoteNames(this.osmd.Sheet, this.hands);
      this.osmd.updateGraphic();
    }
    this.osmd.render();
    this.fitHeight();
    this.osmd.cursor.show();
    this.resetCursor();

    if (lesson.tab) return;
    this.layoutKeyboard();
    this.resize.observe(this.canvas);
  }

  spotAt(x: number, y: number): Spot | undefined {
    if (this.lesson.tab) return undefined;
    const box = this.canvas.getBoundingClientRect();
    return this.keyboard.at(x - box.left, y - box.top);
  }

  unmount(): void {
    this.resize.disconnect();
    this.osmd?.destroy();
    this.root.remove();
  }

  onHit(note: NoteEvent): void { this.lights.hit(note.midi); }
  onWrong(midi: number): void { this.lights.miss(midi); }

  render(state: PracticeState, dtMs: number): void {
    if (state.stepIndex !== this.shownStep) this.showStep(state.stepIndex);

    const target = Math.max(0, this.cursorX() - this.scroller.clientWidth / 3);
    this.scrollX += (target - this.scrollX) * (1 - Math.exp(-dtMs / 160));
    this.scroller.scrollLeft = this.scrollX;

    if (this.lesson.tab) return;
    this.lights.update(state, dtMs);
    this.keyboard.draw(this.lights);
  }

  /** Powiększa lub zmniejsza zapis tak, by obie pięciolinie zmieściły się na wysokość. */
  private fitHeight(): void {
    const height = this.paper.querySelector('svg')?.getBoundingClientRect().height ?? 0;
    if (!height) return;
    const zoom = Math.min(1.6, Math.max(0.45, this.scroller.clientHeight / height));
    if (Math.abs(zoom - 1) < 0.03) return;
    this.osmd.Zoom = zoom;
    this.osmd.render();
  }

  private showStep(index: number): void {
    if (index < this.shownStep) this.resetCursor();
    while (this.shownStep < index) {
      this.moveIteratorTo(this.lesson.steps[this.shownStep].beat);
      this.colorStep();
      this.shownStep++;
    }
    const next = this.lesson.steps[index];
    if (next) this.moveIteratorTo(next.beat);
    this.osmd.cursor.update();
  }

  private resetCursor(): void {
    this.uncolor();
    this.shownStep = 0;
    this.osmd.cursor.reset();
    const first = this.lesson.steps[0];
    if (first) this.moveIteratorTo(first.beat);
    this.osmd.cursor.update();
    this.scrollX = Math.max(0, this.cursorX() - this.scroller.clientWidth / 3);
  }

  /** Kursor zatrzymuje się też na pauzach, więc idziemy, aż dojdzie do właściwego miejsca. */
  private moveIteratorTo(beat: number): void {
    const it = this.osmd.cursor.Iterator;
    while (!it.EndReached && it.CurrentEnrolledTimestamp.RealValue * 4 < beat - SAME_TIME) {
      it.moveToNext();
      // Powtórka wraca do zagranych już taktów, więc zdejmujemy z nich kolor.
      if (it.backJumpOccurred) this.uncolor();
    }
  }

  private colorStep(): void {
    const { hand } = this.lesson;
    for (const note of this.osmd.cursor.GNotesUnderCursor()) {
      const noteHand = this.hands.get(note.sourceNote.ParentStaff.idInMusicSheet);
      if (!noteHand || note.sourceNote.isRest() || (hand !== 'both' && noteHand !== hand)) continue;
      note.setColor(theme.sheet.done, NOTE_COLORING);
      this.colored.push(note);
    }
  }

  private uncolor(): void {
    for (const note of this.colored) note.setColor('#000000', NOTE_COLORING);
    this.colored = [];
  }

  private cursorX(): number {
    return this.osmd.cursor.cursorElement.offsetLeft;
  }

  private layoutKeyboard(): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    const [low, high] = keyRange(this.lesson.score.notes.map((n) => n.midi));
    this.keyboard = new Keyboard(ctx, low, high, w, 0, h);
  }
}

/**
 * Wpisuje nazwy nut w miejsce tekstu piosenki. OSMD sam odsuwa wtedy pięciolinie i takty,
 * więc litery nie wchodzą na nuty. Akord to kilka „zwrotek”: litery w kolejności nut, od najwyższej.
 */
function addNoteNames(sheet: MusicSheet, hands: Map<number, Hand>): void {
  for (const instrument of sheet.Instruments) instrument.LyricVersesNumbers = [];
  for (const measure of sheet.SourceMeasures) {
    for (const column of measure.VerticalSourceStaffEntryContainers) {
      for (const staffEntry of column.StaffEntries) {
        if (!staffEntry) continue;
        for (const voice of staffEntry.VoiceEntries) voice.LyricsEntries.clear();
        if (!hands.has(staffEntry.ParentStaff.idInMusicSheet)) continue;

        const byKey = new Map<number, Note>();
        for (const voice of staffEntry.VoiceEntries) {
          for (const note of voice.Notes) if (isPressed(note)) byKey.set(note.halfTone, note);
        }
        const notes = [...byKey.values()].sort((a, b) => b.halfTone - a.halfTone);
        const parent = notes[0]?.ParentVoiceEntry;
        const verses = staffEntry.ParentStaff.ParentInstrument.LyricVersesNumbers;
        notes.forEach((note, i) => {
          const verse = String(i + 1);
          parent.LyricsEntries.setValue(verse, new LyricsEntry(noteName(note), verse, undefined!, parent));
          if (!verses.includes(verse)) verses.push(verse);
          measure.hasLyrics = true;
        });
        staffEntry.ParentStaff.ParentInstrument.HasLyrics ||= notes.length > 0;
      }
    }
  }
}
