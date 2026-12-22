import { createDock, emulatorToggle } from '../emulator/dock';
import { emulator } from '../emulator/emulator';
import { playByTouch } from '../emulator/touch';
import { tineMicrophone } from '../kalimba';
import { Microphone } from '../mic/Microphone';
import { NoteListener } from '../mic/NoteListener';
import { buildSteps } from '../score/steps';
import type { Score } from '../score/types';
import type { Instrument } from '../settings';
import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import type { View } from '../views/View';
import { createLink } from './link';
import { arrange, PART_NAMES, partsFor } from './parts';
import { Room, type Change } from './room';
import { DUET_SONGS, fromScore, type DuetSong } from './songs';
import { LEAD_IN_BEATS, Together } from './Together';

const INSTRUMENTS: [Instrument, string][] = [['piano', 'Pianino'], ['guitar', 'Gitara'], ['kalimba', 'Kalimba']];
/** Co tyle zapraszający podaje swoją pozycję. */
const BEAT_MS = 400;

export interface DuetOptions {
  name: string;
  instrument: Instrument;
  hasPiano(): boolean;
  pickSong(): Promise<Score | undefined>;
  exit(): void;
}

export function openDuet(o: DuetOptions): Screen {
  const frame = screenFrame('Wspólne granie', o.exit);
  let room: Room | undefined;
  let play: Play | undefined;
  let mic: { stop(): void } | undefined;
  let micFor: Instrument | undefined;
  let micProblem = '';
  let notice = '';
  let hosting = false;
  let closed = false;
  /** Własne pliki wybrane w tym spotkaniu. */
  const own: DuetSong[] = [];

  const makeLink = () => createLink({
    onFound: (list) => showFound(list),
    onOpen: () => connected(),
    onText: (text) => room?.receive(text),
    onClose: (reason) => { if (!closed) lost(reason ?? (room ? 'Druga osoba się rozłączyła.' : 'Nie udało się połączyć. Sprawdź adres i czy oba telefony są w tej samej sieci Wi‑Fi.')); },
  });
  let link = makeLink();
  /** Pianino prawdziwe albo na ekranie. */
  const hasPiano = (): boolean => emulator.on || o.hasPiano();
  const unsubscribe = emulator.subscribe(() => { if (room?.setup && !play) lobby(); });

  // --- Połączenie ---

  let showFound: (list: { name: string; address: string }[]) => void = () => {};
  let searching = 0;
  function start(problem = ''): void {
    clearInterval(searching);
    showFound = () => {};
    const card = (title: string, text: string, open: () => void): HTMLElement => {
      const b = button('', open, 'tile');
      b.append(el('strong', '', title), el('span', '', text));
      return b;
    };
    frame.body.replaceChildren(
      el('p', '', 'Dwie osoby, dwa telefony, jeden utwór. Oba telefony muszą być w tej samej sieci Wi‑Fi.'),
      el('div', 'tiles', card('Zaproś', 'Wybierz na jednym telefonie. Druga osoba do Ciebie dołączy.', invite),
        card('Dołącz', 'Wybierz na drugim telefonie, gdy pierwszy już zaprasza.', join)),
      el('p', 'hint', problem));
  }

  const permission = 'iPhone zapyta o dostęp do sieci lokalnej: zezwól. Zgodę można zmienić w Ustawieniach, Prywatność i ochrona, Sieć lokalna.';
  function invite(): void {
    hosting = true;
    const text = el('p', 'command', 'Czekam na drugą osobę…'), address = el('p', 'muted', 'Na drugim telefonie: Wspólne granie, Dołącz.');
    frame.body.replaceChildren(el('div', 'column center waiting', text, address, el('p', 'muted', permission), button('Wróć', back)));
    link.host(o.name).then((a) => { if (a) address.textContent = `Na drugim telefonie: Wspólne granie, Dołącz. Adres tego telefonu: ${a}`; },
      (e: unknown) => fail(e));
  }

  function join(): void {
    hosting = false;
    const list = el('div', 'row'), text = el('p', 'command', 'Szukam telefonu…');
    const input = el('input');
    input.inputMode = 'decimal';
    input.placeholder = '192.168.1.23';
    input.setAttribute('aria-label', 'Adres drugiego telefonu');
    const connect = (address: string, name = ''): void => {
      text.textContent = `Łączę${name ? `: ${name}` : ''}…`;
      link.connect(address).catch((e: unknown) => fail(e));
    };
    showFound = (found) => {
      text.textContent = found.length ? 'Do kogo dołączasz?' : 'Szukam telefonu…';
      list.replaceChildren(...found.map((p) => button(p.name, () => connect(p.address, p.name), 'primary')));
    };
    frame.body.replaceChildren(el('div', 'column center waiting', text, list, el('p', 'muted', permission),
      el('div', 'row', input, button('Połącz z adresem', () => {
        const value = input.value.trim().replace(/,/g, '.');
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) connect(value);
        else text.textContent = 'Wpisz adres widoczny na drugim telefonie, np. 192.168.1.23.';
      })), button('Wróć', back)));
    link.browse().catch((e: unknown) => fail(e));
  }

  const fail = (e: unknown): void => lost(e instanceof Error ? e.message : String(e));
  const back = (): void => lost('');
  /** Zamyka połączenie i wraca na początek. */
  function lost(problem: string): void {
    leaveRoom();
    link.close();
    if (closed) return;
    link = makeLink();
    start(problem);
  }
  function leaveRoom(): void {
    play?.stop();
    play = undefined;
    room?.close();
    room = undefined;
    stopMic();
    notice = '';
  }

  function connected(): void {
    room?.close();
    room = new Room(hosting, { name: o.name, instrument: o.instrument }, DUET_SONGS[0], (text) => link.send(text), {
      onSetup: setupChanged,
      onProgress: (p) => play?.game.partner(p) ?? undefined,
      onBeat: (beat, at) => play?.align(beat, at),
      onStop: () => { endPlay(); notice = `${room?.partner?.name ?? 'Druga osoba'} kończy granie.`; lobby(); },
      onProblem: lost,
    });
    frame.body.replaceChildren(el('div', 'column center waiting', el('p', 'command', 'Połączono. Ustalam szczegóły…')));
  }

  // --- Ustalenia ---

  function setupChanged(): void {
    const { startAt } = room!.setup!;
    if (startAt === undefined) { if (play) endPlay(); lobby(); }
    else if (!play) countdown();
  }

  function choices<T extends string | number>(label: string, options: [T, string][], value: T, set: (v: T) => void): HTMLElement {
    const row = el('div', 'segmented');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    row.append(...options.map(([v, text]) => {
      const b = button(text, () => { if (v !== value) set(v); });
      b.setAttribute('aria-pressed', String(v === value));
      return b;
    }));
    return row;
  }
  const change = (c: Change): void => { notice = ''; room?.change(c); };

  function lobby(): void {
    const { setup, song, me } = room!;
    if (!setup) return;
    const picks = el('div', 'people picks-row');
    const songs = [...DUET_SONGS, ...own];
    if (!songs.some((s) => s.title === song.title)) songs.push(song);
    for (const s of songs) {
      const b = button(s.title, () => change({ song: s }));
      b.setAttribute('aria-pressed', String(s.title === song.title));
      picks.append(b);
    }
    picks.append(button('Własny plik…', () => {
      o.pickSong().then((score) => {
        if (!score || !room) return;
        const s = fromScore(score);
        own.push(s);
        change({ song: s });
      }).catch((e: unknown) => { notice = e instanceof Error ? e.message : String(e); if (room && !play) lobby(); });
    }));

    const members = el('div', 'duet-members', ...setup.members.map((m, i) => {
      const parts = partsFor(song, m.instrument);
      return el('section', `panel member${m.ready ? ' ready' : ''}`,
        el('div', 'row between', el('strong', '', `${m.name}${i === me ? ' (Ty)' : ''}`), el('span', m.ready ? 'good' : 'muted', m.ready ? 'Gotowe' : 'Jeszcze nie')),
        choices('Instrument', INSTRUMENTS, m.instrument, (instrument) => change({ member: i as 0 | 1, instrument })),
        parts.length ? choices('Partia', parts.map((p) => [p, PART_NAMES[p]]), m.part, (part) => change({ member: i as 0 | 1, part }))
          : el('p', 'hint', 'Kalimba nie ma czarnych klawiszy i nie zagra tego utworu. Wybierz inny.'));
    }));

    const mine = room!.mine!;
    const playable = setup.members.every((m) => partsFor(song, m.instrument).length);
    const ready = button(mine.ready ? 'Jeszcze nie' : 'Gotowe', () => {
      notice = '';
      if (!mine.ready) startMic(mine.instrument);
      room?.change({ ready: !mine.ready });
    }, mine.ready ? '' : 'primary');
    ready.disabled = !playable;
    const problem = micProblem || notice || (mine.instrument === 'piano' && !hasPiano() ? 'Ten telefon nie widzi pianina. Podłącz je w menu albo włącz „Instrument na ekranie”.' : '');
    frame.body.replaceChildren(picks, members,
      el('div', 'duet-options', choices('Sposób', [['wait', 'Czekamy na siebie'], ['flow', 'Równe tempo']], setup.mode, (mode) => change({ mode })),
        choices('Tempo', [[50, '50%'], [75, '75%'], [100, '100%']], setup.tempo, (tempo) => change({ tempo }))),
      el('div', 'row between duet-ready', el('p', problem ? 'hint' : 'muted',
        problem || (mine.ready ? `Czekamy, aż ${room!.partner!.name} da znak.` : 'Start nastąpi, gdy oboje dotkniecie „Gotowe”.')), ready));
  }

  // --- Mikrofon ---

  /** Musi ruszyć od dotknięcia, bo inaczej iPhone go nie włączy. */
  function startMic(instrument: Instrument): void {
    if (instrument === 'piano') { stopMic(); return; }
    if (mic && micFor === instrument && !micProblem) return;
    stopMic();
    micFor = instrument;
    const onState = (problem?: string): void => {
      micProblem = problem ?? '';
      frame.setMic(!problem);
      if (problem && room && !play) { room.change({ ready: false }); lobby(); }
    };
    if (instrument === 'kalimba') {
      const m = tineMicrophone((midis) => midis.forEach((midi) => play?.heard(midi)), onState);
      m.start();
      mic = m;
      return;
    }
    let listener: NoteListener | undefined;
    const m = new Microphone({
      onState,
      onSamples: (samples, rate, now) => {
        listener ??= new NoteListener(rate);
        const wanted = play?.wanted();
        if (listener.process(samples, now, wanted)) play?.heard(wanted!);
      },
    });
    m.start();
    mic = m;
  }
  function stopMic(): void {
    mic?.stop();
    mic = undefined;
    micFor = undefined;
    micProblem = '';
    frame.setMic(false);
  }

  // --- Odliczanie i granie ---

  function countdown(): void {
    play = createPlay(room!, hasPiano, { leave: () => { room?.stop(); endPlay(); lobby(); }, cancel: () => room?.change({ ready: false }) });
    frame.root.append(play.root);
  }
  function endPlay(): void {
    play?.stop();
    play = undefined;
  }

  start();
  return {
    root: frame.root,
    stop: () => { closed = true; unsubscribe(); leaveRoom(); link.close(); frame.stop(); },
    noteOn: (midi) => { if (room?.mine?.instrument === 'piano') play?.heard(midi); },
    noteOff: (midi) => play?.game.noteOff(midi),
    releaseAll: () => play?.game.state.pressedKeys.clear(),
  };
}

interface Play {
  root: HTMLElement;
  game: Together;
  heard(midi: number): void;
  /** Dźwięk, na który czeka mikrofon gitary. */
  wanted(): number | undefined;
  align(beat: number, at: number): void;
  stop(): void;
}

/** Odliczanie, a potem utwór: widok własnej partii i pasek drugiej osoby. */
function createPlay(room: Room, hasPiano: () => boolean, actions: { leave(): void; cancel(): void }): Play {
  const setup = room.setup!, { song } = room;
  const me = room.mine!, partner = room.partner!, startAt = setup.startAt!;
  const notes = arrange(song, me.instrument, me.part)!;
  const bpm = (song.bpm * setup.tempo) / 100;
  let view: View | undefined;
  let partnerHits = 0, stopped = false, started = false, over = false;

  const game = new Together(buildSteps({ notes }, 'both'), song.end, bpm, setup.mode, {
    onHit: (n) => view?.onHit(n),
    onWrong: (midi) => view?.onWrong(midi),
    onProgress: (p) => room.progress(p),
  });
  // Zanim druga osoba coś zagra, czekamy na jej pierwszą nutę.
  const theirs = arrange(song, partner.instrument, partner.part)!;
  const theirTotal = theirs.length;
  game.partner({ next: theirs[0]?.startBeat ?? null, hits: 0 });
  const listen = game.partner.bind(game);
  game.partner = (p) => { partnerHits = p.hits; listen(p); };

  const stage = el('div', 'stage');
  const toggle = emulatorToggle(me.instrument);
  const status = el('div', 'duet-status');
  const number = el('p', 'countdown', '10');
  const overlay = el('div', 'overlay', number, el('p', '', `${me.name}: ${PART_NAMES[me.part].toLowerCase()}. ${partner.name}: ${PART_NAMES[partner.part].toLowerCase()}.`),
    button('Jeszcze nie', () => actions.cancel()));
  const root = el('div', 'player', stage, status, el('div', 'player-bar', toggle.root, button('Zakończ', () => actions.leave())), overlay);
  stage.addEventListener('pointerdown', () => { if (!emulator.on && (me.instrument !== 'piano' || !hasPiano())) game.pass(); });
  // Gitara dostaje gryf pod tabulaturą; klawisze i języczki są już narysowane w widoku.
  const dock = me.instrument === 'guitar' ? createDock('guitar', (shown) => root.classList.toggle('docked', shown)) : undefined;
  if (dock) root.insertBefore(dock.root, overlay);
  const stopTouch = playByTouch(stage, me.instrument, (x, y) => view?.spotAt?.(x, y));

  const makeView = async (): Promise<void> => {
    const next = me.instrument === 'piano' ? new (await import('../views/FallingView')).FallingView()
      : new (await import('../views/LaneView')).LaneView(me.instrument, me.part === 'chords' ? song.chords : undefined);
    if (stopped) return;
    await next.mount(stage, {
      score: { title: song.title, bpm, notes, measureBeats: song.bars, xml: '' }, steps: game.steps, hand: 'both', noteNames: true,
    });
    view = next;
  };

  const showEnd = (): void => {
    over = true;
    const line = (name: string, hits: number, total: number): HTMLElement => el('p', '', `${name}: ${hits} z ${total} dźwięków`);
    overlay.replaceChildren(el('p', 'done', 'Brawo! Zagraliście razem.'), line(me.name, game.hits, game.total), line(partner.name, partnerHits, theirTotal),
      button('Zagrajmy jeszcze raz', () => actions.leave(), 'primary'));
    root.append(overlay);
  };

  let frame = 0, last = performance.now(), sent = 0, shown = '';
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(100, Math.max(0, now - last));
    last = now;
    const elapsed = room.hostNow() - startAt;
    if (elapsed < 0) {
      const left = String(Math.ceil(-elapsed / 1000));
      if (number.textContent !== left) number.textContent = left;
    } else if (!started) {
      started = true;
      overlay.remove();
    }
    if (started && !over) {
      if (setup.mode === 'flow') game.moveTo(-LEAD_IN_BEATS + (elapsed * bpm) / 60000);
      else {
        game.tick(dt);
        if (now - sent > BEAT_MS) { sent = now; room.beat(game.state.playheadBeat); }
      }
      if (game.ended) showEnd();
    }
    const { waiting } = game;
    const text = !started || over ? '' : waiting === 'me' ? (emulator.on || (me.instrument === 'piano' && hasPiano()) ? 'Teraz Ty' : 'Teraz Ty. Nie słyszę? Dotknij ekranu.')
      : waiting === 'partner' ? `Czekamy: ${partner.name}` : 'Gracie razem';
    const key = `${text}|${partnerHits}`;
    if (key !== shown) {
      shown = key;
      status.className = `duet-status ${waiting ?? ''}`;
      status.replaceChildren(el('b', '', text), el('span', '', `${partner.name}: ${partnerHits} z ${theirTotal}`));
    }
    view?.render(game.state, dt);
  };
  frame = requestAnimationFrame(loop);
  // Widok mierzy swój rozmiar, więc powstaje dopiero po wstawieniu ekranu.
  requestAnimationFrame(() => { void makeView(); });

  return {
    root, game,
    heard: (midi) => { if (started && !over) game.noteOn(midi); },
    wanted: () => started && !over ? [...game.state.expectedKeys][0] : undefined,
    align: (beat, at) => {
      if (!started || setup.mode === 'flow') return;
      game.align(beat + ((room.hostNow() - at) * bpm) / 60000);
    },
    stop: () => { stopped = true; cancelAnimationFrame(frame); toggle.stop(); dock?.stop(); stopTouch(); view?.unmount(); root.remove(); },
  };
}
