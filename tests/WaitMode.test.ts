import { expect, test, vi } from 'vitest';
import { Game } from '../src/practice/Game';
import { stepsInMeasures } from '../src/practice/sections';
import { addPlay, hardest, mastered } from '../src/practice/trouble';
import { WaitMode } from '../src/practice/WaitMode';
import { buildSteps } from '../src/score/loadScore';
import type { Hand, HandChoice, Score } from '../src/score/types';

function setup(notes: [midi: number, beat: number, hand?: Hand][], hand: HandChoice = 'both') {
  const score: Score = {
    title: '', bpm: 60, measureBeats: [0], xml: '',
    notes: notes.map(([midi, startBeat, h = 'R'], id) => ({ id, midi, startBeat, durationBeats: 1, hand: h, name: '' })),
  };
  const onHit = vi.fn();
  const onWrong = vi.fn();
  return { mode: new WaitMode(buildSteps(score, hand), 8, 60, { onHit, onWrong }), onHit, onWrong };
}

test('pojedyncza nuta: utwór stoi, dopóki jej nie zagram', () => {
  const { mode, onHit } = setup([[60, 0], [62, 1]]);
  expect(mode.state.playheadBeat).toBe(-4);
  for (let i = 0; i < 100; i++) mode.tick(100);
  expect(mode.state.playheadBeat).toBe(0);
  mode.noteOn(60);
  expect(onHit).toHaveBeenCalledOnce();
  mode.tick(500);
  expect(mode.state.playheadBeat).toBeCloseTo(0.5);
  mode.tick(5000);
  expect(mode.state.playheadBeat).toBe(1);
  mode.noteOn(62);
  expect(mode.state.finished).toBe(true);
  mode.tick(60000);
  expect(mode.ended).toBe(true);
});

test('akord w dowolnej kolejności, także arpeggio z puszczaniem klawiszy', () => {
  const { mode } = setup([[60, 0], [64, 0], [67, 0], [72, 1]]);
  mode.noteOn(67);
  mode.noteOff(67);
  mode.noteOn(60);
  expect(mode.state.stepIndex).toBe(0);
  expect([...mode.state.expectedKeys]).toEqual([64]);
  mode.noteOn(64);
  expect(mode.state.stepIndex).toBe(1);
});

test('powtórzona nuta wymaga nowego naciśnięcia', () => {
  const { mode } = setup([[60, 0], [60, 1]]);
  mode.noteOn(60);
  mode.tick(60000);
  expect(mode.state.stepIndex).toBe(1);
  expect(mode.state.playheadBeat).toBe(1);
  mode.noteOff(60);
  mode.noteOn(60);
  expect(mode.state.finished).toBe(true);
});

test('zły klawisz nie cofa i nie kasuje trafionych nut', () => {
  const { mode, onWrong } = setup([[60, 0], [64, 0]]);
  mode.noteOn(60);
  mode.noteOn(61);
  expect(onWrong).toHaveBeenCalledExactlyOnceWith(61);
  mode.noteOn(64);
  expect(mode.state.finished).toBe(true);
});

test('tylko prawa ręka: nuty lewej nie są wymagane', () => {
  const { mode } = setup([[48, 0, 'L'], [60, 0, 'R'], [50, 1, 'L'], [62, 2, 'R']], 'R');
  expect(mode.steps.map((s) => s.beat)).toEqual([0, 2]);
  mode.noteOn(60);
  mode.noteOn(62);
  expect(mode.state.finished).toBe(true);
});

test('za wczesne naciśnięcie liczy się, a utwór dogania i nie staje', () => {
  const { mode } = setup([[60, 0], [62, 1]]);
  mode.noteOn(60);
  mode.tick(500);
  expect(mode.state.playheadBeat).toBe(-2);
});

test('powtarzanie fragmentu wraca na początek i liczy czyste przejścia', () => {
  const { mode } = setup([[60, 0], [62, 1], [64, 2], [65, 3]]);
  const onLoop = vi.fn();
  Object.assign(mode, { events: { onLoop } });
  mode.setLoop(1, 2);
  const pass = (wrong = false): void => {
    expect(mode.state.stepIndex).toBe(1);
    if (wrong) mode.noteOn(70);
    mode.noteOn(62);
    mode.noteOn(64);
    expect(mode.state.expectedKeys.size).toBe(0);
    mode.tick(20000);
  };
  pass();
  pass(true);
  pass();
  expect(onLoop.mock.calls).toEqual([[true], [false], [true]]);
  expect(mode.state.finished).toBe(false);
  mode.setLoop();
  mode.noteOn(62); mode.noteOn(64); mode.noteOn(65);
  expect(mode.state.finished).toBe(true);
});

test('ostatni krok utworu też da się powtarzać, a wyłączenie w trakcie powrotu nie blokuje gry', () => {
  const { mode } = setup([[60, 0], [62, 1]]);
  mode.setLoop(1, 1);
  mode.noteOn(62);
  mode.setLoop();
  mode.noteOn(62);
  expect(mode.state.finished).toBe(true);
});

test('punkty: seria podnosi mnożnik, pomyłka ją przerywa bez zabierania punktów', () => {
  const game = new Game();
  const ups = Array.from({ length: 20 }, () => game.step(1, 0));
  expect(ups.flatMap((up, i) => up ? [i + 1] : [])).toEqual([8, 20]);
  expect(game.state).toMatchObject({ streak: 20, level: 3 });
  const { points } = game.state;
  game.miss();
  expect(game.state).toMatchObject({ points, streak: 0, level: 1, bestStreak: 20 });
  expect(game.result().stars).toBe(2);
});

test('trudne miejsce to takt z największą liczbą pomyłek i poprzedni', () => {
  const { mode } = setup([[60, 0], [62, 1], [64, 4], [65, 8]]);
  expect(hardest(addPlay({}, new Map([[0, 1], [3, 2]]), 4, mode.steps, [0, 4, 8]))).toEqual([1, 2]);
  expect(hardest({})).toBeUndefined();
  expect(stepsInMeasures(mode.steps, [0, 4, 8], 1, 2)).toEqual([2, 3]);
});

test('trudne miejsce słabnie po dobrej grze i znika po opanowaniu', () => {
  const { mode } = setup([[60, 0], [62, 1], [64, 4], [65, 8]]);
  const bars = [0, 4, 8];
  const first = addPlay({}, new Map([[2, 3]]), 4, mode.steps, bars);
  expect(first).toEqual({ 1: 3 });
  // Gra przerwana przed trudnym taktem niczego w nim nie zmienia.
  expect(addPlay(first, new Map(), 2, mode.steps, bars)).toEqual({ 1: 3 });
  const second = addPlay(first, new Map(), 4, mode.steps, bars);
  expect(hardest(first)).toEqual([0, 1]);
  expect(hardest(second)).toBeUndefined();
  expect(mastered(first, 0, 1)).toEqual({});
  expect(hardest({ 3: 4, 4: 2, 5: 9, 6: 1 })).toEqual([2, 5]);
});

test('ćwiczony fragment płynie wolniej, a dotknięcie zalicza tylko nutę, na którą utwór czeka', () => {
  const { mode } = setup([[60, 0], [62, 1]]);
  const before = mode.state.playheadBeat;
  mode.pass();
  expect(mode.state.stepIndex).toBe(0);
  mode.speed = 0.5;
  mode.tick(1000);
  const slow = mode.state.playheadBeat - before;
  mode.speed = 1;
  mode.tick(1000);
  expect(mode.state.playheadBeat - before - slow).toBeCloseTo(slow * 2);
  while (mode.state.playheadBeat < 0) mode.tick(1000);
  mode.pass();
  expect(mode.state.stepIndex).toBe(1);
});
