import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { lengthOf, sheetXml, toWhiteKeys, transpose, type Sheet } from '../../src/notation/sheet';
import { dropFiles, saveFile } from './file';
import { readPdf } from './pdf';
import { readSheet, type Reading } from './readSheet';
import { playTones, stop, type Tone } from './sound';

const HTML = `
  <label class="drop" id="pdfDrop">
    <input id="pdfFile" type="file" accept="application/pdf,.pdf" multiple />
    <strong>Wybierz PDF z nutami albo upuść go tutaj</strong>
    <span>Jedna linia melodii, może być z akordami i słowami, zapisana z programu do nut. Skanów i zdjęć program nie odczyta. Możesz wybrać kilka plików.</span>
  </label>
  <p id="pdfStatus" role="status"></p>
  <section id="pdfEditor" hidden>
    <div class="fields">
      <label id="pdfPick">Plik <select id="pdfList"></select></label>
      <label class="wide">Tytuł <input id="pdfTitle" maxlength="80" /></label>
      <label>Tempo <input id="pdfBpm" type="number" min="30" max="240" value="80" /></label>
      <label>Tonacja <select id="pdfKey"><option value="">Jak w pliku</option><option value="white">Białe klawisze (także kalimba)</option></select></label>
      <label>Lewa ręka <select id="pdfLeft"><option value="1">Bas z akordów</option><option value="">Sama melodia</option></select></label>
    </div>
    <p id="pdfDoubts" class="error"></p>
    <div class="row bar">
      <button id="pdfPlay" type="button">▶ Posłuchaj</button>
      <button id="pdfSave" type="button" class="main">Zapisz plik do ćwiczeń</button>
      <button id="pdfSaveAll" type="button">Zapisz wszystkie</button>
      <span id="pdfSaved" role="status"></span>
    </div>
    <p class="hint">Porównaj nuty z oryginałem, zanim zaczniesz ćwiczyć.</p>
    <div id="pdfPaper"></div>
    <p id="pdfWords"></p>
  </section>`;

interface Item extends Reading { bpm: number; white: boolean; left: boolean }

/** Zakładka „Nuty z PDF”: PDF zapisany z programu do nut → MusicXML dla aplikacji. */
export function pdfView(tab: HTMLElement): void {
  tab.innerHTML = HTML;
  const $ = <T extends HTMLElement>(id: string): T => tab.querySelector<T>(`#${id}`)!;
  const status = $('pdfStatus'), list = $<HTMLSelectElement>('pdfList'), title = $<HTMLInputElement>('pdfTitle');
  const bpm = $<HTMLInputElement>('pdfBpm'), key = $<HTMLSelectElement>('pdfKey'), left = $<HTMLSelectElement>('pdfLeft');
  const osmd = new OpenSheetMusicDisplay($('pdfPaper'), { backend: 'svg', autoResize: false, drawPartNames: false, drawPartAbbreviations: false, drawComposer: false });
  let items: Item[] = [], playing = false, busy = false;

  const current = (): Item => items[list.selectedIndex];
  const result = (i: Item): Sheet => i.white ? transpose(i.sheet, toWhiteKeys(i.sheet.fifths)) : i.sheet;
  const xml = (i: Item): string => sheetXml(result(i), i.bpm, '', i.left);
  const silence = (): void => { stop(); playing = false; $('pdfPlay').textContent = '▶ Posłuchaj'; };

  async function open(files: File[]): Promise<void> {
    if (busy || !files.length) return;
    busy = true;
    silence();
    $('pdfEditor').hidden = true;
    const failed: string[] = [];
    items = [];
    for (const [i, file] of files.entries()) {
      status.classList.remove('error');
      status.textContent = `Czytam ${files.length > 1 ? `${i + 1} z ${files.length}: ` : ''}${file.name}…`;
      try {
        const reading = readSheet(await readPdf(new Uint8Array(await file.arrayBuffer())));
        reading.sheet.title ||= file.name.replace(/\.pdf$/i, '').replace(/_/g, ' ');
        items.push({ ...reading, bpm: 80, white: false, left: reading.sheet.bars.some((b) => b.chords.length) });
      } catch (e) {
        console.error(e);
        failed.push(`${file.name}: ${e instanceof Error && e.message.startsWith('Nie widzę') ? e.message : 'Nie udało się otworzyć tego pliku PDF.'}`);
      }
    }
    busy = false;
    status.textContent = failed.length ? failed.join('\n') : 'Gotowe.';
    status.classList.toggle('error', failed.length > 0);
    if (!items.length) return;
    list.replaceChildren(...items.map((i) => new Option(`${i.sheet.title}${i.doubts.length ? ' (sprawdź)' : ''}`)));
    $('pdfPick').hidden = $('pdfSaveAll').hidden = items.length < 2;
    $('pdfEditor').hidden = false;
    await show();
  }

  async function show(): Promise<void> {
    silence();
    const i = current();
    title.value = i.sheet.title;
    bpm.value = String(i.bpm);
    key.value = i.white ? 'white' : '';
    left.value = i.left ? '1' : '';
    $('pdfSaved').textContent = '';
    $('pdfDoubts').textContent = i.doubts.length
      ? `Rytm nie zgadza się z metrum w ${i.doubts.length === 1 ? 'takcie' : 'taktach'}: ${i.doubts.join(', ')}. Sprawdź je i w razie potrzeby popraw plik w darmowym MuseScore.` : '';
    $('pdfWords').textContent = i.sheet.verses.join('\n');
    try {
      await osmd.load(xml(i));
      osmd.Zoom = 0.7;
      osmd.render();
    } catch (e) {
      console.error(e);
      status.textContent = 'Nie udało się narysować tych nut, ale możesz je zapisać.';
    }
  }

  function play(): void {
    if (playing) { silence(); return; }
    const i = current(), beat = 60 / i.bpm, tones: Tone[] = [];
    let at = 0, held: Tone | undefined;
    for (const n of result(i).bars.flatMap((b) => b.notes)) {
      const duration = lengthOf(n) * beat;
      if (held && n.midi === held.midi) held.duration += duration;
      else if (n.midi !== undefined) tones.push(held = { time: at, duration, midi: n.midi });
      if (!n.tie) held = undefined;
      at += duration;
    }
    playing = true;
    $('pdfPlay').textContent = '■ Zatrzymaj';
    playTones(tones, 0, at, (t) => { if (t === undefined) { playing = false; $('pdfPlay').textContent = '▶ Posłuchaj'; } });
  }

  const file = $<HTMLInputElement>('pdfFile');
  file.addEventListener('change', () => { const files = [...file.files ?? []]; file.value = ''; void open(files); });
  dropFiles(tab, $('pdfDrop'), (f) => void open([f]));
  list.addEventListener('change', () => void show());
  title.addEventListener('change', () => { current().sheet.title = title.value.trim() || 'Utwór'; void show(); });
  bpm.addEventListener('change', () => { current().bpm = Math.min(240, Math.max(30, Number(bpm.value) || 80)); void show(); });
  key.addEventListener('change', () => { current().white = !!key.value; void show(); });
  left.addEventListener('change', () => { current().left = !!left.value; void show(); });
  $('pdfPlay').addEventListener('click', play);
  $('pdfSave').addEventListener('click', () => { $('pdfSaved').textContent = `Zapisano „${saveFile(current().sheet.title, xml(current()))}” w folderze Pobrane.`; });
  $('pdfSaveAll').addEventListener('click', () => void (async () => {
    // Przeglądarka gubi pliki zapisywane w tej samej chwili.
    for (const i of items) { saveFile(i.sheet.title, xml(i)); await new Promise((r) => setTimeout(r, 300)); }
    $('pdfSaved').textContent = `Zapisano ${items.length} plików w folderze Pobrane.`;
  })());
}
