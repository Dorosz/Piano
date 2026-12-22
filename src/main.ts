import './style.css';
import { emulator } from './emulator/emulator';
import { flute } from './flute/fingering';
import { createMidiInput } from './midi/MidiInput';
import { pianoSound, rolandTone } from './piano/sounds';
import type { Score } from './score/types';
import { Profiles, type Instrument } from './settings';
import { DebugPanel } from './ui/debug';
import { createHome, type Page, type Tile } from './ui/home';
import { openPeoplePage, openSettingsPage, openSongPage } from './ui/pages';
import { pianoPanel, type PianoStatus } from './ui/piano';
import type { Player } from './ui/player';
import type { Screen } from './ui/screen';

const SAMPLE = 'songs/oda-do-radosci.musicxml';

const app = document.getElementById('app')!;
const profiles = new Profiles();
const midi = await createMidiInput();
const debug = new DebugPanel();
const status: PianoStatus = { names: [], pressed: new Set() };
/** Przełącza brzmienie w podłączonym pianinie, jeśli ta osoba jakieś wybrała. */
async function sendSound(): Promise<void> {
  const { pianoSound: id } = profiles.active.settings;
  if (id && status.names.length) for (const bytes of rolandTone(id)) await midi.send(bytes);
}
const quietly = (e: unknown): void => debug.add(`brzmienie: ${e instanceof Error ? e.message : String(e)}`);
const piano = pianoPanel(midi, status, async (id) => {
  profiles.active.settings.pianoSound = pianoSound.id = id;
  changed();
  await sendSound();
});
let score: Score | undefined;
let player: Player | undefined;
/** Każdy ekran poza menu i utworem. */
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

/** Ustawienia, z których korzystają też rysunki. */
function usePersonal(): void {
  const { settings } = profiles.active;
  emulator.set(!!settings.emulator);
  flute.system = settings.fluteSystem ?? 'german';
  pianoSound.id = settings.pianoSound ?? 'grand';
  sendSound().catch(quietly);
}

/** Po zmianie osoby wczytujemy jej utwór i ustawienia. */
async function profileChanged(): Promise<void> {
  await restoreSong();
  usePersonal();
  debug.setVisible(profiles.active.settings.debug);
  showMenu();
}

function showMenu(): void {
  player?.stop();
  player = undefined;
  screen?.stop();
  screen = undefined;
  app.replaceChildren(createHome(profiles.active, {
    songTitle: () => score?.title ?? '',
    start,
    openTile: (tile) => (tile === 'recordings' ? openRecordings() : openTile(tile)),
    openPage,
    pickInstrument: (instrument) => { profiles.active.settings.instrument = instrument; changed(); showMenu(); },
  }, piano.line));
  piano.refresh();
}

function openPage(page: Page): void {
  if (screen) return;
  const { settings } = profiles.active;
  screen = page === 'people' ? openPeoplePage(profiles, profileChanged, showMenu)
    : page === 'settings' ? openSettingsPage(settings, piano, changed, showMenu)
      : openSongPage(settings, {
        title: () => score?.title ?? '', isOwn: () => settings.song !== undefined, useSample, pickFile: loadOwnFile, start, changed, exit: showMenu,
      });
  app.replaceChildren(screen.root);
  piano.refresh();
}

async function start(): Promise<void> {
  if (!score || player) return;
  const { openPlayer } = await import('./ui/player');
  const opened = await openPlayer(document.body, score, profiles.active.settings, { exit: showMenu, changed });
  player = opened;
  app.replaceChildren();
}

async function openTile(tile: Exclude<Tile, 'recordings'>): Promise<void> {
  if (screen) return;
  const { settings } = profiles.active, { instrument } = settings;
  const create = await loadTile(instrument, tile);
  // Drugie dotknięcie mogło otworzyć ekran, gdy moduł się wczytywał.
  if (screen) return;
  screen = create();
  app.replaceChildren(screen.root);
}

/** Każdy instrument ładuje się dopiero przy pierwszym otwarciu. */
async function loadTile(instrument: Instrument, tile: Exclude<Tile, 'recordings'>): Promise<() => Screen> {
  const { settings } = profiles.active;
  const saveTimes = (times: Record<string, number>): void => { settings.times = times; changed(); };
  const saveCards = (key: 'pianoCards' | 'guitarCards' | 'kalimbaCards' | 'fluteCards') => (done: number[]): void => { settings[key] = done; changed(); };
  const times = settings.times ?? {};
  if (tile === 'duet') {
    const { openDuet } = await import('./duet/screen');
    return () => openDuet({
      name: profiles.active.name, instrument, hasPiano: () => status.names.length > 0, exit: showMenu,
      async pickSong() {
        const file = await (await import('./score/pickFile')).pickFile();
        return file && parse(file.data, file.name);
      },
    });
  }
  if (instrument === 'guitar') {
    const g = await import('./guitar');
    if (tile === 'tuner') return () => g.openGuitarTuner(showMenu);
    if (tile === 'mic') return () => g.openMicTest(showMenu);
    if (tile === 'warmup') return () => g.openGuitarWarmup(times, saveTimes, showMenu);
    return () => g.openCards(settings.guitarCards ?? [], saveCards('guitarCards'), showMenu);
  }
  if (instrument === 'kalimba') {
    const k = await import('./kalimba');
    if (tile === 'tuner') return () => k.openKalimbaTuner(showMenu);
    if (tile === 'warmup' || tile === 'songs') return () => k.openKalimbaTraining(tile, times, saveTimes, showMenu);
    return () => k.openKalimbaCards(settings.kalimbaCards ?? [], saveCards('kalimbaCards'), showMenu);
  }
  if (instrument === 'flute') {
    const f = await import('./flute');
    if (tile === 'tuner') return () => f.openFluteTuner(showMenu);
    if (tile === 'warmup' || tile === 'songs') return () => f.openFluteTraining(tile, times, saveTimes, showMenu);
    return () => f.openFluteCards(settings.fluteCards ?? [], saveCards('fluteCards'), showMenu);
  }
  if (tile === 'warmup') {
    const { openPianoWarmup } = await import('./piano/warmup');
    return () => openPianoWarmup(times, saveTimes, showMenu);
  }
  const { openPianoCards } = await import('./piano/cards');
  return () => openPianoCards(settings.pianoCards ?? [], saveCards('pianoCards'), showMenu);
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

const noteOn = (n: number, velocity: number): void => {
  status.pressed.add(n);
  debug.add(`on  ${n}  siła ${velocity}`);
  if (player) player.noteOn(n);
  else if (screen) screen.noteOn?.(n, velocity);
  else piano.refresh();
};
const noteOff = (n: number): void => {
  status.pressed.delete(n);
  debug.add(`off ${n}`);
  if (player) player.noteOff(n);
  else if (screen) screen.noteOff?.(n);
  else piano.refresh();
};
const pedal = (value: number): void => screen?.pedal?.(value);
midi.onNoteOn(noteOn);
midi.onNoteOff(noteOff);
midi.onPedal(pedal);
emulator.connectPiano({ noteOn, noteOff, pedal });
usePersonal();
flute.onChange = (system) => { profiles.active.settings.fluteSystem = system; changed(); };
emulator.subscribe((on) => { profiles.active.settings.emulator = on; changed(); });
const releaseAll = (): void => {
  status.pressed.clear();
  player?.releaseAll();
  screen?.releaseAll?.();
  if (!player) piano.refresh();
};
midi.onDevicesChanged((names) => {
  const connected = names.length > status.names.length;
  status.names = names;
  if (connected) sendSound().catch(quietly);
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
