import './style.css';
import { createMidiInput } from './midi/MidiInput';
import { DebugPanel } from './ui/debug';
import { el } from './ui/dom';
import { pianoPanel, type PianoStatus } from './ui/piano';

const app = document.getElementById('app')!;
const midi = await createMidiInput();
const debug = new DebugPanel();
const status: PianoStatus = { names: [], pressed: new Set() };

const piano = pianoPanel(midi, status);
app.append(el('div', 'menu', el('h1', '', 'PianoTrainer'), piano.root), debug.root);
debug.setVisible(true);

midi.onNoteOn((n, velocity) => {
  status.pressed.add(n);
  debug.add(`on  ${n}  siła ${velocity}`);
  piano.refresh();
});
midi.onNoteOff((n) => {
  status.pressed.delete(n);
  debug.add(`off ${n}`);
  piano.refresh();
});
midi.onDevicesChanged((names) => {
  status.names = names;
  status.pressed.clear();
  debug.add(`urządzenia: ${names.join(', ') || 'brak'}`);
  piano.refresh();
});

piano.refresh();
try {
  await midi.start();
  console.log('PianoTrainer: MIDI gotowe');
} catch (e) {
  status.error = e instanceof Error ? e.message : String(e);
  console.error('PianoTrainer: MIDI błąd', status.error);
  piano.refresh();
}
