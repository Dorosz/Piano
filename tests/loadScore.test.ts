import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { readPack } from '../src/library/pack';
import { buildSteps, loadScore } from '../src/score/loadScore';

const oda = readFileSync('public/songs/oda-do-radosci.musicxml', 'utf8');

/** divisions = 2, więc duration 2 to ćwierćnuta. */
const song = (measures: string, staves = 1): string => `<?xml version="1.0"?><score-partwise version="4.0">
<part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
<staves>${staves}</staves><clef number="1"><sign>G</sign><line>2</line></clef></attributes>${measures}</part></score-partwise>`;
const note = (step: string, octave: number, duration: number, extra = ''): string => {
  const type = { 2: 'quarter', 4: 'half', 8: 'whole' }[duration];
  return `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration>${extra}<voice>1</voice><type>${type}</type></note>`;
};
const rest = '<note><rest/><duration>4</duration><voice>1</voice><type>half</type></note>';

test('przykładowy utwór: ręce, tempo, takty i pozycje', () => {
  const score = loadScore(oda);
  expect(score.title).toBe('Oda do radości');
  expect(score.bpm).toBe(96);
  expect(score.measureBeats).toEqual([0, 4, 8, 12, 16, 20, 24, 28]);
  const right = buildSteps(score, 'R');
  expect(right).toHaveLength(30);
  expect(right.slice(0, 5).map((s) => [s.beat, s.notes[0].midi])).toEqual([[0, 64], [1, 64], [2, 65], [3, 67], [4, 67]]);
  expect(right[13]).toMatchObject({ beat: 13.5, notes: [{ midi: 62, durationBeats: 0.5 }] });
  expect(buildSteps(score, 'L')[0].notes.map((n) => n.midi)).toEqual([48, 52, 55]);
});

test('środkowe C to 60, a pauzy i przednutki są pomijane', () => {
  const grace = '<note><grace/><pitch><step>B</step><octave>3</octave></pitch><voice>1</voice><type>eighth</type></note>';
  const score = loadScore(song(`${rest}${grace}${note('C', 4, 4)}</measure>`));
  expect(score.notes).toMatchObject([{ midi: 60, startBeat: 2, durationBeats: 2, hand: 'R' }]);
  expect(score.bpm).toBe(80);
});

test('nuty związane łukiem to jedno naciśnięcie', () => {
  const score = loadScore(song(
    `${note('D', 4, 4)}${note('C', 4, 4, '<tie type="start"/>').replace('</note>', '<notations><tied type="start"/></notations></note>')}</measure>
     <measure number="2">${note('C', 4, 4, '<tie type="stop"/>').replace('</note>', '<notations><tied type="stop"/></notations></note>')}${note('E', 4, 4)}</measure>`));
  expect(score.notes.map((n) => [n.midi, n.startBeat, n.durationBeats])).toEqual([[62, 0, 2], [60, 2, 4], [64, 6, 2]]);
});

test('powtórka jest rozwinięta', () => {
  const score = loadScore(song(`${note('C', 4, 8)}</measure>
    <measure number="2">${note('D', 4, 8)}<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>`));
  expect(score.notes.map((n) => [n.midi, n.startBeat])).toEqual([[60, 0], [62, 4], [60, 8], [62, 12]]);
});

test('tempo podane tylko jako znak metronomu', () => {
  const half = oda.replace('<sound tempo="96"/>', '').replace('<beat-unit>quarter', '<beat-unit>half');
  expect(loadScore(half).bpm).toBe(192);
});

test('polskie nazwy nut', () => {
  const alter = (step: string, by: number): string => note(step, 4, 2).replace('</step>', `</step><alter>${by}</alter>`);
  const measure = [note('B', 4, 2), alter('B', -1), alter('E', -1), alter('A', -1)].join('');
  const second = [alter('F', 1), alter('G', -1), alter('B', 1), alter('B', -2)].join('');
  const score = loadScore(song(`${measure}</measure><measure number="2">${second}</measure>`));
  expect(score.notes.map((n) => n.name)).toEqual(['H', 'B', 'Es', 'As', 'Fis', 'Ges', 'His', 'Heses']);
});

test('.mxl i UTF-16', () => {
  const mxl = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="nuty.xml"/></rootfiles></container>'),
    'nuty.xml': strToU8(oda),
  });
  expect(loadScore(mxl).notes).toHaveLength(loadScore(oda).notes.length);
  const utf16 = new Uint8Array(Uint16Array.from(`\ufeff${oda}`, (c) => c.charCodeAt(0)).buffer);
  expect(loadScore(utf16).title).toBe('Oda do radości');
});

test('zły plik daje zrozumiały komunikat', () => {
  expect(() => loadScore('to nie jest xml')).toThrow('nie jest plikiem MusicXML');
  expect(() => loadScore('<html></html>')).toThrow('To nie jest plik MusicXML');
  expect(() => loadScore(strToU8('MThd....'))).toThrow('plik MIDI');
});

test('paczka .zip: utwory z folderów jako działy, bez śmieci i zepsutych plików', () => {
  const text = strToU8(oda), container = strToU8('<container><rootfiles><rootfile full-path="oda.xml"/></rootfiles></container>');
  const mxl = zipSync({ 'META-INF/container.xml': container, 'oda.xml': text });
  const pack = readPack(zipSync({
    'Kurs/Kolędy/oda.musicxml': text, 'solo.mxl': mxl, 'Kurs/zepsuty.xml': strToU8('to nie nuty'), 'czytaj.txt': strToU8('x'), '__MACOSX/Kurs/._oda.xml': text,
  }))!;
  expect(pack.failed).toBe(1);
  expect(pack.songs.map((s) => s.group)).toEqual(['Kolędy', undefined]);
  expect(pack.songs.every((s) => loadScore(s.xml).notes.length === loadScore(oda).notes.length)).toBe(true);
  expect([readPack(mxl), readPack(text)]).toEqual([undefined, undefined]);
  expect(() => readPack(zipSync({ 'a.txt': text }))).toThrow('nie ma nut');
});
