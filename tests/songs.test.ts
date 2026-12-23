import { expect, test } from 'vitest';
import { tabXml } from '../src/guitar/tab';
import { barLength, filled } from '../src/notation/sheet';
import { fitTo } from '../src/practice/fit';
import { loadScore } from '../src/score/loadScore';
import { songLines } from '../src/score/text';
import { BUILT_IN, builtInSong, catalog } from '../src/songs';
import { unpack } from '../src/songs/codec';
import { pieceXml } from '../src/songs/piece';
import { PIECES, THEMES } from '../src/songs/classics';
import { SONGS } from '../src/songs/data';

const xml = (notes: string, more = ''): string => `<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>Próba</work-title></work>${more}
<part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">${notes}</part></score-partwise>`;
const note = (step: string, beats: number, lyric = ''): string => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${beats}</duration><type>${beats === 2 ? 'half' : 'quarter'}</type>${lyric}</note>`;
const lyric = (text: string, syllabic: string, number = 1): string => `<lyric number="${number}"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric>`;
const harmony = (step: string, kind: string, alter = 0): string => `<harmony><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind>${kind}</kind></harmony>`;
const start = '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';

const ALL = [...SONGS, ...THEMES];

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
  expect(new Set([...ALL, ...PIECES].map((s) => s.id)).size).toBe(ALL.length + PIECES.length);
  for (const song of ALL) {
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
  expect((await catalog()).map((s) => s.id).sort()).toEqual([...ALL, ...PIECES].map((s) => BUILT_IN + s.id).sort());
});

test.each(ALL.map((s) => [s.id, s.words.length > 0] as const))('pieśń %s da się wczytać i zagrać na pianinie, gitarze i flecie', async (id, sung) => {
  const score = await builtInSong(BUILT_IN + id);
  if (sung) expect(score.words?.length).toBeGreaterThan(10);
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

test.each(PIECES.map((p) => [p.id, p] as const))('klasyka: %s ma pełne takty i obie ręce na klawiaturze', async (id, piece) => {
  const score = await builtInSong(BUILT_IN + id), lines = piece.bars.split('\n');
  expect(piece.origin).not.toBe('');
  expect(new Set(score.notes.map((n) => n.hand)).size).toBe(2);
  for (const n of score.notes) expect(n.midi >= 21 && n.midi <= 108 && n.durationBeats > 0, `${n.name} ${n.startBeat}`).toBe(true);
  // Powtórki się rozwijają, więc taktów nie może być mniej niż w zapisie.
  expect(score.measureBeats.length).toBeGreaterThanOrEqual(lines.length);
  let full = 4;
  const long = lines.filter((line, i) => {
    const meter = /(?:^| )m(\d+)\/(\d+)/.exec(line);
    if (meter) full = (4 * Number(meter[1])) / Number(meter[2]);
    // Bez powtórek czas taktu w zapisie to różnica początków.
    return !/[[\]]|v\d/.test(piece.bars) && i + 1 < lines.length && score.measureBeats[i + 1] - score.measureBeats[i] > full + 0.01;
  });
  // Kadencja nokturnu jest dłuższa niż takt, tak jak u Chopina.
  expect(long).toHaveLength(id === 'nokturn-es' ? 1 : 0);
}, 30000);

test('zapis na dwie ręce: łuki, triole, przednutki, powtórka z dwoma zakończeniami', () => {
  const score = loadScore(pieceXml({ id: 'x', title: 'Próba', category: 'klasyka', origin: 'x', bpm: 60, bars: [
    'k-1 m2/4 [ ; 1 =G gC5/8 Bb4+D5/4 F#4/8t3:2 G4/8t3:2 A4~/8t3:2 ; 2 =F Bb2/2',
    'v1( ] v1) ; 1 A4/4 r/4 ; 2 _1/4 =G C4/4',
    'v2( v2) ; 1 A4/2',
  ].join('\n') }), 'x');
  const third = 1 / 3, once = [['B', 0, 1], ['D', 0, 1], ['Fis', 1, third], ['G', 1 + third, third], ['A', 1 + 2 * third, null]] as const;
  const right = score.notes.filter((n) => n.hand === 'R');
  expect(right.map((n) => n.name)).toEqual([...once, ...once].map(([name]) => name).concat('A'));
  once.forEach(([, at, length], i) => {
    expect(right[i].startBeat).toBeCloseTo(at, 3);
    expect(right[i + 5].startBeat).toBeCloseTo(at + 4, 3);
    if (length) expect(right[i].durationBeats).toBeCloseTo(length, 3);
  });
  expect(right[4].durationBeats).toBeCloseTo(1 + third, 3);
  expect(score.notes.filter((n) => n.hand === 'L').map((n) => [n.name, n.startBeat])).toEqual([['B', 0], ['C', 3], ['B', 4]]);
});
