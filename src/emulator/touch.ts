import type { Instrument } from '../settings';
import { emulator } from './emulator';

/** Miejsce pod palcem. `id` rozróżnia np. progi tej samej struny. */
export interface Spot { id: number; midi: number; velocity?: number; voice?: number }

/**
 * Wiele palców naraz. Przesunięcie na sąsiedni klawisz lub strunę gra dalej, jak na prawdziwym instrumencie.
 * @returns funkcja sprzątająca
 */
export function playByTouch(area: HTMLElement, kind: Instrument, spotAt: (x: number, y: number) => Spot | undefined, onChange: (down: Spot[]) => void = () => {}): () => void {
  const fingers = new Map<number, Spot | undefined>();
  const end = new AbortController();
  const press = (spot?: Spot): void => {
    if (!spot) return;
    if (kind === 'piano') emulator.keyDown(spot.midi, spot.velocity ?? 80);
    else if (kind === 'flute') emulator.blow(spot.midi);
    else emulator.pluck(kind, spot.midi, spot.voice ?? spot.midi);
  };
  const release = (spot?: Spot): void => {
    if (!spot || (kind !== 'piano' && kind !== 'flute') || [...fingers.values()].some((s) => s?.midi === spot.midi)) return;
    if (kind === 'flute') emulator.hush(spot.midi);
    else emulator.keyUp(spot.midi);
  };
  const changed = (): void => onChange([...fingers.values()].filter((s) => s !== undefined));
  const on = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', run: (e: PointerEvent) => void): void =>
    area.addEventListener(type, (e) => { if (emulator.on) run(e); }, { signal: end.signal });
  const lift = (e: PointerEvent): void => {
    const spot = fingers.get(e.pointerId);
    if (!fingers.delete(e.pointerId)) return;
    release(spot);
    changed();
  };
  on('pointerdown', (e) => {
    const spot = spotAt(e.clientX, e.clientY);
    if (!spot) return;
    e.preventDefault();
    area.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, spot);
    press(spot);
    changed();
  });
  on('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const old = fingers.get(e.pointerId), spot = spotAt(e.clientX, e.clientY);
    if (spot?.id === old?.id) return;
    fingers.set(e.pointerId, spot);
    release(old);
    press(spot);
    changed();
  });
  on('pointerup', lift);
  on('pointercancel', lift);
  return () => {
    end.abort();
    fingers.clear();
    if (kind === 'piano') emulator.releasePiano();
    if (kind === 'flute') emulator.hush();
  };
}
