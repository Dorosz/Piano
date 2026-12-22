import { emulator } from '../emulator/emulator';
import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { fretboardDrawing } from './drawings';
import { Microphone } from '../mic/Microphone';
import { centsFrom, matchNote, midiName } from '../mic/pitch';
import { STRINGS } from './strings';

const FRETS = 5;
/** 30 dźwięków: progi 0–4 na każdej strunie. */
const NOTES = STRINGS.flatMap((s) => Array.from({ length: FRETS }, (_, fret) => ({ string: s, fret, midi: s.midi + fret })));

interface Result { onScreen: boolean; ok: boolean; heard: string; delayMs: number }

/** Etap G0 planu: czy ten telefon dobrze słyszy tę gitarę. */
export function openMicTest(exit: () => void): Screen {
  const frame = screenFrame('Test mikrofonu', exit, 'guitar');
  const results: Result[] = [];
  const drawing = el('div', 'drawing spare');
  const command = el('p', 'command', 'Włączam mikrofon…');
  const heard = el('p', 'muted', 'Najpierw nastrój gitarę. Połóż telefon ok. 50 cm od niej i graj pojedyncze dźwięki.');
  const level = el('i');
  const live = el('p', 'muted cents');
  const cells = NOTES.map((n) => el('span', '', String(n.fret)));
  const grid = el('div', 'test-grid', ...STRINGS.flatMap((s, i) => [
    el('b', '', `${s.no} ${s.name}`), ...cells.slice(i * FRETS, (i + 1) * FRETS)]));
  let ready = false;

  function show(): void {
    cells.forEach((c, i) => { c.className = i < results.length ? (results[i].ok ? 'ok' : 'bad') : i === results.length ? 'now' : ''; });
    undo.disabled = !results.length;
    if (!ready) return;
    const n = NOTES[results.length];
    if (n) {
      drawing.replaceChildren(fretboardDrawing({ dot: { string: n.string.no, fret: n.fret } }));
      command.textContent = `Struna ${n.string.no}, ${n.fret ? `próg ${n.fret}` : 'pusta'} (${midiName(n.midi)})`;
      return;
    }
    const good = results.filter((r) => r.ok);
    const delays = good.map((r) => r.delayMs).sort((a, b) => a - b);
    command.textContent = `Rozpoznane: ${good.length} z ${NOTES.length}`;
    const missed = NOTES.flatMap((note, i) => results[i].ok ? [] : [`struna ${note.string.no} próg ${note.fret}: ${results[i].heard}`]);
    heard.textContent = `Czas rozpoznania: ${delays.length ? Math.round(delays[delays.length >> 1]) : '–'} ms. ${missed.length ? `Pomyłki: ${missed.join('; ')}.` : 'Bez pomyłek.'} ${results.some((r) => r.onScreen) ? 'To wynik gitary na ekranie, a nie mikrofonu. Wyłącz ją i powtórz test na prawdziwej gitarze.' : 'Zrób zrzut ekranu i wyślij go Claude’owi.'}`;
    if (good.length >= 28) frame.burst(command);
  }

  const undo = button('Popraw ostatni', () => { results.pop(); heard.textContent = 'Zagraj ten dźwięk jeszcze raz.'; show(); });
  const mic = new Microphone({
    onState: (problem) => {
      frame.setMic(!problem);
      ready = !problem;
      if (problem) command.textContent = problem;
      else show();
    },
    onReading: ({ level: loud, noise, freq }) => {
      level.style.transform = `scaleX(${Math.min(1, Math.sqrt(loud) * 1.8)})`;
      const midi = freq && Math.round(69 + 12 * Math.log2(freq / 440));
      live.textContent = noise > 0.02 ? 'Za głośno wokół'
        : freq && midi ? `${midiName(midi)}  ${freq.toFixed(1)} Hz  ${Math.round(centsFrom(freq, midi))} centów` : 'cisza';
    },
    onPluck: ({ freq, delayMs }) => {
      const n = NOTES[results.length];
      if (!n) return;
      const midi = Math.round(69 + 12 * Math.log2(freq / 440));
      const match = matchNote(freq, n.midi);
      const cents = Math.round(centsFrom(freq, midi));
      const name = match === 'octave' ? 'pomylona oktawa' : `${midiName(midi)} ${cents > 0 ? '+' : ''}${cents}`;
      results.push({ onScreen: emulator.on, ok: match === 'hit', heard: name, delayMs });
      heard.textContent = match === 'hit' ? `Dobrze: ${name}` : `Słyszę: ${name}. Jeśli to Twoja pomyłka, wybierz „Popraw ostatni”.`;
      show();
    },
  });
  frame.actions.append(undo);
  frame.body.append(el('div', 'two', el('div', 'column', drawing, grid),
    el('div', 'column center', command, el('div', 'level', level), live, heard)));
  drawing.append(fretboardDrawing());
  show();
  mic.start();
  return { root: frame.root, stop: () => { mic.stop(); frame.stop(); } };
}
