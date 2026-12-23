import './style.css';
import { arrange, type Arrangement, type Level } from '../../src/notation/arrange';
import { toMusicXml } from '../../src/notation/musicxml';
import { findBeats, position, timeAt, type Beats } from '../../src/notation/rhythm';
import { Roll } from './roll';
import { chordsView } from './chordsView';
import { pdfView } from './pdfView';
import { captureButton } from './capture';
import { dropFiles, saveFile } from './file';
import { decode, playRecording, playTones, stop } from './sound';
import { listen, toNotes, type Activity } from './transcribe';
import type { Heard } from '../../src/notation/types';

document.querySelector('#app')!.innerHTML = `
  <header>
    <h1>Nuty z nagrania</h1>
    <p>Przygotowuje pliki do ćwiczeń w aplikacji Doroszowe Melodie. Wszystko dzieje się na tym komputerze: nagrania i teksty nigdzie nie są wysyłane.</p>
  </header>
  <div class="tabs" role="tablist">
    <button id="tabNotes" type="button" role="tab" aria-selected="true">Nuty z nagrania pianina</button>
    <button id="tabChords" type="button" role="tab" aria-selected="false">Akordy i śpiewnik</button>
    <button id="tabPdf" type="button" role="tab" aria-selected="false">Nuty z PDF</button>
  </div>
  <section id="notesTab" role="tabpanel">
  <label id="drop" class="drop">
    <input id="file" type="file" accept="audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm" />
    <strong>Wybierz nagranie albo upuść je tutaj</strong>
    <span>MP3, WAV, M4A, OGG, FLAC albo film MP4. Najlepiej samo pianino, bez śpiewu i innych instrumentów.</span>
  </label>
  <div class="row"><button id="capture" type="button">● Nagraj dźwięk z karty przeglądarki</button>
    <span class="hint">Gdy nagranie da się tylko odtworzyć na stronie. Nagrywaj tylko to, do czego masz prawo, i na własny użytek.</span></div>
  <p id="status" role="status"></p>
  <progress id="progress" max="1" value="0" hidden></progress>
  <section id="editor" hidden>
    <div class="fields">
      <label class="wide">Tytuł <input id="title" maxlength="80" /></label>
      <label>Od (min:s) <input id="from" size="5" /></label>
      <label>Do (min:s) <input id="to" size="5" /></label>
      <label>Poziom
        <select id="level">
          <option value="easy">Łatwy – melodia i bas na białych klawiszach</option>
          <option value="medium" selected>Średni – melodia i prosty bas</option>
          <option value="full">Pełny – wszystkie usłyszane nuty</option>
        </select>
      </label>
      <label>Ile nut wykrywać
        <input id="sensitivity" type="range" min="0" max="1" step="0.1" value="0.5" />
        <span class="ends"><span>tylko pewne</span><span>także ciche</span></span>
      </label>
    </div>
    <details>
      <summary>Rytm się nie zgadza?</summary>
      <div class="fields">
        <label>Tempo
          <select id="speed">
            <option value="0.5">Dwa razy wolniejsze</option>
            <option value="1" selected>Wykryte</option>
            <option value="2">Dwa razy szybsze</option>
          </select>
        </label>
        <label>Metrum <select id="meter"><option value="4">4/4</option><option value="3">3/4 (walc)</option></select></label>
        <div class="field">Początek taktu
          <span class="row"><button id="barBack" type="button">← Wcześniej</button><button id="barForward" type="button">Później →</button></span>
        </div>
      </div>
    </details>
    <div class="row bar">
      <button id="playNotes" type="button">▶ Posłuchaj nut</button>
      <button id="playAudio" type="button">▶ Posłuchaj nagrania</button>
      <button id="undo" type="button" disabled>Cofnij usunięcie</button>
      <span id="summary"></span>
    </div>
    <p class="hint"><i class="dot right"></i> prawa ręka <i class="dot left"></i> lewa ręka. Kliknij nutę, aby ją usunąć. Odtwarzanie zaczyna się od widocznego miejsca.</p>
    <div id="roll" class="roll" tabindex="0" aria-label="Podgląd nut"></div>
    <div class="row bar"><button id="save" type="button" class="main">Zapisz plik do ćwiczeń</button><span id="saved" role="status"></span></div>
  </section>
  </section>
  <section id="chordsTab" role="tabpanel" hidden></section>
  <section id="pdfTab" role="tabpanel" hidden></section>`;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const input = (id: string): HTMLInputElement => $<HTMLInputElement>(id);
const roll = new Roll($('roll'), remove);

let audio: AudioBuffer | undefined;
let activity: Activity | undefined;
let heard: Heard[] = [];
let beats: Beats | undefined;
let result: Arrangement | undefined;
let removed: string[][] = [];
let barShift = 0;
let playing: 'playNotes' | 'playAudio' | undefined;
let busy = false;

async function open(file: File): Promise<void> {
  if (busy) return;
  busy = true;
  stop();
  $('editor').hidden = true;
  $('progress').hidden = false;
  input('progress').value = '0';
  $('drop').classList.add('busy');
  try {
    say('Otwieram nagranie…');
    try {
      audio = await decode(file);
    } catch {
      throw new Error('Nie udało się otworzyć tego pliku. Wybierz nagranie MP3, WAV, M4A, OGG, FLAC albo film MP4.');
    }
    const began = performance.now();
    activity = await listen(audio.getChannelData(0), (part) => {
      ($('progress') as HTMLProgressElement).value = part;
      const left = part > 0.05 ? Math.ceil(((performance.now() - began) / 1000 / part) * (1 - part)) : 0;
      say(`Szukam nut… ${Math.round(part * 100)}%${left > 3 ? `, zostało ok. ${left} s` : ''}`);
    });
    input('title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
    input('from').value = '0:00';
    input('to').value = clock(Math.ceil(audio.duration));
    input('sensitivity').value = '0.5';
    $<HTMLSelectElement>('speed').value = '1';
    removed = [];
    barShift = 0;
    hear();
    if (!heard.length) throw new Error('Nie słyszę w tym nagraniu żadnych nut. Spróbuj głośniejszego nagrania samego pianina.');
    $('editor').hidden = false;
    $('roll').scrollLeft = 0;
    say('Gotowe. Posłuchaj nut, porównaj z nagraniem i zapisz plik.');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), true);
  } finally {
    busy = false;
    $('progress').hidden = true;
    $('drop').classList.remove('busy');
    input('file').value = '';
  }
}

function hear(): void {
  if (!activity) return;
  heard = toNotes(activity, Number(input('sensitivity').value));
  update();
}

/** Zakres w sekundach albo undefined, gdy pola są wypełnione źle. */
function range(): [number, number] | undefined {
  const from = seconds(input('from').value), to = seconds(input('to').value);
  if (from === undefined || to === undefined || !audio || to - from < 1 || from >= audio.duration) return undefined;
  return [from, Math.min(to, audio.duration)];
}

function update(): void {
  stop();
  $('saved').textContent = '';
  result = beats = undefined;
  const span = range();
  const chosen = span ? heard.filter((n) => n.time >= span[0] - 0.05 && n.time < span[1]) : [];
  if (chosen.length) {
    beats = findBeats(chosen, Number($<HTMLSelectElement>('speed').value));
    result = arrange(chosen, beats, {
      level: $<HTMLSelectElement>('level').value as Level,
      meter: $<HTMLSelectElement>('meter').value === '3' ? 3 : 4,
      barShift,
      removed: new Set(removed.flat()),
    });
  }
  const ok = !!result?.notes.length;
  for (const id of ['playNotes', 'playAudio', 'save']) $<HTMLButtonElement>(id).disabled = !ok;
  $<HTMLButtonElement>('undo').disabled = !removed.length;
  $('summary').textContent = ok
    ? `${result!.notes.length} nut, tempo ${beats!.bpm}${result!.transposed ? `, przesunięte o ${Math.abs(result!.transposed)} półt. ${result!.transposed > 0 ? 'w górę' : 'w dół'}` : ''}`
    : span ? 'W tym fragmencie nie ma nut.' : 'Popraw czas „Od” i „Do”, np. 0:45 i 1:15.';
  roll.show(result ?? { notes: [], fifths: 0, meter: 4, firstBeat: 0, transposed: 0 });
  roll.moveCursor();
}

function remove(n: { ids: string[] }): void {
  removed.push(n.ids);
  update();
}

function play(which: 'playNotes' | 'playAudio'): void {
  const again = playing === which;
  stop();
  const span = range();
  if (again || !audio || !beats || !result || !span) return;
  const { times } = beats, { firstBeat, notes, transposed } = result;
  const time = (slot: number): number => timeAt(times, firstBeat + slot / 4);
  const from = Math.min(span[1] - 0.5, Math.max(span[0], time(roll.visibleSlot)));
  const onTime = (t?: number): void => {
    roll.moveCursor(t === undefined ? undefined : (position(times, t) - firstBeat) * 4);
    if (t === undefined) { playing = undefined; labels(); }
  };
  if (which === 'playAudio') playRecording(audio, from, span[1], onTime);
  else {
    playTones(notes.map((n) => ({
      // Gramy w tonacji nagrania, żeby dało się je porównać.
      midi: n.midi - transposed, time: time(n.slot), duration: time(n.slot + n.length) - time(n.slot),
    })), from, span[1], onTime);
  }
  playing = which;
  labels();
}

function labels(): void {
  $('playNotes').textContent = playing === 'playNotes' ? '■ Zatrzymaj' : '▶ Posłuchaj nut';
  $('playAudio').textContent = playing === 'playAudio' ? '■ Zatrzymaj' : '▶ Posłuchaj nagrania';
}

function save(): void {
  if (!result || !beats) return;
  const title = input('title').value.trim() || 'Utwór';
  const name = saveFile(title, toMusicXml(result, title, beats.bpm));
  $('saved').textContent = `Zapisano „${name}” w folderze Pobrane.`;
}

function say(text: string, error = false): void {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function seconds(text: string): number | undefined {
  const m = /^\s*(?:(\d+):)?(\d+(?:[.,]\d+)?)\s*$/.exec(text);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2].replace(',', '.')) : undefined;
}

input('file').addEventListener('change', () => { const f = input('file').files?.[0]; if (f) void open(f); });
for (const id of ['from', 'to', 'level', 'meter', 'speed']) $(id).addEventListener('change', () => { if (id !== 'level') barShift = 0; update(); });
input('sensitivity').addEventListener('change', hear);
$('barBack').addEventListener('click', () => { barShift--; update(); });
$('barForward').addEventListener('click', () => { barShift++; update(); });
$('undo').addEventListener('click', () => { removed.pop(); update(); });
$('playNotes').addEventListener('click', () => play('playNotes'));
$('playAudio').addEventListener('click', () => play('playAudio'));
$('save').addEventListener('click', save);
dropFiles($('notesTab'), $('drop'), (f) => void open(f));
captureButton($<HTMLButtonElement>('capture'), say, (f) => void open(f));

const chords = chordsView($('chordsTab'));
pdfView($('pdfTab'));
const tabs = [['tabNotes', 'notesTab'], ['tabChords', 'chordsTab'], ['tabPdf', 'pdfTab']] as const;
for (const [tab] of tabs) {
  $(tab).addEventListener('click', () => {
    stop();
    chords.stop();
    for (const [id, panel] of tabs) {
      $(id).setAttribute('aria-selected', String(id === tab));
      $(panel).hidden = id !== tab;
    }
  });
}
