import { createDock, emulatorToggle } from '../emulator/dock';
import { emulator } from '../emulator/emulator';
import { playByTouch } from '../emulator/touch';
import { Game } from '../practice/Game';
import { tabXml } from '../guitar/tab';
import { fitTo } from '../practice/fit';
import { measureAt, stepsInMeasures } from '../practice/sections';
import { addPlay, hardest, mastered, SPEEDS } from '../practice/trouble';
import { WaitMode } from '../practice/WaitMode';
import { listenTo } from '../mic/listen';
import { chordLabel } from '../score/text';
import { buildSteps } from '../score/steps';
import type { PartNote } from '../duet/parts';
import { STRINGS } from '../guitar/strings';
import type { Score } from '../score/types';
import type { Settings, ViewKind } from '../settings';
import type { Lesson, View } from '../views/View';
import { button, el } from './dom';
import { loopPanel } from './loopPanel';
import { lyricsBar } from './lyrics';

/** Tyle czekania na dźwięk znaczy, że ręka go szukała. Z mikrofonem dłużej, bo czasem trzeba powtórzyć. */
const LONG_WAIT_MS = 1800, LONG_WAIT_MIC_MS = 3500;
/** O tylu utworach pamiętamy trudne takty. */
const REMEMBERED = 60;
/** „takt 3” albo „takty 3–5”. */
const bars = (word: string, from: number, to: number): string => from === to ? `${word} ${from + 1}` : `${word}y ${from + 1}–${to + 1}`;

export interface Player {
  root: HTMLElement;
  noteOn(midi: number): void;
  noteOff(midi: number): void;
  releaseAll(): void;
  stop(): void;
}

/** Ekran grania. `parent` musi być widoczny, bo widoki mierzą swój rozmiar. */
export async function openPlayer(
  parent: HTMLElement, source: Score, settings: Settings,
  callbacks: { exit(): void; changed(): void },
): Promise<Player> {
  const { instrument } = settings;
  const part = instrument === 'guitar' ? settings.guitarPart ?? 'melody' : 'melody';
  const fitted = instrument === 'piano' ? undefined : fitTo(source, instrument, part);
  if (instrument !== 'piano' && !fitted) {
    throw new Error(part !== 'melody' ? 'Ten utwór nie ma akordów. Wybierz melodię albo inny utwór.'
      : `${instrument === 'kalimba' ? 'Kalimba' : 'Flet'} nie ma wszystkich dźwięków tego utworu. Wybierz inny.`);
  }
  const score = fitted?.score ?? source;
  const hand = fitted ? 'both' : settings.hand;
  const steps = buildSteps(score, hand);
  if (!steps.length) {
    throw new Error(`Ten utwór nie ma nut dla ${settings.hand === 'L' ? 'lewej' : 'prawej'} ręki.`);
  }
  const lyrics = settings.lyrics === false ? undefined : lyricsBar(score);
  const lesson: Lesson = { score, steps, hand, noteNames: settings.noteNames, lyrics: !!lyrics };
  /** Drugi widok gitary to nuty z tabulaturą. Uderzenia widać tylko na strunach. */
  const hasSheet = instrument === 'piano' || (instrument === 'guitar' && part !== 'strum');
  const kindNow = (): ViewKind => !hasSheet ? 'falling' : instrument === 'piano' ? settings.view : settings.guitarView ?? 'falling';
  const saveKind = (kind: ViewKind): void => {
    if (instrument === 'piano') settings.view = kind; else settings.guitarView = kind;
    callbacks.changed();
  };
  const createView = async (kind: ViewKind): Promise<View> => {
    if (instrument !== 'piano' && kind === 'falling') {
      const chords = score.chords?.map((c, i, all): [string, number, number] => [chordLabel({ root: c.root, minor: c.minor }), c.beat, (all[i + 1]?.beat ?? end) - c.beat]);
      return new (await import('../views/LaneView')).LaneView(instrument, chords);
    }
    return kind === 'falling'
      ? new (await import('../views/FallingView')).FallingView()
      : new (await import('../views/SheetView')).SheetView();
  };
  const end = Math.max(...score.notes.map((n) => n.startBeat + n.durationBeats));
  const game = settings.game ? new Game() : undefined;
  const key = instrument === 'piano' ? `${score.title}|${settings.hand}` : `${score.title}|${instrument} ${part}`;
  /** Pomyłki i długie czekania na krok, od początku tej gry. */
  const errors = new Map<number, number>();
  let reached = 0;
  const saveTrouble = (next: Record<number, number>): void => {
    const { [key]: _, ...others } = settings.trouble ?? {};
    settings.trouble = Object.fromEntries([...Object.entries(others).slice(-REMEMBERED + 1), ...(Object.keys(next).length ? [[key, next]] : [])]);
    callbacks.changed();
  };
  /** Dopisuje grę do pamięci trudnych miejsc. */
  const remember = (): void => {
    if (reached) saveTrouble(addPlay(settings.trouble?.[key] ?? {}, errors, reached, steps, score.measureBeats));
    errors.clear();
    reached = 0;
  };
  let looping = false;
  let pace = 0;
  let view: View | undefined;
  const mode = new WaitMode(steps, end, (score.bpm * settings.tempo) / 100, {
    onHit: (note) => view?.onHit(note, game?.state.level),
    onWrong: (midi) => {
      if (!looping) errors.set(mode.state.stepIndex, (errors.get(mode.state.stepIndex) ?? 0) + 1);
      game?.miss();
      refreshHud();
      view?.onWrong(midi);
    },
    onStep: (step, waitedMs) => {
      const i = steps.indexOf(step);
      if (!looping) {
        reached = Math.max(reached, i + 1);
        if (i && waitedMs > (instrument === 'piano' ? LONG_WAIT_MS : LONG_WAIT_MIC_MS)) errors.set(i, (errors.get(i) ?? 0) + 1);
      }
      if (!game) return;
      const levelUp = game.step(step.notes.length, waitedMs);
      refreshHud();
      if (!levelUp) return;
      view?.celebrate?.(game.state.level);
      cheer(`${game.state.streak} pod rząd! Punkty ×${game.state.level}`);
    },
    onLoop: (clean) => {
      if (clean && pace === SPEEDS.length - 1) {
        saveTrouble(mastered(settings.trouble?.[key] ?? {}, ...lastLoop!));
        showOverlay(learned);
        return;
      }
      setPace(clean ? pace + 1 : Math.max(0, pace - 1));
      cheer(clean ? 'Czysto! Teraz trochę szybciej' : 'Jeszcze raz, spokojnie');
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
    remember();
    mode.restart();
    game?.restart();
    finished = false;
    refreshHud();
  };
  const stopLoop = (): void => {
    looping = false;
    mode.speed = 1;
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
    lastLoop = [from, to];
    mode.setLoop(...range);
    setPace(0);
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
  /** Fragment zaczyna się wolno i przyspiesza po każdym czystym przejściu. */
  const setPace = (next: number): void => {
    pace = next;
    mode.speed = SPEEDS[pace];
    loopButton.textContent = `${bars('Takt', ...lastLoop!)}, tempo ${Math.round(settings.tempo * mode.speed)}%`;
  };
  const learned = el('div', 'overlay', el('p', 'done', 'Czysto w pełnym tempie. Umiesz to!'),
    el('div', 'row', button('Graj dalej', () => { stopLoop(); showOverlay(); }, 'primary'),
      button('Jeszcze raz', () => { showOverlay(); setPace(0); }), button('Od początku', restart)));

  let finished = false;
  const showEnd = (): void => {
    finished = true;
    const box = el('div', 'overlay', el('p', 'done', 'Koniec utworu'));
    if (game) {
      const { stars, points, bestStreak } = game.result();
      const record = settings.records?.[key] ?? 0;
      if (points > record) {
        settings.records = { ...settings.records, [key]: points };
        callbacks.changed();
      }
      box.append(el('p', 'stars', '★'.repeat(stars), el('span', '', '★'.repeat(3 - stars))),
        el('p', '', `${points} punktów, najdłuższa seria ${bestStreak}. ${points > record ? (record ? `Nowy rekord! Poprzedni: ${record}.` : 'To Twój pierwszy rekord!') : `Rekord: ${record}.`}`));
    }
    remember();
    const hard = hardest(settings.trouble?.[key] ?? {});
    box.append(el('div', 'row', button('Od początku', restart, 'primary'),
      ...(hard ? [button(`Poćwicz trudne miejsce (${bars('takt', ...hard)})`, () => startLoop(...hard))] : []),
      button('Menu', () => callbacks.exit())));
    showOverlay(box);
  };

  // Trudne takty z poprzednich dni: propozycja przed grą.
  const before = hardest(settings.trouble?.[key] ?? {});
  const suggestion = before && stepsInMeasures(steps, score.measureBeats, ...before) ? el('div', 'overlay',
    el('p', 'done', `Ostatnio trudne: ${bars('takt', ...before)}`),
    el('p', '', 'Zaczniemy wolno i przyspieszymy, gdy będzie wychodzić.'),
    el('div', 'row', button('Poćwicz je najpierw', () => startLoop(...before), 'primary'), button('Graj całość', () => showOverlay()))) : undefined;

  const toggle = emulatorToggle(instrument);
  const stopTouch = playByTouch(stage, instrument, (x, y) => view?.spotAt?.(x, y));
  const bar = el('div', 'player-bar',
    toggle.root,
    button('Od początku', restart),
    loopButton,
    ...(hasSheet ? [button('Zmień widok', () => {
      if (!loading.hidden) return;
      saveKind(kindNow() === 'falling' ? 'sheet' : 'falling');
      void show(kindNow());
    })] : []),
    button('Menu', () => callbacks.exit()));
  const root = el('div', 'player', stage, hud, cheers, bar, loading);
  if (lyrics) root.append(lyrics.root);
  parent.append(root);
  if (suggestion) showOverlay(suggestion);

  // Mikrofon musi ruszyć od dotknięcia „Graj”, bo inaczej iPhone go nie włączy.
  const help = el('p', 'player-help');
  const showHelp = (problem?: string): void => { help.textContent = problem || (emulator.on ? (part === 'strum' ? 'Dotknij strun, by uderzyć akord.' : '') : 'Nie słyszę? Dotknij ekranu.'); };
  const mic = instrument === 'piano' ? undefined : listenTo(instrument, {
    wanted: () => view && !overlay && !mode.state.finished ? [...mode.state.expectedKeys][0] : undefined,
    chord: part !== 'strum' ? undefined : () => (view && !overlay && !mode.state.finished ? [...mode.state.expectedKeys] : undefined),
    heard: (midi) => { if (view && !overlay) { mode.noteOn(midi); mode.noteOff(midi); } },
    onState: showHelp,
  });
  // Gitara dostaje gryf pod tabulaturą; klawisze i języczki są już narysowane w widoku.
  const dock = instrument === 'guitar' ? createDock('guitar', (shown) => root.classList.toggle('docked', shown)) : undefined;
  if (part === 'strum') dock?.want(false);
  if (mic) {
    root.classList.add('listening');
    root.insertBefore(help, loading);
    stage.addEventListener('pointerdown', () => { 
      if (!view || overlay) return;
      if (!emulator.on) mode.pass();
      else if (part === 'strum') {
        const next = steps[mode.state.stepIndex]?.notes as PartNote[] | undefined;
        if (next) emulator.strum(STRINGS.map((s) => Number(next.find((n) => n.lane === s.no - 1)?.label ?? -1)));
      }
    });
    mic.start();
  }
  if (dock) root.insertBefore(dock.root, loading);

  let stopped = false;
  const show = async (kind: ViewKind): Promise<void> => {
    view?.unmount();
    view = undefined;
    loading.hidden = false;
    // Na pięciolinii słowa stoją pod nutami.
    const strip = !!lyrics && kind !== 'sheet';
    if (lyrics) lyrics.root.hidden = !strip;
    root.classList.toggle('with-lyrics', strip);
    root.classList.toggle('with-sheet', kind === 'sheet');
    // Dwie klatki, żeby napis zdążył się pokazać przed długim rysowaniem.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const next = await createView(kind);
    if (stopped) return;
    try {
      await next.mount(stage, kind === 'sheet' && fitted ? { ...lesson, tab: true, score: { ...score, xml: tabXml(score, fitted.notes, fitted.shift) } } : lesson);
    } catch (e) {
      console.error(e);
      next.unmount();
      if (kind === 'sheet') {
        loading.replaceChildren(el('p', '', 'Nie udało się narysować tej pięciolinii.'),
          button(instrument === 'piano' ? 'Pokaż spadające nuty' : 'Pokaż struny', () => {
            loading.replaceChildren(el('p', '', 'Rysuję nuty…'));
            saveKind('falling');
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
      lyrics?.show(mode.state.playheadBeat);
      if (mode.ended && !finished) showEnd();
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
  void show(kindNow());

  return {
    root,
    noteOn: (midi) => { if (view && !overlay) mode.noteOn(midi); },
    noteOff: (midi) => mode.noteOff(midi),
    releaseAll: () => mode.state.pressedKeys.clear(),
    stop: () => {
      stopped = true;
      remember();
      cancelAnimationFrame(frame);
      toggle.stop();
      stopTouch();
      mic?.stop();
      dock?.stop();
      view?.unmount();
      root.remove();
    },
  };
}
