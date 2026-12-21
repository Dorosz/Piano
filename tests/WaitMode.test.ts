import { expect, test, vi } from 'vitest';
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
