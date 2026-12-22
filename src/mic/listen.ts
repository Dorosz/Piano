import { tineMicrophone } from '../kalimba';
import type { Instrument } from '../settings';
import { ChordListener } from './ChordListener';
import { Microphone } from './Microphone';
import { NoteListener } from './NoteListener';

/**
 * Mikrofon, który słucha wybranego instrumentu. Kalimba podaje każdy szarpnięty języczek,
 * a gitara i flet tylko to, czy zabrzmiał dźwięk z `wanted`.
 */
export function listenTo(instrument: Exclude<Instrument, 'piano'>, on: {
  wanted(): number | undefined;
  /** Dźwięki akordu, na którego całe uderzenie czekamy. */
  chord?(): number[] | undefined;
  heard(midi: number): void; onState(problem?: string): void;
}): Microphone {
  if (instrument === 'kalimba') return tineMicrophone((midis) => midis.forEach(on.heard), on.onState);
  let listener: NoteListener | undefined, chords: ChordListener | undefined;
  return new Microphone({
    onState: on.onState,
    onSamples(samples, rate, now) {
      const chord = on.chord?.();
      if (chord) {
        if ((chords ??= new ChordListener(rate)).process(samples, now, chord)?.ok) chord.forEach(on.heard);
        return;
      }
      listener ??= new NoteListener(rate, instrument === 'flute');
      const wanted = on.wanted();
      if (listener.process(samples, now, wanted)) on.heard(wanted!);
    },
  });
}
