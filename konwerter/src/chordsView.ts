import { toMusicXml } from '../../src/notation/musicxml';
import { findBeats, type Beats } from '../../src/notation/rhythm';
import type { Heard } from '../../src/notation/types';
import { hearChords } from './chordAudio';
import { accompany, chordName, parseSong, type Naming, type Song, type Style } from './chords';
import { guitarDiagram, guitarShape } from '../../src/guitar/shapes';
import { pianoDiagram } from './diagrams';
import { captureButton } from './capture';
import { saveFile, dropFiles } from './file';
import { decode, playTones, stop } from './sound';
import { listen, toNotes, type Activity } from './transcribe';

const EXAMPLE = `C                G
Wlazł kotek na płotek
F     G   C
i mruga, i mruga`;

const HTML = `
  <label class="drop small" id="chordDrop">
    <input id="chordFile" type="file" accept="audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm" />
    <strong>Rozpoznaj akordy z nagrania</strong>
    <span>Wybierz albo upuść MP3, WAV, M4A, OGG, FLAC lub film MP4. Możesz też wkleić gotowy tekst poniżej.</span>
  </label>
  <div class="row"><button id="chordCapture" type="button">● Nagraj dźwięk z karty przeglądarki</button>
    <span class="hint">Gdy nagranie da się tylko odtworzyć na stronie. Nagrywaj tylko to, do czego masz prawo, i na własny użytek.</span></div>
  <p id="chordStatus" role="status"></p>
  <progress id="chordProgress" max="1" value="0" hidden></progress>
  <div class="fields" id="chordAudio" hidden>
    <label>Tempo nagrania
      <select id="chordSpeed"><option value="0.5">Dwa razy wolniejsze</option><option value="1" selected>Wykryte</option><option value="2">Dwa razy szybsze</option></select>
    </label>
    <div class="field">Początek taktu
      <span class="row"><button id="chordBack" type="button">← Wcześniej</button><button id="chordForward" type="button">Później →</button></span>
    </div>
    <p class="hint">Te ustawienia rozpoznają akordy od nowa i zastąpią tekst.</p>
  </div>
  <div class="split">
    <div>
      <label class="wide">Tytuł <input id="chordTitle" maxlength="80" value="Moja piosenka" /></label>
      <label class="wide">Tekst z akordami
        <textarea id="chordText" rows="14" spellcheck="false"></textarea>
      </label>
      <p class="hint">Akordy mogą stać nad tekstem, na końcu wiersza, w nawiasach [Am] albo w taktach | C | G |.</p>
    </div>
    <div>
      <div class="fields">
        <label>Nazwy akordów
          <select id="chordNaming"><option value="">Rozpoznaj</option><option value="pl">Polskie: a, h, B</option><option value="en">Angielskie: Am, Bm, Bb</option></select>
        </label>
        <label>Chwyty
          <select id="chordShapes"><option value="both">Gitara i pianino</option><option value="guitar">Gitara</option><option value="piano">Pianino</option><option value="">Bez chwytów</option></select>
        </label>
        <label>Metrum <select id="chordMeter"><option value="4">4/4</option><option value="3">3/4 (walc)</option></select></label>
        <label>Jeden akord trwa
          <select id="chordLength"><option value="0.5">Pół taktu</option><option value="1" selected>Takt</option><option value="2">Dwa takty</option></select>
        </label>
        <label>Tempo <input id="chordBpm" type="number" min="30" max="240" value="80" /></label>
        <label>Pianino gra
          <select id="chordStyle"><option value="held">Łatwo: przytrzymany akord</option><option value="pulse">Średnio: akord co uderzenie</option><option value="broken">Trudniej: akord rozłożony</option></select>
        </label>
      </div>
      <div class="row bar">
        <button id="chordPlay" type="button">▶ Posłuchaj akordów</button>
        <button id="chordPrint" type="button">Drukuj lub zapisz PDF</button>
        <button id="chordSave" type="button" class="main">Zapisz plik do ćwiczeń</button>
      </div>
      <p class="hint" id="chordInfo"></p>
      <p id="chordSaved" role="status"></p>
    </div>
  </div>
  <article id="sheet" class="sheet" aria-label="Podgląd wydruku"></article>`;

/** Zakładka „Akordy”: tekst z akordami albo nagranie → śpiewnik i plik do ćwiczeń. */
export function chordsView(root: HTMLElement): { stop(): void } {
  root.innerHTML = HTML;
  const $ = <T extends HTMLElement>(id: string): T => root.querySelector<T>(`#${id}`)!;
  const value = (id: string): string => $<HTMLInputElement>(id).value;
  const area = $<HTMLTextAreaElement>('chordText');
  area.value = EXAMPLE;

  let song: Song;
  let analysis: { activity: Activity; heard: Heard[]; duration: number } | undefined;
  let beats: Beats | undefined;
  let barShift = 0, busy = false, playing = false;

  const meter = (): 3 | 4 => value('chordMeter') === '3' ? 3 : 4;
  const bpm = (): number => Math.min(240, Math.max(30, Math.round(Number(value('chordBpm'))) || 80));
  const say = (text: string, error = false): void => {
    $('chordStatus').textContent = text;
    $('chordStatus').classList.toggle('error', error);
  };
  const halt = (): void => { if (playing) stop(); };

  function update(): void {
    halt();
    $('chordSaved').textContent = '';
    song = parseSong(area.value, {
      naming: (value('chordNaming') || undefined) as Naming | undefined, meter: meter(), beatsPerChord: beatsPerChord(),
    });
    if (song.title && document.activeElement !== $('chordTitle')) $<HTMLInputElement>('chordTitle').value = song.title;
    const count = song.sequence.length;
    for (const id of ['chordPlay', 'chordSave', 'chordPrint']) $<HTMLButtonElement>(id).disabled = !count;
    $('chordInfo').textContent = count
      ? `Odczytane akordy: ${unique().map((c) => chordName(c, song.naming)).join(', ')}. Zapis ${song.naming === 'pl' ? 'polski: B to dźwięk pod H' : 'angielski: B to polskie H'}.`
      : 'Nie widzę tu akordów. Wpisz je nad tekstem, np. C G Am F.';
    show();
  }
  /** Pół taktu na trzy zaokrąglamy, żeby akord zaczynał się na uderzeniu. */
  const beatsPerChord = (): number => Math.max(1, Math.round(Number(value('chordLength')) * meter()));
  const unique = () => [...new Map(song.sequence.map(({ chord }) => [chordName({ ...chord, bass: undefined }, song.naming), { ...chord, bass: undefined }])).values()];

  /** Podgląd jest zarazem wydrukiem. Tekst użytkownika trafia do niego tylko przez textContent. */
  function show(): void {
    const sheet = $('sheet');
    const make = (tag: string, name = '', text = ''): HTMLElement => {
      const e = document.createElement(tag);
      e.className = name;
      e.textContent = text;
      return e;
    };
    sheet.replaceChildren(make('h2', '', value('chordTitle').trim()));
    const shapes = value('chordShapes'), chords = unique();
    const row = (draw: (c: (typeof chords)[number]) => string): void => {
      const box = make('div', 'shapes');
      box.innerHTML = chords.map(draw).join('');
      sheet.append(box);
    };
    if (chords.length && (shapes === 'both' || shapes === 'guitar')) {
      row((c) => guitarDiagram(c, chordName(c, song.naming)));
      if (chords.some((c) => guitarShape(c).simplified)) sheet.append(make('p', 'note', '* chwyt uproszczony'));
    }
    if (chords.length && (shapes === 'both' || shapes === 'piano')) row((c) => pianoDiagram(c, song.naming));
    for (const line of song.lines) {
      const text = line.parts.map((p) => p.text).join('');
      if (line.heading) { sheet.append(make('h3', '', text)); continue; }
      const p = make('p', line.trailing ? 'line trailing' : 'line');
      if (line.trailing) {
        p.append(make('span', '', text), make('b', '', line.parts.flatMap((x) => x.chord ? chordName(x.chord, song.naming) : []).join('  ')));
      } else if (line.parts.some((x) => x.chord)) {
        for (const { chord, text } of line.parts) {
          const part = make('span', text.trim() ? 'part' : 'part alone');
          part.append(make('b', '', chord ? chordName(chord, song.naming) : ''), make('span', '', text || ' '));
          p.append(part);
        }
      } else p.textContent = text || ' ';
      sheet.append(p);
    }
  }

  async function open(file: File): Promise<void> {
    if (busy) return;
    busy = true;
    halt();
    const progress = $<HTMLProgressElement>('chordProgress');
    progress.hidden = false;
    progress.value = 0;
    $('chordDrop').classList.add('busy');
    try {
      say('Otwieram nagranie…');
      const audio = await decode(file).catch(() => { throw new Error('Nie udało się otworzyć tego pliku. Wybierz nagranie MP3, WAV, M4A, OGG, FLAC albo film MP4.'); });
      const activity = await listen(audio.getChannelData(0), (part) => { progress.value = part; say(`Słucham akordów… ${Math.round(part * 100)}%`); });
      const heard = toNotes(activity, 0.5);
      if (heard.length < 4) throw new Error('Nie słyszę w tym nagraniu akordów. Spróbuj głośniejszego nagrania.');
      analysis = { activity, heard, duration: audio.duration };
      barShift = 0;
      $<HTMLSelectElement>('chordSpeed').value = '1';
      $<HTMLInputElement>('chordTitle').value = file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ');
      $('chordAudio').hidden = false;
      recognise();
      say('Gotowe. Porównaj akordy ze słuchem i popraw tekst, jeśli coś się nie zgadza. Słowa możesz dopisać pod akordami.');
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), true);
    } finally {
      busy = false;
      progress.hidden = true;
      $('chordDrop').classList.remove('busy');
      $<HTMLInputElement>('chordFile').value = '';
    }
  }

  function recognise(): void {
    if (!analysis) return;
    beats = findBeats(analysis.heard, Number(value('chordSpeed')));
    const naming = (value('chordNaming') || 'en') as Naming;
    // Sam zapis „B” byłby dwuznaczny, więc po rozpoznaniu ustawiamy nazwy na stałe.
    $<HTMLSelectElement>('chordNaming').value = naming;
    area.value = hearChords(analysis.activity, analysis.heard, beats, {
      meter: meter(), from: analysis.heard[0].time, to: analysis.duration, naming, barShift,
    });
    $<HTMLInputElement>('chordBpm').value = String(beats.bpm);
    update();
  }

  const arrangement = () => accompany(song.sequence, song.naming, meter(), value('chordStyle') as Style);

  $('chordPlay').addEventListener('click', () => {
    if (playing) { stop(); return; }
    const { notes } = arrangement(), slot = 15 / bpm();
    const end = Math.max(...notes.map((n) => n.slot + n.length)) * slot;
    playTones(notes.map((n) => ({ midi: n.midi, time: n.slot * slot, duration: n.length * slot * 0.95 })), 0, end + 0.4, (t) => {
      playing = t !== undefined;
      $('chordPlay').textContent = playing ? '■ Zatrzymaj' : '▶ Posłuchaj akordów';
    });
    playing = true;
  });
  $('chordPrint').addEventListener('click', () => {
    const before = document.title;
    // Tytuł strony staje się nazwą pliku PDF.
    document.title = value('chordTitle').trim() || 'Piosenka';
    window.print();
    document.title = before;
  });
  $('chordSave').addEventListener('click', () => {
    const title = value('chordTitle').trim() || 'Piosenka';
    $('chordSaved').textContent = `Zapisano „${saveFile(title, toMusicXml(arrangement(), title, bpm()))}” w folderze Pobrane.`;
  });
  area.addEventListener('input', update);
  $('chordTitle').addEventListener('input', show);
  for (const id of ['chordNaming', 'chordLength', 'chordBpm', 'chordStyle']) $(id).addEventListener('change', update);
  $('chordShapes').addEventListener('change', show);
  $('chordMeter').addEventListener('change', () => { if (analysis && /^\s*\|/.test(area.value)) { barShift = 0; recognise(); } else update(); });
  $('chordSpeed').addEventListener('change', () => { barShift = 0; recognise(); });
  $('chordBack').addEventListener('click', () => { barShift--; recognise(); });
  $('chordForward').addEventListener('click', () => { barShift++; recognise(); });
  $('chordFile').addEventListener('change', () => { const f = $<HTMLInputElement>('chordFile').files?.[0]; if (f) void open(f); });
  dropFiles(root, $('chordDrop'), (f) => void open(f));
  captureButton($<HTMLButtonElement>('chordCapture'), say, (f) => void open(f));
  update();
  return { stop: halt };
}
