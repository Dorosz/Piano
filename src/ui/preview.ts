import { guitarDiagram } from '../guitar/shapes';
import { fitTo } from '../practice/fit';
import { chordLabel, songLines, type SongLine } from '../score/text';
import type { Score } from '../score/types';
import type { Settings } from '../settings';
import { shareFile } from '../files';
import { button, el, errorText } from './dom';
import { icon } from './icons';
import type { Screen } from './screen';

/** Wers z akordami nad sylabami. Słowo nie łamie się w środku. */
function verseLine(line: SongLine, withChords: boolean): HTMLElement {
  const root = el('p', withChords && line.pieces.some((p) => p.chord) ? 'verse chords' : 'verse');
  let word = el('span', 'word');
  for (const p of line.pieces) {
    const piece = el('span', '', p.text || '\u00a0');
    if (withChords && p.chord) piece.dataset.chord = p.chord;
    word.append(piece);
    if (p.joined) continue;
    root.append(word, ' ');
    word = el('span', 'word');
  }
  if (word.childNodes.length) root.append(word);
  return root;
}

/** Cały tekst: zwrotki spod nut, refren raz, a potem dalsze zwrotki. */
function songText(score: Score): HTMLElement[] {
  const count = Math.max(1, ...(score.words ?? []).map((w) => w.texts.length));
  const blocks: HTMLElement[] = [];
  for (let v = 0; v < count; v++) {
    let refrain: boolean | undefined;
    for (const line of songLines(score, v)) {
      if (line.refrain && v) continue;
      if (line.refrain !== refrain) {
        blocks.push(el('section', 'stanza', ...(line.refrain ? [el('h2', '', 'Refren')] : count > 1 || score.verses?.length ? [el('h2', '', String(v + 1))] : [])));
        refrain = line.refrain;
      }
      blocks[blocks.length - 1].append(verseLine(line, v === 0));
    }
  }
  let block: HTMLElement | undefined;
  for (const text of score.verses ?? []) {
    const numbered = /^(\d+)\.\s*(.*)$/.exec(text);
    if (numbered || !block) { block = el('section', 'stanza', ...(numbered ? [el('h2', '', numbered[1])] : [])); blocks.push(block); }
    block.append(el('p', 'verse', numbered ? numbered[2] : text));
  }
  return blocks;
}

/** Podgląd całego utworu: nuty albo tekst z akordami. Nie włącza mikrofonu. */
export function openPreview(source: Score, settings: Settings, actions: { start(): Promise<void>; exit(): void }): Screen {
  const { instrument } = settings;
  // Akordy i nuty w tonacji, w której gra ten instrument.
  const fitted = instrument === 'piano' ? undefined : fitTo(source, instrument, 'melody');
  const score = fitted?.score ?? source, shift = fitted?.shift ?? 0;
  const hasText = !!score.words?.length || !!score.verses?.length, hasChords = !!score.chords?.length;
  const body = el('div', 'preview');
  let osmd: import('opensheetmusicdisplay').OpenSheetMusicDisplay | undefined;
  let stopped = false, shown = '';

  const notes = async (): Promise<void> => {
    const paper = el('div', 'paper');
    body.replaceChildren(el('p', 'muted', 'Rysuję nuty…'), paper);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const [{ OpenSheetMusicDisplay, TransposeCalculator }, { polishChords }] = await Promise.all([import('opensheetmusicdisplay'), import('../views/chordNames')]);
    if (stopped || shown !== 'notes') return;
    polishChords();
    osmd = new OpenSheetMusicDisplay(paper, { backend: 'svg', autoResize: false, drawTitle: false, drawComposer: false, drawSubtitle: false, drawPartNames: false, drawPartAbbreviations: false });
    await osmd.load(source.xml);
    if (stopped || shown !== 'notes') return;
    if (shift) {
      osmd.TransposeCalculator = new TransposeCalculator();
      osmd.Sheet.Transpose = shift;
      osmd.updateGraphic();
    }
    osmd.Zoom = 0.8;
    osmd.render();
    body.firstElementChild?.remove();
  };
  const words = (): void => {
    const names = new Map((score.chords ?? []).map((c) => [chordLabel(c), c]));
    const shapes = instrument === 'guitar' && names.size ? [el('div', 'shapes', ...[...names].map(([label, c]) => {
      const box = el('span');
      box.innerHTML = guitarDiagram({ root: c.root, suffix: (c.minor ? 'm' : '') + (c.seven ? '7' : '') }, label);
      return box;
    }))] : [];
    const text = hasText ? songText(score) : [el('p', 'verse', [...(score.chords ?? [])].map(chordLabel).join('  '))];
    body.replaceChildren(...shapes, el('div', 'stanzas', ...text));
  };
  const tabs: [string, string, () => void | Promise<void>][] = [['notes', 'Nuty', notes]];
  if (hasText || hasChords) tabs.unshift(['words', hasText && hasChords ? 'Tekst i akordy' : hasText ? 'Tekst' : 'Akordy', words]);
  const buttons = tabs.map(([key, label]) => button(label, () => show(key)));
  const show = (key: string): void => {
    if (shown === key) return;
    shown = key;
    osmd?.clear();
    osmd = undefined;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(tabs[i][0] === key)));
    body.scrollTop = 0;
    void Promise.resolve(tabs.find((t) => t[0] === key)![2]()).catch((e: unknown) => {
      console.error(e);
      if (shown === key) body.replaceChildren(el('p', 'hint', 'Nie udało się narysować tych nut.'));
    });
  };
  const start = button('', () => {
    actions.start().catch((e: unknown) => { message.textContent = errorText(e); });
  }, 'primary with-icon');
  start.append(icon('play'), 'Graj');
  const message = el('p', 'hint');
  const makePdf = (letters: boolean): void => {
    print.disabled = true;
    message.textContent = 'Przygotowuję kartki…';
    void (async () => {
      const { NAMES, songPdf } = await import('../print/song');
      const name = `${source.title} – ${NAMES[instrument]}${letters ? ', z literami' : ''}`;
      await shareFile(name, 'pdf', 'application/pdf', await songPdf(source, instrument, letters));
      message.textContent = '';
    })().catch((e: unknown) => { console.error(e); message.textContent = errorText(e); }).finally(() => { print.disabled = false; });
  };
  const print = button('Drukuj', () => {
    message.replaceChildren(el('div', 'row', button('Zwykłe nuty', () => makePdf(false)), button('Z literami, dla dzieci', () => makePdf(true))));
  });
  show(tabs[0][0]);
  return {
    root: el('div', 'screen page', el('header', '', el('h1', 'cut', source.title), el('div', 'row', ...(tabs.length > 1 ? buttons : []), print), start, button('Menu', actions.exit)), message, body),
    stop: () => { stopped = true; osmd?.clear(); },
  };
}
