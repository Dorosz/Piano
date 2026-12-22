import { ChordSymbolContainer } from 'opensheetmusicdisplay';
import { chordLabel } from '../score/text';

const ROOTS: Record<number, number> = { 0: 0, 2: 2, 4: 4, 5: 5, 7: 7, 9: 9, 11: 11 };
let done = false;

/** Akordy nad nutami mają polskie nazwy (H i B), takie same jak nuty w aplikacji. */
export function polishChords(): void {
  if (done) return;
  done = true;
  const original = ChordSymbolContainer.calculateChordText.bind(ChordSymbolContainer);
  ChordSymbolContainer.calculateChordText = (chord, by, key) => {
    const text = original(chord, by, key), pitch = chord.RootPitch;
    const root = ROOTS[pitch.FundamentalNote as number];
    if (root === undefined) return text;
    const suffix = text.replace(/^[A-G](?:##|bb|#|b|♯|♭|𝄪|𝄫)?/, ''), minor = /^m(?!aj)|^-/.test(suffix);
    return chordLabel({ root: ((root + Math.round(pitch.AccidentalHalfTones) + by) % 12 + 12) % 12, minor }) + (minor ? suffix.replace(/^(m|-)/, '') : suffix);
  };
}
