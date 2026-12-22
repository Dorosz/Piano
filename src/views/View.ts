import type { PracticeState } from '../practice/WaitMode';
import type { HandChoice, NoteEvent, Score, Step } from '../score/types';
import type { Spot } from '../emulator/touch';
import type { KeyStyle } from './keyboard';
import { theme } from './theme';

/** Wszystko, co widok musi wiedzieć o ćwiczeniu, zanim zacznie rysować. */
export interface Lesson { score: Score; steps: Step[]; hand: HandChoice; noteNames: boolean; /** Słowa pod nutami na pięciolinii. */ lyrics?: boolean; /** Tabulatura gitary: bez klawiatury pod nutami. */ tab?: boolean }

export interface View {
  mount(el: HTMLElement, lesson: Lesson): Promise<void>;
  render(state: PracticeState, dtMs: number): void;
  /** @param level 1–4: im dłuższa seria w zabawie, tym mocniejszy efekt; bez zabawy zawsze 1 */
  onHit(note: NoteEvent, level?: number): void;
  /** Fala świateł na nowy poziom serii. */
  celebrate?(level: number): void;
  onWrong(midi: number): void;
  /** Klawisz lub języczek pod palcem (współrzędne ekranu), gdy gra się na ekranie. */
  spotAt?(x: number, y: number): Spot | undefined;
  unmount(): void;
}

/** Podświetlenia klawiatury wspólne dla obu widoków. */
export class KeyLights implements KeyStyle {
  lit = new Set<number>();
  pressed = new Set<number>();
  expected = new Set<number>();
  wrong = new Map<number, number>();
  timeMs = 0;

  hit(midi: number): void { this.lit.add(midi); }
  miss(midi: number): void { this.wrong.set(midi, theme.keyboard.wrongMs); }

  update(state: PracticeState, dtMs: number): void {
    this.timeMs += dtMs;
    this.pressed = state.pressedKeys;
    this.expected = state.expectedKeys;
    for (const midi of this.lit) if (!state.pressedKeys.has(midi)) this.lit.delete(midi);
    for (const [midi, left] of this.wrong) {
      if (left <= dtMs) this.wrong.delete(midi);
      else this.wrong.set(midi, left - dtMs);
    }
  }
}
