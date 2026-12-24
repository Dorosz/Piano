import { createDock, emulatorToggle } from '../emulator/dock';
import { emulator } from '../emulator/emulator';
import { playByTouch } from '../emulator/touch';
import { listenTo } from '../mic/listen';
import { songPicker } from '../songs/picker';
import { buildSteps } from '../score/steps';
import type { Score } from '../score/types';
import type { Instrument } from '../settings';
import { button, el } from '../ui/dom';
import { screenFrame, type Screen } from '../ui/screen';
import type { View } from '../views/View';
import { networkHint, NO_CONNECTION, phoneFinder, showCode } from './finder';
import { createLink, SHARE_MARK } from './link';
import { arrange, PART_NAMES, partsFor } from './parts';
import { MAX_MEMBERS, Room, type Change } from './room';
import { DUET_SONGS, fromScore } from './songs';
import { LEAD_IN_BEATS, Together, type Progress } from './Together';
import { DEVICE } from '../desktop';
import { web } from '../web';

const INSTRUMENTS: [Instrument, string][] = [['piano', 'Pianino'], ['guitar', 'Gitara'], ['kalimba', 'Kalimba'], ['flute', 'Flet']];
/** Co tyle zapraszający podaje swoją pozycję. */
const BEAT_MS = 400;

export interface DuetOptions {
  name: string;
  instrument: Instrument;
  hasPiano(): boolean;
  pickSong(): Promise<Score | undefined>;
  /** Utwory z listy na tym telefonie. */
  songs(): { id: string; title: string }[];
  /** Pieśni wbudowane w aplikację. */
  builtIn(): Promise<{ id: string; title: string }[]>;
  loadSong(id: string): Promise<Score>;
  /** Zapisuje utwór z innego telefonu. @returns czy jest nowy */
  keep(title: string, xml: string, from: string): Promise<boolean>;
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
  /** Adres tego telefonu, gdy zaprasza. */
  let myAddress = '', myCode = '';
  const whereToJoin = (): string => [myAddress, myCode && `kod ${showCode(myCode)}`].filter(Boolean).join(' albo ');
  let closed = false;
  /** Ostatni utwór sprawdzony na liście utworów. */
  let kept = '';

  const makeLink = () => createLink({
    onFound: (list) => showFound(list),
    onOpen: () => connected(),
    onText: (text, peer) => room?.receive(text, peer),
    onProblem: (text) => showProblem(text),
    onCode: (code) => { myCode = code; codeReady(); if (room?.setup && hosting && !play) lobby(); },
    onClose: (reason, peer) => {
      if (closed) return;
      // Bez jednego gościa reszta gra dalej razem.
      if (hosting && room && peer !== undefined) { room.left(peer); if (!play) lobby(); return; }
      lost(reason ?? (room ? 'Połączenie z zapraszającym telefonem zostało przerwane.' : NO_CONNECTION));
    },
  });
  let link = makeLink();
  /** Pianino prawdziwe albo na ekranie. */
  const hasPiano = (): boolean => emulator.on || o.hasPiano();
  const unsubscribe = emulator.subscribe(() => { if (room?.setup && !play) lobby(); });

  // --- Połączenie ---

  let showFound: (list: { name: string; address: string }[]) => void = () => {};
  let showProblem: (text: string) => void = () => {};
  let codeReady: () => void = () => {};
  let searching = 0;
  function start(problem = ''): void {
    clearInterval(searching);
    showFound = () => {};
    showProblem = () => {};
    codeReady = () => {};
    const card = (title: string, text: string, open: () => void): HTMLElement => {
      const b = button('', open, 'tile');
      b.append(el('strong', '', title), el('span', '', text));
      return b;
    };
    frame.body.replaceChildren(
      el('p', '', `Od dwóch do ${MAX_MEMBERS} osób, każda ze swoim urządzeniem i instrumentem. ${web ? 'Najlepiej w tej samej sieci Wi‑Fi.' : 'Wszystkie telefony muszą być w tej samej sieci Wi‑Fi.'}`),
      el('div', 'tiles', card('Zaproś', 'Wybierz na jednym telefonie. Pozostałe osoby do Ciebie dołączą.', invite),
        card('Dołącz', 'Wybierz na pozostałych telefonach, gdy pierwszy już zaprasza.', join)),
      el('p', 'hint', problem));
  }

  function invite(): void {
    hosting = true;
    const hint = networkHint();
    showProblem = hint.problem;
    myAddress = myCode = '';
    const text = el('p', 'command', 'Czekam na pierwszą osobę…'), address = el('p', 'muted', 'Na pozostałych telefonach: Wspólne granie, Dołącz.');
    const code = el('div', 'column center');
    codeReady = () => {
      if (!myCode || link.offline) return;
      code.replaceChildren(el('p', 'muted', web ? 'Na pozostałych urządzeniach: Wspólne granie, Dołącz. Wpiszcie tam kod:' : 'Kto gra w przeglądarce, wpisuje kod:'), el('p', 'command code', showCode(myCode)));
    };
    if (web) { address.textContent = ''; code.append(el('p', 'muted', 'Przygotowuję kod…')); }
    frame.body.replaceChildren(el('div', 'column center waiting', text, address, code, hint.root, button('Wróć', back)));
    link.host(o.name).then((a) => {
      myAddress = a ?? '';
      if (a) address.textContent = `Na pozostałych telefonach: Wspólne granie, Dołącz. Gdy telefony się nie widzą, wpisz na nich adres tego ${DEVICE}:`;
      if (a) address.after(el('p', 'command', a));
      if (link.offline) hint.noWifi();
      if (link.offline) code.replaceChildren();
    },
      (e: unknown) => fail(e));
  }

  function join(): void {
    hosting = false;
    const finder = phoneFinder((address) => { link.connect(address).catch((e: unknown) => fail(e)); }, back);
    showProblem = finder.problem;
    showFound = (found) => finder.show(found.filter((p) => !p.name.startsWith(SHARE_MARK)));
    frame.body.replaceChildren(finder.root);
    link.browse().then(() => { if (link.offline) finder.noWifi(); }).catch((e: unknown) => fail(e));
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
    // Kolejna osoba dołącza do trwającego spotkania.
    if (hosting && room) return;
    room?.close();
    room = new Room(hosting, { name: o.name, instrument: o.instrument }, DUET_SONGS[0], (text, peer) => link.send(text, peer), {
      onSetup: setupChanged,
      onProgress: (p, from) => play?.partner(from, p),
      onBeat: (beat, at) => play?.align(beat, at),
      onStop: (name) => { endPlay(); notice = `${name} kończy granie.`; lobby(); },
      onNotice: (text) => { notice = text; if (!play) lobby(); },
      onProblem: lost,
    });
    frame.body.replaceChildren(el('div', 'column center waiting', el('p', 'command', 'Połączono. Ustalam szczegóły…')));
  }

  // --- Ustalenia ---

  /** Własny utwór zostaje na każdym telefonie, który z nim grał. */
  function keepSong(): void {
    const { song, setup } = room!;
    if (!song.xml || song.xml === kept) return;
    kept = song.xml;
    o.keep(song.title, song.xml, setup!.members[0].name).then((isNew) => {
      if (!isNew || !room) return;
      notice = `„${song.title}” jest już na Twojej liście utworów.`;
      if (!play) lobby();
    }).catch((e: unknown) => console.error(e));
  }

  function setupChanged(): void {
    keepSong();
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
    const picks = el('div', 'picks-row');
    const pick = (title: string, open: () => void): void => {
      const b = button(title, open);
      b.setAttribute('aria-pressed', String(title === song.title));
      picks.append(b);
    };
    const load = (get: () => Promise<Score | undefined>): void => {
      get().then((score) => {
        if (!score || !room) return;
        const own = fromScore(score);
        // Ten telefon już ma ten plik.
        kept = own.xml ?? '';
        change({ song: own });
      }).catch((e: unknown) => { notice = e instanceof Error ? e.message : String(e); if (room && !play) lobby(); });
    };
    const mySongs = o.songs();
    for (const s of DUET_SONGS) pick(s.title, () => change({ song: s }));
    if (![...DUET_SONGS, ...mySongs].some((s) => s.title === song.title)) pick(song.title, () => {});
    for (const s of mySongs) pick(s.title, () => load(() => o.loadSong(s.id)));
    picks.append(button('Wbudowane utwory…', () => {
      o.builtIn().then((all) => {
        if (!room || play) return;
        frame.body.replaceChildren(songPicker(all, (id) => { lobby(); load(() => o.loadSong(id)); }, lobby));
      }).catch((e: unknown) => { notice = e instanceof Error ? e.message : String(e); lobby(); });
    }));
    picks.append(button('Dodaj plik…', () => load(o.pickSong)));

    const members = el('div', 'duet-members', ...setup.members.map((m, i) => {
      const parts = partsFor(song, m.instrument);
      return el('section', `panel member${m.ready ? ' ready' : ''}`,
        el('div', 'row between', el('strong', '', `${m.name}${i === me ? ' (Ty)' : ''}`), el('span', m.ready ? 'good' : 'muted', m.ready ? 'Gotowe' : 'Jeszcze nie')),
        choices('Instrument', INSTRUMENTS, m.instrument, (instrument) => change({ member: i, instrument })),
        parts.length ? choices('Partia', parts.map((p) => [p, PART_NAMES[p]]), m.part, (part) => change({ member: i, part }))
          : el('p', 'hint', m.instrument === 'kalimba' ? 'Kalimba nie ma czarnych klawiszy i nie zagra tego utworu. Wybierz inny.' : 'Ten utwór ma dźwięki spoza tego instrumentu. Wybierz inny.'));
    }));

    const mine = room!.mine!;
    const playable = setup.members.every((m) => partsFor(song, m.instrument).length);
    const ready = button(mine.ready ? 'Jeszcze nie' : 'Gotowe', () => {
      notice = '';
      if (!mine.ready) startMic(mine.instrument);
      room?.change({ ready: !mine.ready });
    }, mine.ready ? '' : 'primary');
    const alone = setup.members.length < 2;
    ready.disabled = !playable || alone;
    const waitingFor = setup.members.filter((m) => !m.ready).map((m) => m.name).join(', ');
    const moreText = hosting && setup.members.length < MAX_MEMBERS ? ` Może jeszcze ktoś dołączyć${whereToJoin() ? `: ${whereToJoin()}` : ''}.` : '';
    const problem = micProblem || notice || (mine.instrument === 'piano' && !hasPiano() ? 'Nie widzę pianina. Podłącz je w menu albo włącz „Instrument na ekranie”.' : '');
    frame.body.replaceChildren(picks, members,
      el('div', 'duet-options', choices('Sposób', [['wait', 'Czekamy na siebie'], ['flow', 'Równe tempo']], setup.mode, (mode) => change({ mode })),
        choices('Tempo', [[50, '50%'], [75, '75%'], [100, '100%']], setup.tempo, (tempo) => change({ tempo }))),
      el('div', 'row between duet-ready', el('p', problem ? 'hint' : 'muted',
        problem || (alone ? `Czekam na kolejną osobę${whereToJoin() ? `: ${whereToJoin()}` : ''}.` : (mine.ready ? `Czekamy na „Gotowe”: ${waitingFor}.` : 'Start nastąpi, gdy wszyscy dotkną „Gotowe”.') + moreText)), ready));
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
    const m = listenTo(instrument, { wanted: () => play?.wanted(), heard: (midi) => play?.heard(midi), onState });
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
  /** Postęp innej osoby. */
  partner(id: number, p: Progress): void;
  heard(midi: number): void;
  /** Dźwięk, na który czeka mikrofon gitary i fletu. */
  wanted(): number | undefined;
  align(beat: number, at: number): void;
  stop(): void;
}

/** Odliczanie, a potem utwór: widok własnej partii i pasek pozostałych osób. */
function createPlay(room: Room, hasPiano: () => boolean, actions: { leave(): void; cancel(): void }): Play {
  const setup = room.setup!, { song } = room;
  const me = room.mine!, startAt = setup.startAt!;
  const notes = arrange(song, me.instrument, me.part)!;
  const bpm = (song.bpm * setup.tempo) / 100;
  let view: View | undefined;
  let stopped = false, started = false, over = false;

  const game = new Together(buildSteps({ notes }, 'both'), song.end, bpm, setup.mode, {
    onHit: (n) => view?.onHit(n),
    onWrong: (midi) => view?.onWrong(midi),
    onProgress: (p) => room.progress(p),
  });
  const others = room.others.map(({ id, member }) => {
    const theirs = arrange(song, member.instrument, member.part)!;
    // Zanim ktoś coś zagra, czekamy na jego pierwszą nutę.
    game.partner(id, { next: theirs[0]?.startBeat ?? null, hits: 0 });
    return { id, name: member.name, part: member.part, hits: 0, total: theirs.length };
  });

  const stage = el('div', 'stage');
  const toggle = emulatorToggle(me.instrument);
  const status = el('div', 'duet-status');
  const number = el('p', 'countdown', '10');
  const overlay = el('div', 'overlay', number, el('p', '', [me, ...others].map((m) => `${m.name}: ${PART_NAMES[m.part].toLowerCase()}.`).join(' ')),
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
    overlay.replaceChildren(el('p', 'done', 'Brawo! Zagraliście razem.'), line(me.name, game.hits, game.total), ...others.map((p) => line(p.name, p.hits, p.total)),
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
      : waiting === 'partner' ? `Czekamy: ${others.filter((p) => game.late.includes(p.id)).map((p) => p.name).join(', ')}` : 'Gracie razem';
    const key = `${text}|${others.map((p) => p.hits)}`;
    if (key !== shown) {
      shown = key;
      status.className = `duet-status ${waiting ?? ''}`;
      status.replaceChildren(el('b', '', text), ...others.map((p) => el('span', '', `${p.name}: ${p.hits} z ${p.total}`)));
    }
    view?.render(game.state, dt);
  };
  frame = requestAnimationFrame(loop);
  // Widok mierzy swój rozmiar, więc powstaje dopiero po wstawieniu ekranu.
  requestAnimationFrame(() => { void makeView(); });

  return {
    root, game,
    partner: (id, p) => {
      const who = others.find((x) => x.id === id);
      if (who) { who.hits = p.hits; game.partner(id, p); }
    },
    heard: (midi) => { if (started && !over) game.noteOn(midi); },
    wanted: () => started && !over ? [...game.state.expectedKeys][0] : undefined,
    align: (beat, at) => {
      if (!started || setup.mode === 'flow') return;
      game.align(beat + ((room.hostNow() - at) * bpm) / 60000);
    },
    stop: () => { stopped = true; cancelAnimationFrame(frame); toggle.stop(); dock?.stop(); stopTouch(); view?.unmount(); root.remove(); },
  };
}
