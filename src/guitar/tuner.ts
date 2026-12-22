import { midiToFreq } from '../mic/pitch';
import { pluckedString } from '../mic/synth';
import { openTuner, type TunerNote } from '../mic/tuner';
import type { Screen } from '../ui/screen';
import { headDrawing } from './drawings';
import { nearestString, STRINGS, tuningCents } from './strings';

const NOTES = STRINGS.map((s) => ({ ...s, label: `${s.no} ${s.name}` }));
const no = (note: TunerNote): number => NOTES.find((n) => n.midi === note.midi)!.no;
/** Powyżej tylu centów struna mogłaby pęknąć: nie wolno proponować dokręcania. */
const DANGER = 200;

export const openGuitarTuner = (exit: () => void): Screen => openTuner({
  title: 'Nastrój gitarę', instrument: 'guitar', notes: NOTES, good: 5, autoLabel: 'Sam wykryj strunę',
  // Napięcie jednej struny zmienia pozostałe, dlatego są dwa przejścia.
  rounds: 2, secondRound: 'Jeszcze raz szybko wszystkie: strojenie jednej struny lekko rozstraja inne.',
  draw: (note, tuned) => headDrawing(no(note), new Set([...tuned].map(no))),
  ask: (note) => note ? `Zagraj strunę ${no(note)} (${note.name})` : 'Zagraj dowolną strunę',
  hint: (note, round) => no(note) === 6 && round === 1 ? 'To najgrubsza struna, na górze, gdy trzymasz gitarę.' : 'Graj raz na 2–3 sekundy i kręć powoli.',
  cents: tuningCents,
  nearest: (freq) => NOTES[STRINGS.indexOf(nearestString(freq))],
  advise(cents, note) {
    if (cents > DANGER) return { text: 'Stop, poluzuj!', kind: 'bad', hint: `Dźwięk jest dużo za wysoki. Sprawdź, czy to na pewno struna ${no(note)}. Nie dokręcaj jej.` };
    if (cents > 0) return { text: 'Poluzuj', kind: 'warn', hint: 'Zejdź trochę za nisko, a potem dokręć do celu: struna lepiej trzyma strój.' };
    if (cents < -300) return { text: 'Dokręcaj powoli', kind: 'warn', hint: `Dźwięk jest dużo za niski. Sprawdź, czy to na pewno struna ${no(note)} i czy kręcisz zaznaczonym kluczem.` };
    return { text: 'Dokręć', kind: 'warn', hint: cents < -50 ? 'Kręć powoli i sprawdzaj dźwięk co pół obrotu.' : 'Już blisko.' };
  },
  finished: { text: 'Gitara nastrojona!', hint: 'Nowe struny nylonowe rozstrajają się przez kilka dni. To normalne.' },
  play: (note) => (rate) => pluckedString(midiToFreq(note.midi), rate, 1.8),
}, exit);
