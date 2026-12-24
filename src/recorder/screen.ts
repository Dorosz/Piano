import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { emulator } from '../emulator/emulator';
import { shareFile } from '../files';
import type { MidiInput } from '../midi/MidiInput';
import { arrange } from '../notation/arrange';
import { toMusicXml } from '../notation/musicxml';
import { findBeats } from '../notation/rhythm';
import { Microphone } from '../mic/Microphone';
import { midiName } from '../mic/pitch';
import type { Instrument, Profile } from '../settings';
import { button, el, errorText } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import { Keyboard, fitCanvas } from '../views/keyboard';
import { toMidiFile } from './midiFile';
import { pianoSound } from '../piano/sounds';
import { instrumentOutput, phoneOutput, pianoOutput, playRecording } from './playback';
import { Transcriber } from './transcriber';
import { clock, Recorder, Recordings, toHeard, type Recording } from './recording';

export interface RecorderOptions {
  profile: Profile;
  midi: MidiInput;
  /** Czym gra ta osoba: pianino wysyła klawisze, a pozostałych słucha mikrofon. */
  instrument: Instrument;
  hasPiano(): boolean;
  practice(title: string, xml: string): Promise<void>;
  exit(): void;
}

const NAMES = { guitar: 'Gitara', kalimba: 'Kalimba', flute: 'Flet' };
const MUSICXML = 'application/vnd.recordare.musicxml+xml';

/** Zamienia swobodną grę na zapis nutowy: szuka uderzeń, taktów, rąk i tonacji. */
export function toNotation(r: Recording, author: string): string {
  const heard = toHeard(r);
  const beats = findBeats(heard, r.speed);
  return toMusicXml(arrange(heard, beats, { level: 'full', meter: r.meter, barShift: r.barShift, oneHand: !!r.instrument }), r.title, beats.bpm, author, r.instrument && NAMES[r.instrument]);
}

export function openRecorder(options: RecorderOptions): Screen {
  const { profile, midi } = options, instrument = options.instrument === 'piano' ? undefined : options.instrument;
  const saved = new Recordings(profile.id);
  const frame = screenFrame('Moje nagrania', options.exit, options.instrument);
  let recorder: Recorder | undefined;
  /** Sprząta po bieżącym widoku: odtwarzanie, zegar, rysunek nut. */
  let leave: () => void = () => {};

  const open = (view: () => (() => void) | void, ...actions: HTMLElement[]): void => {
    leave();
    leave = () => {};
    frame.play(false);
    frame.actions.replaceChildren(...actions);
    leave = view() ?? (() => {});
  };

  function showList(problem = ''): void {
    open(() => {
      const list = el('div', 'recordings');
      const mine = saved.list.filter((r) => r.instrument === instrument);
      for (const r of mine) {
        const b = button('', () => showRecording(r), 'recording');
        b.append(el('strong', '', r.title), el('span', 'muted', `${clock(r.length)} · ${r.notes.length} nut`));
        list.append(b);
      }
      if (!mine.length) {
        list.append(el('p', 'muted', instrument === 'guitar' ? 'Tu pojawią się Twoje melodie. Nastrój gitarę, dotknij „Nagraj” i graj pojedyncze dźwięki: aplikacja zamieni je na nuty z tabulaturą. Całych uderzeń akordów nie zapisuje.'
          : instrument ? 'Tu pojawią się Twoje melodie. Dotknij „Nagraj” i graj blisko urządzenia, a aplikacja zamieni dźwięki na nuty.' : 'Tu pojawią się Twoje utwory. Dotknij „Nagraj” i graj, co chcesz: aplikacja zapamięta każdy klawisz, jego siłę, długość i pedał.'));
      }
      frame.body.replaceChildren(el('p', 'hint', problem), list);
    }, button('● Nagraj', startRecording, 'primary'));
  }

  function startRecording(): void {
    open(() => {
      const take = new Recorder();
      recorder = take;
      frame.play(true);
      const time = el('p', 'big-note', '0:00');
      const info = el('p', 'command small');
      const canvas = el('canvas', 'record-keys'), name = el('p', 'command');
      frame.body.replaceChildren(el('div', 'column center record', time, info, canvas));
      let id = 0;
      let transcriber: Transcriber | undefined, problem = instrument ? 'Włączam mikrofon…' : '';
      const mic = instrument && new Microphone({
        onState: (text) => { problem = text ?? ''; frame.setMic(!text); },
        onSamples: (samples, rate, now) => { (transcriber ??= new Transcriber(instrument, rate, take)).process(samples, now); },
      });
      if (instrument) canvas.replaceWith(name);
      mic?.start();
      const draw = (): void => {
        const now = performance.now();
        time.textContent = clock(take.elapsed(now));
        name.textContent = transcriber?.now.map(midiName).join(' ') || ' ';
        info.textContent = problem ? problem : instrument ? (take.notes.length ? `Nagrywam. Dźwięki: ${take.notes.length}` : 'Graj. Nagranie ruszy od pierwszego dźwięku.') : !options.hasPiano() && !emulator.on ? 'Nie widzę pianina. Podłącz je w menu albo włącz pianino na ekranie.'
          : take.notes.length ? `Nagrywam: ${take.notes.length} nut` : 'Graj. Nagranie ruszy od pierwszego klawisza.';
        drawKeys(canvas, held);
        id = requestAnimationFrame(draw);
      };
      draw();
      // Wyjście w dowolny sposób zapisuje nagranie, żeby pomysł nie przepadł.
      return () => { cancelAnimationFrame(id); mic?.stop(); frame.setMic(false); finish(take); };
    }, button('■ Zakończ', () => showList(), 'primary'));
  }

  let lastProblem = '';
  function finish(take: Recorder): void {
    recorder = undefined;
    held.clear();
    const now = new Date();
    const r = take.finish(performance.now(), `Mój utwór ${now.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}, ${now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`);
    if (!r) return;
    if (instrument) r.instrument = instrument;
    try { saved.add(r); lastProblem = ''; } catch (e) { lastProblem = errorText(e); }
    // Po zakończeniu pokazujemy od razu nowe nagranie.
    queueMicrotask(() => { if (!stopped) showRecording(r, lastProblem); });
  }

  function showRecording(r: Recording, problem = ''): void {
    let stopPlaying: (() => void) | undefined;
    open(() => {
      const message = el('p', 'hint', problem);
      const run = (action: () => Promise<void> | void): void => {
        message.textContent = '';
        void (async () => action())().catch((e: unknown) => { message.textContent = errorText(e); });
      };
      const save = (): void => run(() => saved.save());

      const name = button(r.title, () => {
        const title = (prompt('Nazwa utworu', r.title) ?? '').trim().slice(0, 80);
        if (!title) return;
        r.title = title;
        name.textContent = title;
        save();
        void redraw();
      }, 'title');
      const canvas = el(r.instrument ? 'p' : 'canvas', r.instrument ? 'command' : 'record-keys');
      let starting = false;
      const play = button('▶ Odtwórz', () => run(async () => {
        if (stopPlaying) { stopPlaying(); return; }
        if (starting) return;
        const output = r.instrument ? instrumentOutput(r.instrument, r.notes.map(([, , n]) => n)) : options.hasPiano()
          ? pianoOutput((bytes) => midi.send(bytes), (e) => { message.textContent = errorText(e); stopPlaying?.(); })
          : phoneOutput();
        starting = true;
        if (!r.instrument && !options.hasPiano()) await pianoSound.ready();
        starting = false;
        if (!play.isConnected) { output.close(); return; }
        play.textContent = '■ Zatrzymaj';
        canvas.hidden = false;
        stopPlaying = playRecording(r, output, (_, keys) => { if (canvas instanceof HTMLCanvasElement) drawKeys(canvas, keys); else canvas.textContent = [...keys].map(midiName).join(' ') || ' '; }, () => {
          stopPlaying = undefined;
          play.textContent = '▶ Odtwórz';
          canvas.hidden = true;
        });
      }), 'primary');
      canvas.hidden = true;

      const sheet = el('div', 'record-sheet');
      let osmd: OpenSheetMusicDisplay | undefined;
      let turn = 0;
      const redraw = async (): Promise<void> => {
        const mine = ++turn;
        try {
          const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
          if (mine !== turn) return;
          osmd ??= new OpenSheetMusicDisplay(sheet, {
            backend: 'svg', autoResize: false, drawTitle: false, drawComposer: false, drawPartNames: false, drawPartAbbreviations: false,
          });
          await osmd.load(await picture(toNotation(r, profile.name)));
          if (mine !== turn) return;
          osmd.Zoom = 0.62;
          osmd.render();
        } catch (e) {
          console.error(e);
          if (mine === turn) message.textContent = 'Nie udało się narysować nut. Nagranie jest zapisane i można je odtworzyć.';
        }
      };
      const change = (apply: () => void): void => { apply(); refresh(); save(); void redraw(); };
      const speeds = ([[0.5, 'Wolniej'], [1, 'Wykryte'], [2, 'Szybciej']] as const).map(([value, label]) =>
        ({ value, b: button(label, () => change(() => { r.speed = value; r.barShift = 0; })) }));
      const meters = ([4, 3] as const).map((value) =>
        ({ value, b: button(`${value}/4`, () => change(() => { r.meter = value; r.barShift = 0; })) }));
      const refresh = (): void => {
        for (const { value, b } of speeds) b.setAttribute('aria-pressed', String(value === r.speed));
        for (const { value, b } of meters) b.setAttribute('aria-pressed', String(value === r.meter));
      };
      refresh();

      const pdf = button('Nuty do druku (PDF)', () => {
        pdf.disabled = true;
        run(async () => {
          try {
            const xml = toNotation(r, profile.name);
            const file = r.instrument ? await (await import('../print/song')).songPdf((await import('../score/loadScore')).loadScore(xml, r.title), r.instrument)
              : await (await import('../print/pdf')).toPdf(xml);
            await shareFile(r.title, 'pdf', 'application/pdf', file);
          } finally { pdf.disabled = false; }
        });
      });
      const buttons = el('div', 'column record-buttons', name, message, play, canvas,
        button('Ćwicz ten utwór', () => run(() => options.practice(r.title, toNotation(r, profile.name)))),
        pdf,
        el('div', 'segmented',
          button('MusicXML', () => run(() => shareFile(r.title, 'musicxml', MUSICXML, new TextEncoder().encode(toNotation(r, profile.name))))),
          button('MIDI', () => run(() => shareFile(r.title, 'mid', 'audio/midi', toMidiFile(r))))),
        el('p', 'muted', 'Nuty się nie zgadzają? Zmień tempo i takt:'),
        el('div', 'segmented', ...speeds.map((s) => s.b)),
        el('div', 'segmented', ...meters.map((m) => m.b),
          button('← Takt', () => change(() => { r.barShift--; })), button('Takt →', () => change(() => { r.barShift++; }))),
        button('Usuń nagranie', () => {
          if (confirm(`Usunąć „${r.title}”?`)) { run(() => saved.remove(r)); showList(); }
        }, 'quiet'));
      frame.body.replaceChildren(el('div', 'record-detail', buttons, sheet));
      void redraw();
      return () => { turn++; stopPlaying?.(); };
    }, button('← Nagrania', () => showList()), button('● Nagraj', startRecording));
    // W tle zegar stoi, więc pianino trzymałoby ostatni dźwięk.
    hide = () => stopPlaying?.();
  }

  /** Gitara ma pod nutami tabulaturę. */
  async function picture(xml: string): Promise<string> {
    if (instrument !== 'guitar') return xml;
    const [{ loadScore }, { fitTo }, { tabXml }] = await Promise.all([import('../score/loadScore'), import('../practice/fit'), import('../guitar/tab')]);
    const fitted = fitTo(loadScore(xml, ''), 'guitar');
    return fitted ? tabXml(fitted.score, fitted.notes, fitted.shift) : xml;
  }

  const held = new Set<number>();
  let hide: () => void = () => {};
  const onVisibility = (): void => {
    if (!document.hidden) return;
    if (recorder) showList();
    else hide();
  };
  document.addEventListener('visibilitychange', onVisibility);
  let stopped = false;
  showList();

  return {
    root: frame.root,
    noteOn(note, velocity) { held.add(note); recorder?.noteOn(note, velocity, performance.now()); },
    noteOff(note) { held.delete(note); recorder?.noteOff(note, performance.now()); },
    pedal: (value) => recorder?.pedalMove(value, performance.now()),
    releaseAll() { held.clear(); recorder?.releaseAll(performance.now()); },
    stop() {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      leave();
      frame.stop();
    },
  };
}

const none = new Set<number>();
function drawKeys(canvas: HTMLCanvasElement, lit: Set<number>): void {
  if (!canvas.isConnected || canvas.hidden) return;
  const { ctx, w, h } = fitCanvas(canvas);
  new Keyboard(ctx, 21, 108, w, 0, h).draw({ lit, pressed: none, expected: none, wrong: new Map(), timeMs: 0 });
}
