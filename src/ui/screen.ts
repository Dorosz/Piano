import { createDock, emulatorToggle } from '../emulator/dock';
import { emulator } from '../emulator/emulator';
import type { Instrument } from '../settings';
import { button, el } from './dom';
import { Particles } from '../views/particles';
import { fitCanvas } from '../views/keyboard';

export interface Screen {
  root: HTMLElement;
  stop(): void;
  /** Tylko ekrany, które słuchają pianina. */
  noteOn?(midi: number, velocity: number): void;
  noteOff?(midi: number): void;
  pedal?(value: number): void;
  releaseAll?(): void;
}

/**
 * Rama ekranu: tytuł, znak włączonego mikrofonu, powrót, iskry i instrument na ekranie.
 * @param instrument czym się tu gra; brak, gdy ekran sam umieszcza instrument
 */
export function screenFrame(title: string, exit: () => void, instrument?: Instrument): {
  root: HTMLElement; body: HTMLElement; actions: HTMLElement;
  /** Czy ten widok czeka na granie; bez tego instrument na ekranie tylko zabiera miejsce. */
  play(wanted: boolean): void;
  setMic(on: boolean): void; burst(at: Element): void; stop(): void;
} {
  const mic = el('span', 'mic', '● mikrofon włączony');
  mic.hidden = true;
  let micOn = false;
  const showMic = (): void => { mic.hidden = !micOn || emulator.on; };
  const unsubscribe = emulator.subscribe(showMic);
  const toggle = emulatorToggle(instrument);
  const actions = el('div', 'row');
  const body = el('div', 'screen-body');
  const canvas = el('canvas', 'sparks');
  const root = el('div', 'screen',
    el('header', '', el('h1', '', title), mic, toggle.root, actions, button('Menu', exit)), body, canvas);
  const dock = instrument && createDock(instrument, (shown) => root.classList.toggle('docked', shown));
  if (dock) root.insertBefore(dock.root, canvas);

  let particles: Particles | undefined;
  let frame = 0, last = 0, until = 0;
  const draw = (now: number): void => {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);
    if (now > until) { frame = 0; return; }
    particles!.update(Math.min(50, now - last));
    last = now;
    particles!.draw(ctx);
    frame = requestAnimationFrame(draw);
  };
  return {
    root, body, actions,
    play: (wanted) => dock?.want(wanted),
    setMic: (on) => { micOn = on; showMic(); },
    burst(at) {
      particles ??= new Particles();
      const box = at.getBoundingClientRect();
      for (let i = 0; i < 90; i++) particles.spawn(box.left + box.width / 2, box.top + box.height / 2, box.width * 0.8);
      last = performance.now();
      until = last + 2600;
      if (!frame) frame = requestAnimationFrame(draw);
    },
    stop: () => { cancelAnimationFrame(frame); unsubscribe(); toggle.stop(); dock?.stop(); },
  };
}
