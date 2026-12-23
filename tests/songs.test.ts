import { expect, test } from 'vitest';
import { tabXml } from '../src/guitar/tab';
import { barLength, filled } from '../src/notation/sheet';
import { fitTo } from '../src/practice/fit';
import { loadScore } from '../src/score/loadScore';
import { songLines } from '../src/score/text';
import { BUILT_IN, builtInSong, catalog } from '../src/songs';
import { unpack } from '../src/songs/codec';
import { SONGS } from '../src/songs/data';

const xml = (notes: string, more = ''): string => `<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>Próba</work-title></work>${more}
<part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">${notes}</part></score-partwise>`;
const note = (step: string, beats: number, lyric = ''): string => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${beats}</duration><type>${beats === 2 ? 'half' : 'quarter'}</type>${lyric}</note>`;
const lyric = (text: string, syllabic: string, number = 1): string => `<lyric number="${number}"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric>`;
const harmony = (step: string, kind: string, alter = 0): string => `<harmony><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind>${kind}</kind></harmony>`;
const start = '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';

test('z pliku czyta słowa, akordy i dalsze zwrotki, także przy powtórce', () => {
  const score = loadScore(xml(`<measure number="1">${start}${harmony('A', 'minor')}${note('C', 1, lyric('A', 'begin') + lyric('Nu', 'begin', 2))}${note('D', 1, lyric('la', 'end') + lyric('ta', 'end', 2))}${harmony('B', 'dominant', -1)}${note('E', 2, lyric('ma.', 'single'))}<barline location="right"><repeat direction="backward"/></barline></measure>`,
    '<identification><miscellaneous><miscellaneous-field name="zwrotki">2. Druga\nzwrotka</miscellaneous-field></miscellaneous></identification>'), 'x');
  expect(score.words).toEqual([0, 4].flatMap((b) => [{ beat: b, texts: ['A-', 'Nu-'] }, { beat: b + 1, texts: ['la', 'ta'] }, { beat: b + 2, texts: ['ma.'] }]));
  expect(score.chords).toEqual([0, 4].flatMap((b) => [{ beat: b, root: 9, minor: true }, { beat: b + 2, root: 10, minor: false, seven: true }]));
  expect(score.verses).toEqual(['2. Druga', 'zwrotka']);
  expect(songLines(score)[0].pieces.map((p) => [p.text, p.chord])[0]).toEqual(['A', 'Am']);
});

test('plik bez słów i akordów działa jak dotąd', () => {
  const score = loadScore(xml(`<measure number="1">${start}${note('C', 4)}</measure>`), 'x');
  expect([score.words, score.chords, score.verses]).toEqual([undefined, undefined, undefined]);
  expect(songLines(score)).toEqual([]);
});

test('partia transponująca brzmi tak, jak zapisuje ją MuseScore: gitara oktawę niżej', () => {
  const guitar = xml(`<measure number="1">${start.replace('</attributes>', '<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose></attributes>')}${note('E', 4)}</measure>`);
  expect(loadScore(guitar, 'x').notes.map((n) => n.midi)).toEqual([52]);
  // Sam klucz z ósemką niczego nie przesuwa: w MusicXML wysokość jest wtedy już właściwa.
  const clef = xml(`<measure number="1">${start.replace('</line>', '</line><clef-octave-change>-1</clef-octave-change>')}${note('E', 4)}</measure>`);
  expect(loadScore(clef, 'x').notes.map((n) => n.midi)).toEqual([64]);
});

test('wbudowane pieśni mają różne numery, pełne takty, autora lub pochodzenie i słowa pod nutami', () => {
  expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length);
  for (const song of SONGS) {
    const { bars } = unpack(song);
    expect(song.origin, song.id).not.toBe('');
    const sung = song.music.split(/[\s|]+/).filter((t) => /^\d+[whqes]/.test(t)).length;
    for (const w of song.words) expect(w.split(' ').length, song.id).toBeLessThanOrEqual(sung);
    // Pierwszy i ostatni takt mogą być niepełne. W środku fraza może dzielić takt na dwie części, np. 3 + 1.
    for (let i = 1; i < bars.length - 1; i++) {
      const full = barLength(bars[i].meter), part = filled(bars[i]);
      const whole = part < full - 0.01 && i + 2 < bars.length ? part + filled(bars[++i]) : part;
      expect(whole, `${song.id}, takt ${i}`).toBeCloseTo(full, 2);
    }
  }
});

test('lista ma wszystkie wbudowane pieśni', async () => {
  expect((await catalog()).map((s) => s.id).sort()).toEqual(SONGS.map((s) => BUILT_IN + s.id).sort());
});

test.each(SONGS.map((s) => [s.id]))('pieśń %s da się wczytać i zagrać na pianinie, gitarze i flecie', async (id) => {
  const score = await builtInSong(BUILT_IN + id);
  expect(score.words?.length).toBeGreaterThan(10);
  for (const instrument of ['guitar', 'flute'] as const) expect(fitTo(score, instrument), instrument).toBeDefined();
  const parts = score.chords ? ['melody', 'chords'] as const : ['melody'] as const;
  for (const part of parts) {
    const { score: fitted, notes, shift } = fitTo(score, 'guitar', part)!;
    const tab = loadScore(tabXml(fitted, notes, shift), 'x').notes.filter((n) => n.hand === 'R');
    // Zapis w pełnych nutach: te same dźwięki w tych samych miejscach, na których staje kursor.
    expect(tab.map((n) => [n.midi, Math.round(n.startBeat * 12)]), part).toEqual(notes.map((n) => [n.midi, Math.round(n.startBeat * 12)]));
  }
  if (score.chords) expect(fitTo(score, 'guitar', 'strum')!.notes.length).toBeGreaterThan(10);
}, 30000);
