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

/** Rama ekranu: tytuł, znak włączonego mikrofonu, powrót i iskry. */
export function screenFrame(title: string, exit: () => void): {
  root: HTMLElement; body: HTMLElement; actions: HTMLElement;
  setMic(on: boolean): void; burst(at: Element): void; stop(): void;
} {
  const mic = el('span', 'mic', '● mikrofon włączony');
  mic.hidden = true;
  const actions = el('div', 'row');
  const body = el('div', 'screen-body');
  const canvas = el('canvas', 'sparks');
  const root = el('div', 'screen',
    el('header', '', el('h1', '', title), mic, actions, button('Menu', exit)), body, canvas);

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
    setMic: (on) => { mic.hidden = !on; },
    burst(at) {
      particles ??= new Particles();
      const box = at.getBoundingClientRect();
      for (let i = 0; i < 90; i++) particles.spawn(box.left + box.width / 2, box.top + box.height / 2, box.width * 0.8);
      last = performance.now();
      until = last + 2600;
      if (!frame) frame = requestAnimationFrame(draw);
    },
    stop: () => cancelAnimationFrame(frame),
  };
}
