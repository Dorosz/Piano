import './style.css';
import { createMidiInput } from './midi/MidiInput';
import type { Score } from './score/types';
import { Profiles } from './settings';
import { DebugPanel } from './ui/debug';
import { createMenu, type GuitarTile } from './ui/menu';
import { pianoPanel, type PianoStatus } from './ui/piano';
import type { Player } from './ui/player';
import type { Screen } from './ui/screen';

const SAMPLE = 'songs/oda-do-radosci.musicxml';

const app = document.getElementById('app')!;
const profiles = new Profiles();
const midi = await createMidiInput();
const debug = new DebugPanel();
const status: PianoStatus = { names: [], pressed: new Set() };
const piano = pianoPanel(midi, status);
let score: Score | undefined;
let player: Player | undefined;
/** Ekran gitary albo nagrań. */
let screen: Screen | undefined;

const changed = (): void => {
  profiles.save();
  debug.setVisible(profiles.active.settings.debug);
};

// OSMD jest duże, więc odczyt nut ładujemy dopiero wtedy, gdy jest potrzebny.
const parse = async (data: Uint8Array | string, name: string): Promise<Score> =>
  (await import('./score/loadScore')).loadScore(data, name);

async function useSample(): Promise<void> {
  const response = await fetch(SAMPLE);
  score = await parse(new Uint8Array(await response.arrayBuffer()), 'Oda do radości');
  profiles.active.settings.song = undefined;
  profiles.saveSong();
  changed();
}

async function loadOwnFile(): Promise<void> {
  const { pickFile } = await import('./score/pickFile');
  const file = await pickFile();
  if (!file) return;
  score = await parse(file.data, file.name);
  profiles.active.settings.song = { fileName: file.name, xml: score.xml };
  profiles.saveSong();
  changed();
}

async function restoreSong(): Promise<void> {
  const { song } = profiles.active.settings;
  if (song) {
    try {
      score = await parse(song.xml, song.fileName);
      return;
    } catch (e) {
      console.error(e);
    }
  }
  await useSample();
}

/** Po zmianie osoby wczytujemy jej utwór i ustawienia. */
async function profileChanged(): Promise<void> {
  await restoreSong();
  debug.setVisible(profiles.active.settings.debug);
  showMenu();
}

function showMenu(): void {
  player?.stop();
  player = undefined;
  screen?.stop();
  screen = undefined;
  app.replaceChildren(createMenu(profiles, {
    profileChanged,
    songTitle: () => score?.title ?? '',
    isOwnSong: () => profiles.active.settings.song !== undefined,
    useSample,
    pickFile: loadOwnFile,
    start,
    openGuitar,
    openRecordings,
    openPianoCards,
    instrumentChanged: () => { changed(); showMenu(); },
    changed,
  }, piano.root));
  piano.refresh();
}

async function start(): Promise<void> {
  if (!score || player) return;
  const { openPlayer } = await import('./ui/player');
  const opened = await openPlayer(document.body, score, profiles.active.settings, { exit: showMenu, changed });
  player = opened;
  app.replaceChildren();
}

async function openGuitar(tile: GuitarTile): Promise<void> {
  if (screen) return;
  const { openCards, openTuner, openMicTest } = await import('./guitar');
  // Drugie dotknięcie mogło otworzyć ekran, gdy moduł się wczytywał.
  if (screen) return;
  const { settings } = profiles.active;
  screen = tile === 'tuner' ? openTuner(showMenu) : tile === 'mic' ? openMicTest(showMenu)
    : openCards(settings.guitarCards ?? [], (done) => { settings.guitarCards = done; changed(); }, showMenu);
  app.replaceChildren(screen.root);
}

async function openPianoCards(): Promise<void> {
  if (screen) return;
  const { openPianoCards: open } = await import('./piano/cards');
  if (screen) return;
  const { settings } = profiles.active;
  screen = open(settings.pianoCards ?? [], (done) => { settings.pianoCards = done; changed(); }, showMenu);
  app.replaceChildren(screen.root);
}

async function openRecordings(): Promise<void> {
  if (screen) return;
  const { openRecorder } = await import('./recorder/screen');
  if (screen) return;
  screen = openRecorder({
    profile: profiles.active,
    midi,
    hasPiano: () => status.names.length > 0,
    practice: async (title, xml) => {
      score = await parse(xml, title);
      profiles.active.settings.song = { fileName: title, xml };
      profiles.saveSong();
      changed();
      showMenu();
    },
    exit: showMenu,
  });
  app.replaceChildren(screen.root);
}

// Przycisk „wstecz” na Androidzie. Zwraca false, gdy nie ma dokąd wrócić.
Object.assign(window, { goBack: (): boolean => { if (!player && !screen) return false; showMenu(); return true; } });

document.body.append(debug.root);
debug.setVisible(profiles.active.settings.debug);

midi.onNoteOn((n, velocity) => {
  status.pressed.add(n);
  debug.add(`on  ${n}  siła ${velocity}`);
  if (player) player.noteOn(n);
  else if (screen) screen.noteOn?.(n, velocity);
  else piano.refresh();
});
midi.onNoteOff((n) => {
  status.pressed.delete(n);
  debug.add(`off ${n}`);
  if (player) player.noteOff(n);
  else if (screen) screen.noteOff?.(n);
  else piano.refresh();
});
midi.onPedal((value) => screen?.pedal?.(value));
const releaseAll = (): void => {
  status.pressed.clear();
  player?.releaseAll();
  screen?.releaseAll?.();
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
