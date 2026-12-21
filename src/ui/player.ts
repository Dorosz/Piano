import { WaitMode } from '../practice/WaitMode';
import { buildSteps } from '../score/loadScore';
import type { Score } from '../score/types';
import type { Settings, ViewKind } from '../settings';
import type { Lesson, View } from '../views/View';
import { button, el } from './dom';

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
  let view: View | undefined;
  const mode = new WaitMode(steps, end, (score.bpm * settings.tempo) / 100, {
    onHit: (note) => view?.onHit(note),
    onWrong: (midi) => view?.onWrong(midi),
  });

  const stage = el('div', 'stage');
  const loading = el('div', 'overlay', el('p', '', 'Rysuję nuty…'));
  const restart = (): void => { mode.restart(); done.hidden = true; };
  const done = el('div', 'overlay', el('p', 'done', 'Koniec utworu'),
    el('div', 'row', button('Od początku', restart, 'primary'), button('Menu', () => callbacks.exit())));
  done.hidden = true;
  const bar = el('div', 'player-bar',
    button('Od początku', restart),
    button('Zmień widok', () => {
      if (!loading.hidden) return;
      settings.view = settings.view === 'falling' ? 'sheet' : 'falling';
      callbacks.changed();
      void show(settings.view);
    }),
    button('Menu', () => callbacks.exit()));
  const root = el('div', 'player', stage, bar, loading, done);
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
      mode.tick(dt);
      view.render(mode.state, dt);
      if (mode.ended) done.hidden = false;
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
  void show(settings.view);

  return {
    root,
    noteOn: (midi) => { if (view) mode.noteOn(midi); },
    noteOff: (midi) => mode.noteOff(midi),
    releaseAll: () => mode.state.pressedKeys.clear(),
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      view?.unmount();
      root.remove();
    },
  };
}
