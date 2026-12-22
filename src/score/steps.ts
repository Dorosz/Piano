import type { HandChoice, Score, Step } from './types';

/** Nuty bliższe niż tyle ćwierćnut uznajemy za jednoczesne (błędy zaokrągleń trioli). */
export const SAME_TIME = 1e-3;

/** Kroki wymagane dla wybranej ręki. */
export function buildSteps(score: Pick<Score, 'notes'>, hand: HandChoice): Step[] {
  const steps: Step[] = [];
  for (const note of score.notes) {
    if (hand !== 'both' && note.hand !== hand) continue;
    const last = steps[steps.length - 1];
    if (last && note.startBeat - last.beat < SAME_TIME) last.notes.push(note);
    else steps.push({ index: steps.length, beat: note.startBeat, notes: [note] });
  }
  return steps;
}
