import './style.css';
import { emulator } from './emulator/emulator';
import { flute } from './flute/fingering';
import { createMidiInput } from './midi/MidiInput';
import { pianoSound, rolandTone } from './piano/sounds';
import { real } from './views/real';
import { startWeb } from './web';
import { Library } from './library/library';
import type { Score } from './score/types';
import { Profiles, type Instrument } from './settings';
import { builtInSong, catalog, isBuiltIn } from './songs';
import { DebugPanel } from './ui/debug';
import { createHome, type Page, type Tile } from './ui/home';
import { openPeoplePage, openPracticePage, openSettingsPage, openSongPage } from './ui/pages';
import { pianoPanel, type PianoStatus } from './ui/piano';
import type { Player } from './ui/player';
import type { Screen } from './ui/screen';

const SAMPLE = 'songs/oda-do-radosci.musicxml';

const app = document.getElementById('app')!;
const profiles = new Profiles();
const midi = await createMidiInput();
const library = new Library();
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
  profiles.active.settings.songId = undefined;
  changed();
}

async function useSong(id: string): Promise<void> {
  score = await loadSong(id);
  profiles.active.settings.songId = id;
  changed();
}
const loadSong = async (id: string): Promise<Score> =>
  isBuiltIn(id) ? builtInSong(id) : parse(await library.xml(id), library.find(id)?.title ?? 'Utwór');

/** Wybiera plik z telefonu i dodaje go do listy. Paczka .zip może mieć wiele utworów, wtedy nie ma `score`. */
async function addFile(): Promise<{ score?: Score; text: string; group?: string } | undefined> {
  const { pickFile } = await import('./score/pickFile');
  const file = await pickFile();
  if (!file) return undefined;
  const pack = (await import('./library/pack')).readPack(file.data);
  if (pack) {
    const count = await library.addPack(pack.songs);
    return {
      text: `${count ? `Dodano utwory z paczki: ${count}.` : 'Wszystkie utwory z tej paczki są już na liście.'}${pack.failed ? ` Nie udało się odczytać: ${pack.failed}.` : ''}`,
      // Kilka działów naraz: pokazujemy wszystkie dodane utwory.
      group: pack.songs.every((s) => s.group === pack.songs[0].group) ? pack.songs[0].group : undefined,
    };
  }
  const added = await parse(file.data, file.name);
  await library.add(added.title, added.xml, { shared: true });
  return { score: added, text: `Dodano: ${added.title}.` };
}

/** We wspólnym graniu potrzebny jest jeden utwór. */
async function pickSong(): Promise<Score | undefined> {
  const added = await addFile();
  if (added && !added.score) throw new Error(`${added.text} Wybierz teraz jeden z listy.`);
  return added?.score;
}

async function restoreSong(): Promise<void> {
  const { song, songId } = profiles.active.settings;
  try {
    if (songId) { await useSong(songId); return; }
    // Tylko gdy lista utworów nie działa na tym telefonie.
    if (song) { score = await parse(song.xml, song.fileName); return; }
  } catch (e) {
    console.error(e);
  }
  await useSample();
}

/** Lista utworów. Pliki sprzed jej powstania przenosi z ustawień osób. */
async function openLibraryFile(): Promise<void> {
  try {
    await library.open();
    for (const p of profiles.list) {
      const { song } = p.settings;
      if (!song) continue;
      const { title } = await parse(song.xml, song.fileName).catch(() => ({ title: song.fileName }));
      profiles.songMoved(p, (await library.add(title, song.xml, { shared: true })).song.id);
    }
  } catch (e) {
    console.error('PianoTrainer: lista utworów', e);
  }
}

/** Ustawienia, z których korzystają też rysunki. */
function usePersonal(): void {
  const { settings } = profiles.active;
  emulator.set(!!settings.emulator);
  flute.system = settings.fluteSystem ?? 'german';
  real.set(!!settings.realistic);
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
    song: () => ({ title: score?.title ?? '', words: !!score?.words?.length }),
    start,
    openPreview: openSongPreview,
    openTile: (tile) => (tile === 'recordings' ? openRecordings() : openTile(tile)),
    openSongs,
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
      : openSongPage(settings, { title: score?.title ?? '', words: !!score?.words?.length, chords: !!score?.chords?.length, start, changed, exit: showMenu });
  app.replaceChildren(screen.root);
  piano.refresh();
}

async function openSongs(): Promise<void> {
  if (screen) return;
  const { openLibrary } = await import('./library/screen');
  if (screen) return;
  screen = openLibrary({
    library,
    name: profiles.active.name,
    current: () => profiles.active.settings.songId,
    choose: async (id) => { await (id ? useSong(id) : useSample()); showMenu(); },
    favorites: () => profiles.active.settings.favorites ?? [],
    favorite: (id, on) => {
      const { settings } = profiles.active;
      settings.favorites = [...(settings.favorites ?? []).filter((f) => f !== id), ...(on ? [id] : [])];
      changed();
    },
    addFile,
    save: keepSong,
    exit: showMenu,
  });
  app.replaceChildren(screen.root);
}

/** Utwór z innego telefonu: najpierw sprawdzamy, czy to na pewno nuty. */
async function keepSong(title: string, xml: string, from: string, group?: string): Promise<boolean> {
  await parse(xml, title);
  return (await library.add(title, xml, { from, shared: true, ...(group ? { group } : {}) })).isNew;
}

async function openSongPreview(): Promise<void> {
  if (screen || !score) return;
  const { openPreview } = await import('./ui/preview');
  if (screen) return;
  screen = openPreview(score, profiles.active.settings, { start, exit: showMenu });
  app.replaceChildren(screen.root);
}

async function start(): Promise<void> {
  if (!score || player) return;
  const { openPlayer } = await import('./ui/player');
  const opened = await openPlayer(document.body, score, profiles.active.settings, { exit: showMenu, changed });
  player = opened;
  screen?.stop();
  screen = undefined;
  app.replaceChildren();
}

async function openTile(tile: Exclude<Tile, 'recordings'>): Promise<void> {
  if (screen) return;
  const { settings } = profiles.active, { instrument } = settings;
  if (tile === 'practice') {
    screen = openPracticePage(instrument, (next) => { screen = undefined; return next === 'recordings' ? openRecordings() : openTile(next); }, showMenu);
    app.replaceChildren(screen.root);
    return;
  }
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
      pickSong, songs: () => library.list, builtIn: catalog, keep: keepSong,
      // Wbudowaną pieśń ma każdy telefon, więc nie wysyłamy jej pliku do zapisania.
      loadSong: async (id) => ({ ...await loadSong(id), ...(isBuiltIn(id) ? { xml: '' } : {}) }),
    });
  }
  if (tile === 'memory') {
    const { openMemory } = await import('./memory/screen');
    return () => openMemory({
      instrument, best: settings.memory ?? {}, save: (best) => { settings.memory = best; changed(); },
      hasPiano: () => status.names.length > 0, send: (bytes) => midi.send(bytes), exit: showMenu,
    });
  }
  if (instrument === 'guitar') {
    const g = await import('./guitar');
    if (tile === 'tuner') return () => g.openGuitarTuner(showMenu);
    if (tile === 'lessons') return () => g.openGuitarLessons(settings.guitarStars ?? {}, (stars) => { settings.guitarStars = stars; changed(); }, showMenu);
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
    instrument: profiles.active.settings.instrument,
    hasPiano: () => status.names.length > 0,
    practice: async (title, xml) => {
      await useSong((await library.add(title, xml, { recorded: true })).song.id);
      showMenu();
    },
    exit: showMenu,
  });
  app.replaceChildren(screen.root);
}

// Przycisk „wstecz” na Androidzie. Zwraca false, gdy nie ma dokąd wrócić.
const goBack = (): boolean => { if (!player && !screen) return false; showMenu(); return true; };
Object.assign(window, { goBack });
startWeb(goBack);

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
await openLibraryFile();
await restoreSong();
console.log('PianoTrainer: utwór', score?.title, score?.notes.length);
showMenu();
await midiStart;
if (!player) piano.refresh();
