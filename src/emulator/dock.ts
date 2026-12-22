import { drawFluteKey } from '../flute/drawings';
import { FLUTE_NOTES } from '../flute/fingering';
import { STRINGS } from '../guitar/strings';
import { TINES, digit } from '../kalimba/tines';
import { midiName } from '../mic/pitch';
import type { Instrument } from '../settings';
import { button, el } from '../ui/dom';
import { Keyboard, fitCanvas } from '../views/keyboard';
import { drawReal, drawString, real, tint } from '../views/real';
import { theme } from '../views/theme';
import { emulator } from './emulator';
import { playByTouch, type Spot } from './touch';

const NAMES: Record<Instrument, string> = { piano: 'Pianino', guitar: 'Gitara', kalimba: 'Kalimba', flute: 'Flet' };
const FRETS = 12;
const none = new Set<number>();
const C = theme.drawing;

/** Przycisk, który włącza i wyłącza instrument na ekranie. */
export function emulatorToggle(instrument?: Instrument): { root: HTMLButtonElement; stop(): void } {
  const root = button(`${instrument ? NAMES[instrument] : 'Instrument'} na ekranie`, () => emulator.set(!emulator.on), 'on-screen');
  const show = (): void => root.setAttribute('aria-pressed', String(emulator.on));
  show();
  return { root, stop: emulator.subscribe(show) };
}

interface Face { draw(ctx: CanvasRenderingContext2D, w: number, h: number, lit: Set<number>): void; at(x: number, y: number): Spot | undefined }

function pianoFace(low: () => number): Face {
  let board: Keyboard | undefined;
  return {
    draw(ctx, w, h, lit) {
      board = new Keyboard(ctx, low(), low() + 36, w, 0, h);
      board.draw({ lit, pressed: none, expected: none, wrong: new Map(), timeMs: 0 });
    },
    at: (x, y) => board?.at(x, y),
  };
}

function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string): void {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** Gryf: struna 1 u góry jak w tabulaturze, po lewej struny puste. */
function guitarFace(): Face {
  let cell = 1, row = 1;
  const HEAD = 16;
  return {
    draw(ctx, w, h, lit) {
      cell = w / (FRETS + 1);
      row = (h - HEAD) / 6;
      if (real.on) drawReal(ctx, 'neck', 0, HEAD, w, h - HEAD);
      else {
        ctx.fillStyle = C.neck;
        ctx.fillRect(cell, HEAD, w, h);
      }
      for (let f = 0; f <= FRETS; f++) {
        label(ctx, String(f), (f + 0.5) * cell, HEAD / 2, 12, C.muted);
        if (real.on) continue;
        ctx.fillStyle = f ? C.fret : C.nut;
        ctx.fillRect((f + 1) * cell - (f ? 1 : 3), HEAD, f ? 2 : 5, h);
      }
      for (const s of STRINGS) {
        const y = HEAD + (s.no - 0.5) * row;
        if (real.on) drawString(ctx, s.no, cell * 0.7, y, w, [...lit].some((id) => Math.floor(id / 100) === s.no));
        else {
          ctx.fillStyle = C.string;
          ctx.fillRect(cell * 0.7, y - s.no * 0.3, w, 1 + s.no * 0.6);
        }
        label(ctx, `${s.no} ${s.name}`, cell * 0.38, y, 14, C.text);
        for (let f = 0; f <= FRETS; f++) {
          if (!lit.has(s.no * 100 + f)) continue;
          ctx.fillStyle = C.active;
          ctx.beginPath();
          ctx.arc((f + 0.5) * cell, y, Math.min(row * 0.48, 13), 0, 7);
          ctx.fill();
        }
      }
    },
    at(x, y) {
      const no = Math.floor((y - HEAD) / row) + 1, fret = Math.floor(x / cell);
      const s = STRINGS.find((o) => o.no === no);
      return s && fret >= 0 && fret <= FRETS ? { id: no * 100 + fret, midi: s.midi + fret, voice: no } : undefined;
    },
  };
}

function kalimbaFace(): Face {
  let col = 1;
  return {
    draw(ctx, w, h, lit) {
      col = w / TINES.length;
      if (real.on) drawReal(ctx, 'wood', 0, 0, w, h);
      else {
        ctx.fillStyle = C.wood;
        ctx.fillRect(0, 0, w, h);
      }
      TINES.forEach((midi, i) => {
        // Jak w prawdziwej kalimbie: im bliżej środka, tym dłuższy języczek.
        const end = h - 4 - Math.abs(i - 8) * h * 0.022, x = (i + 0.5) * col;
        if (real.on) {
          ctx.fillStyle = theme.real.stringShadow;
          ctx.fillRect(x - col * 0.36 + 3, 0, col * 0.76, end - 4);
          drawReal(ctx, 'tine', x - col * 0.4, -4, col * 0.8, end + 4);
          if (lit.has(midi)) tint(ctx, C.active, 0.9, x - col * 0.4, 0, col * 0.8, end - 2);
        } else {
          ctx.fillStyle = lit.has(midi) ? C.active : C.string;
          ctx.fillRect(x - col * 0.42, 0, col * 0.84, end);
        }
        label(ctx, digit(midi), x, end - 33, 14, C.hole);
        label(ctx, midiName(midi), x, end - 14, 15, C.hole);
      });
      if (real.on) { drawReal(ctx, 'rod', 0, 7, w, 9); return; }
      ctx.fillStyle = C.nut;
      ctx.fillRect(0, 8, w, 7);
    },
    at(x) {
      const midi = TINES[Math.floor(x / col)];
      return midi === undefined ? undefined : { id: midi, midi };
    },
  };
}

/** Klawisz to dźwięk z narysowanym chwytem: ośmiu otworów naraz nie da się wygodnie zakryć na ekranie. */
function fluteFace(): Face {
  let col = 1;
  return {
    draw(ctx, w, h, lit) {
      col = w / FLUTE_NOTES.length;
      FLUTE_NOTES.forEach((midi, i) => drawFluteKey(ctx, midi, i * col + 2, 0, col - 4, h, lit.has(midi) ? C.active : C.nut));
    },
    at(x) {
      const midi = FLUTE_NOTES[Math.floor(x / col)];
      return midi === undefined ? undefined : { id: midi, midi };
    },
  };
}

/** Instrument u dołu ekranu. Widoczny tylko, gdy opcja jest włączona i ekran go potrzebuje. */
export function createDock(instrument: Instrument, onShow: (shown: boolean) => void): { root: HTMLElement; want(wanted: boolean): void; stop(): void } {
  const canvas = el('canvas');
  const root = el('div', `dock ${instrument}`, canvas);
  let low = 48, wanted = true;
  let liftPedal = (): void => {};
  let lit = new Set<number>();
  let fade = 0;
  const face = instrument === 'piano' ? pianoFace(() => low) : instrument === 'guitar' ? guitarFace() : instrument === 'flute' ? fluteFace() : kalimbaFace();
  const draw = (): void => {
    if (!root.isConnected || root.hidden) return;
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);
    face.draw(ctx, w, h, lit);
  };
  const light = (spots: Spot[]): void => {
    clearTimeout(fade);
    const next = new Set(spots.map((s) => s.id));
    // Krótkie stuknięcie też ma być widać.
    if (!next.size && instrument !== 'piano' && instrument !== 'flute') { fade = window.setTimeout(() => { lit = next; draw(); }, 200); return; }
    lit = next;
    draw();
  };
  const stopTouch = playByTouch(canvas, instrument, (x, y) => {
    const box = canvas.getBoundingClientRect();
    return x < box.left || x > box.right ? undefined : face.at(x - box.left, y - box.top);
  }, light);

  if (instrument === 'piano') {
    const move = (by: number): void => { emulator.releasePiano(); low = Math.max(24, Math.min(72, low + by)); draw(); };
    let down = false;
    const pedal = button('Pedał', () => { down = !down; pedal.setAttribute('aria-pressed', String(down)); emulator.pedal(down); });
    pedal.setAttribute('aria-pressed', 'false');
    const lower = button('◀', () => move(-12)), higher = button('▶', () => move(12));
    lower.setAttribute('aria-label', 'Niższe klawisze');
    higher.setAttribute('aria-label', 'Wyższe klawisze');
    liftPedal = () => { if (down) pedal.click(); };
    root.append(el('div', 'dock-side', el('div', 'segmented', lower, higher), pedal));
  }

  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  const show = (): void => {
    root.hidden = !(wanted && emulator.on);
    if (root.hidden) { emulator.releasePiano(); emulator.hush(); liftPedal(); }
    onShow(!root.hidden);
    draw();
  };
  const unsubscribe = emulator.subscribe(show);
  show();
  return {
    root,
    want(next) { wanted = next; show(); },
    stop() { clearTimeout(fade); unsubscribe(); stopTouch(); resize.disconnect(); liftPedal(); },
  };
}
