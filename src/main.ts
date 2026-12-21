import './style.css';
import { createMidiInput } from './midi/MidiInput';
import type { Score } from './score/types';
import { loadSettings, saveSettings } from './settings';
import { DebugPanel } from './ui/debug';
import { createMenu } from './ui/menu';
import { pianoPanel, type PianoStatus } from './ui/piano';
import type { Player } from './ui/player';

const SAMPLE = 'songs/oda-do-radosci.musicxml';

const app = document.getElementById('app')!;
const settings = loadSettings();
const midi = await createMidiInput();
const debug = new DebugPanel();
const status: PianoStatus = { names: [], pressed: new Set() };
const piano = pianoPanel(midi, status);
let score: Score | undefined;
let player: Player | undefined;

const changed = (): void => {
  saveSettings(settings);
  debug.setVisible(settings.debug);
};

// OSMD jest duże, więc odczyt nut ładujemy dopiero wtedy, gdy jest potrzebny.
const parse = async (data: Uint8Array | string, name: string): Promise<Score> =>
  (await import('./score/loadScore')).loadScore(data, name);

async function useSample(): Promise<void> {
  const response = await fetch(SAMPLE);
  score = await parse(new Uint8Array(await response.arrayBuffer()), 'Oda do radości');
  settings.song = undefined;
  changed();
}

async function loadOwnFile(): Promise<void> {
  const { pickFile } = await import('./score/pickFile');
  const file = await pickFile();
  if (!file) return;
  score = await parse(file.data, file.name);
  settings.song = { fileName: file.name, xml: score.xml };
  changed();
}

async function restoreSong(): Promise<void> {
  if (settings.song) {
    try {
      score = await parse(settings.song.xml, settings.song.fileName);
      return;
    } catch (e) {
      console.error(e);
    }
  }
  await useSample();
}

function showMenu(): void {
  player?.stop();
  player = undefined;
  app.replaceChildren(createMenu(settings, {
    songTitle: () => score?.title ?? '',
    isOwnSong: () => settings.song !== undefined,
    useSample,
    pickFile: loadOwnFile,
    start,
    changed,
  }, piano.root));
  piano.refresh();
}

async function start(): Promise<void> {
  if (!score || player) return;
  const { openPlayer } = await import('./ui/player');
  const opened = await openPlayer(document.body, score, settings, { exit: showMenu, changed });
  player = opened;
  app.replaceChildren();
}

document.body.append(debug.root);
debug.setVisible(settings.debug);

midi.onNoteOn((n, velocity) => {
  status.pressed.add(n);
  debug.add(`on  ${n}  siła ${velocity}`);
  if (player) player.noteOn(n);
  else piano.refresh();
});
midi.onNoteOff((n) => {
  status.pressed.delete(n);
  debug.add(`off ${n}`);
  if (player) player.noteOff(n);
  else piano.refresh();
});
const releaseAll = (): void => {
  status.pressed.clear();
  player?.releaseAll();
  if (!player) piano.refresh();
};
midi.onDevicesChanged((names) => {
  status.names = names;
  debug.add(`urządzenia: ${names.join(', ') || 'brak'}`);
  // Odłączone pianino nie przyśle już note off.
  releaseAll();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
window.addEventListener('resize', () => { if (!player) piano.refresh(); });

const midiStart = midi.start().then(
  () => console.log('PianoTrainer: MIDI gotowe'),
  (e: unknown) => {
    status.error = e instanceof Error ? e.message : String(e);
    console.error('PianoTrainer: MIDI błąd', status.error);
  },
);
await restoreSong();
console.log('PianoTrainer: utwór', score?.title, score?.notes.length);
showMenu();
await midiStart;
if (!player) piano.refresh();
