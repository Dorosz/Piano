import { emulatorToggle } from '../emulator/dock';
import { playByTouch } from '../emulator/touch';
import { Game } from '../practice/Game';
import { hardestMeasures, measureAt, stepsInMeasures } from '../practice/sections';
import { WaitMode } from '../practice/WaitMode';
import { buildSteps } from '../score/loadScore';
import type { Score } from '../score/types';
import type { Settings, ViewKind } from '../settings';
import type { Lesson, View } from '../views/View';
import { button, el } from './dom';
import { loopPanel } from './loopPanel';

/** Tyle czystych powtórzeń z rzędu kończy ćwiczenie fragmentu. */
const CLEAN_GOAL = 3;

export interface Player {
  root: HTMLElement;
  noteOn(midi: number): void;
  noteOff(midi: number): void;
  releaseAll(): void;
  stop(): void;
}

async function createView(kind: ViewKind): Promise<View> {
  return kind === 'falling'
    ? new (await import('../views/FallingView')).FallingView()
    : new (await import('../views/SheetView')).SheetView();
}

/** Ekran grania. `parent` musi być widoczny, bo widoki mierzą swój rozmiar. */
export async function openPlayer(
  parent: HTMLElement, score: Score, settings: Settings,
  callbacks: { exit(): void; changed(): void },
): Promise<Player> {
  const steps = buildSteps(score, settings.hand);
  if (!steps.length) {
    throw new Error(`Ten utwór nie ma nut dla ${settings.hand === 'L' ? 'lewej' : 'prawej'} ręki.`);
  }
  const lesson: Lesson = { score, steps, hand: settings.hand, noteNames: settings.noteNames };
  const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats));
  const game = settings.game ? new Game() : undefined;
  /** Pomyłki na krok: z nich wybieramy trudne miejsce. */
  const errors = new Map<number, number>();
  let looping = false;
  let cleanPasses = 0;
  let view: View | undefined;
  const mode = new WaitMode(steps, end, (score.bpm * settings.tempo) / 100, {
    onHit: (note) => view?.onHit(note, game?.state.level),
    onWrong: (midi) => {
      errors.set(mode.state.stepIndex, (errors.get(mode.state.stepIndex) ?? 0) + 1);
      game?.miss();
      refreshHud();
      view?.onWrong(midi);
    },
    onStep: (step, waitedMs) => {
      if (!game) return;
      const levelUp = game.step(step.notes.length, waitedMs);
      refreshHud();
      if (!levelUp) return;
      view?.celebrate?.(game.state.level);
      cheer(`${game.state.streak} pod rząd! Punkty ×${game.state.level}`);
    },
    onLoop: (clean) => {
      cleanPasses = clean ? cleanPasses + 1 : 0;
      loopButton.textContent = `Powtarzam: czysto ${cleanPasses} z ${CLEAN_GOAL}`;
      if (cleanPasses < CLEAN_GOAL) return;
      cleanPasses = 0;
      showOverlay(mastered);
    },
  });

  const hud = el('div', 'hud');
  hud.hidden = !game;
  const refreshHud = (): void => {
    if (!game) return;
    const { points, streak, level } = game.state;
    hud.dataset.level = String(level);
    hud.replaceChildren(el('b', '', String(points)), el('span', '', streak > 1 ? `seria ${streak}${level > 1 ? ` · ×${level}` : ''}` : 'punkty'));
  };
  refreshHud();
  const cheers = el('div', 'cheers');
  const cheer = (text: string): void => {
    const p = el('p', '', text);
    p.addEventListener('animationend', () => p.remove());
    cheers.replaceChildren(p);
  };

  const stage = el('div', 'stage');
  const loading = el('div', 'overlay', el('p', '', 'Rysuję nuty…'));
  let overlay: HTMLElement | undefined;
  const showOverlay = (next?: HTMLElement): void => {
    overlay?.remove();
    overlay = next;
    if (next) root.append(next);
  };
  const restart = (): void => {
    showOverlay();
    stopLoop();
    mode.restart();
    game?.restart();
    errors.clear();
    finished = false;
    refreshHud();
  };
  const stopLoop = (): void => {
    looping = false;
    cleanPasses = 0;
    mode.setLoop();
    loopButton.textContent = 'Powtarzaj';
    loopButton.setAttribute('aria-pressed', 'false');
  };
  const startLoop = (from: number, to: number): void => {
    const range = stepsInMeasures(steps, score.measureBeats, from, to);
    if (!range) {
      showOverlay(el('div', 'overlay', el('p', '', 'W tych taktach nie ma nut dla wybranej ręki.'), button('Wróć', () => openLoopPanel())));
      return;
    }
    showOverlay();
    looping = true;
    finished = false;
    cleanPasses = 0;
    lastLoop = [from, to];
    mode.setLoop(...range);
    loopButton.textContent = `Powtarzam: czysto 0 z ${CLEAN_GOAL}`;
    loopButton.setAttribute('aria-pressed', 'true');
  };
  let lastLoop: [number, number] | undefined;
  const openLoopPanel = (): void => {
    const now = measureAt(score.measureBeats, mode.state.playheadBeat);
    const [from, to] = looping && lastLoop ? lastLoop : [now, Math.min(now + 1, score.measureBeats.length - 1)];
    showOverlay(loopPanel(score.measureBeats.length, from, to, looping, {
      start: startLoop, off: () => { stopLoop(); showOverlay(); }, close: () => showOverlay(),
    }));
  };
  const loopButton = button('Powtarzaj', openLoopPanel);
  const mastered = el('div', 'overlay', el('p', 'done', `${CLEAN_GOAL} razy bez pomyłki. Umiesz to!`),
    el('div', 'row', button('Graj dalej', () => { stopLoop(); showOverlay(); }, 'primary'),
      button('Jeszcze raz', () => showOverlay()), button('Od początku', restart)));

  let finished = false;
  const showEnd = (): void => {
    finished = true;
    const box = el('div', 'overlay', el('p', 'done', 'Koniec utworu'));
    if (game) {
      const { stars, points, bestStreak } = game.result();
      const key = `${score.title}|${settings.hand}`;
      const record = settings.records?.[key] ?? 0;
      if (points > record) {
        settings.records = { ...settings.records, [key]: points };
        callbacks.changed();
      }
      box.append(el('p', 'stars', '★'.repeat(stars), el('span', '', '★'.repeat(3 - stars))),
        el('p', '', `${points} punktów, najdłuższa seria ${bestStreak}. ${points > record ? (record ? `Nowy rekord! Poprzedni: ${record}.` : 'To Twój pierwszy rekord!') : `Rekord: ${record}.`}`));
    }
    const hard = hardestMeasures(errors, steps, score.measureBeats);
    box.append(el('div', 'row', button('Od początku', restart, 'primary'),
      ...(hard ? [button(`Poćwicz trudne miejsce (takty ${hard[0] + 1}–${hard[1] + 1})`, () => startLoop(...hard))] : []),
      button('Menu', () => callbacks.exit())));
    showOverlay(box);
  };

  const toggle = emulatorToggle('piano');
  const stopTouch = playByTouch(stage, 'piano', (x, y) => view?.spotAt?.(x, y));
  const bar = el('div', 'player-bar',
    toggle.root,
    button('Od początku', restart),
    loopButton,
    button('Zmień widok', () => {
      if (!loading.hidden) return;
      settings.view = settings.view === 'falling' ? 'sheet' : 'falling';
      callbacks.changed();
      void show(settings.view);
    }),
    button('Menu', () => callbacks.exit()));
  const root = el('div', 'player', stage, hud, cheers, bar, loading);
  parent.append(root);

  let stopped = false;
  const show = async (kind: ViewKind): Promise<void> => {
    view?.unmount();
    view = undefined;
    loading.hidden = false;
    // Dwie klatki, żeby napis zdążył się pokazać przed długim rysowaniem.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const next = await createView(kind);
    if (stopped) return;
    try {
      await next.mount(stage, lesson);
    } catch (e) {
      console.error(e);
      next.unmount();
      if (kind === 'sheet') {
        loading.replaceChildren(el('p', '', 'Nie udało się narysować tej pięciolinii.'),
          button('Pokaż spadające nuty', () => {
            loading.replaceChildren(el('p', '', 'Rysuję nuty…'));
            settings.view = 'falling';
            callbacks.changed();
            void show('falling');
          }), button('Menu', () => callbacks.exit()));
        return;
      }
      throw e;
    }
    if (stopped) { next.unmount(); return; }
    view = next;
    loading.hidden = true;
  };

  let frame = 0;
  let last = performance.now();
  const loop = (now: number): void => {
    // Po powrocie z tła przerwa mogłaby przeskoczyć kawał utworu.
    const dt = Math.min(100, Math.max(0, now - last));
    last = now;
    if (view) {
      // Pod otwartym oknem utwór stoi.
      if (!overlay) mode.tick(dt);
      view.render(mode.state, dt);
      if (mode.ended && !finished) showEnd();
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
  void show(settings.view);

  return {
    root,
    noteOn: (midi) => { if (view && !overlay) mode.noteOn(midi); },
    noteOff: (midi) => mode.noteOff(midi),
    releaseAll: () => mode.state.pressedKeys.clear(),
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      toggle.stop();
      stopTouch();
      view?.unmount();
      root.remove();
    },
  };
}
