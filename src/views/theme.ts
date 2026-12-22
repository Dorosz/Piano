import type { Hand } from '../score/types';

type Stops = [offset: number, color: string][];

const FALL: Stops = [[0, '#264F31'], [0.35, '#408060'], [0.55, '#529F89'], [0.8, '#68C9C2'], [1, '#BEE6E8']];

/** Wszystkie kolory i parametry efektów. Wygląd poprawiaj tylko tutaj. */
export const theme = {
  background: '#000000',
  octaveLine: '#141716',

  /** Gradient od góry ekranu (0) do linii uderzenia (1). Ręce mają na razie ten sam. */
  bar: { R: FALL, L: FALL } as Record<Hand, Stops>,
  barRadius: 5,
  barOtherHandAlpha: 0.25,
  beatsVisible: 4,

  noteName: { color: '#FFFFFF', outline: '#0B2A26' },

  hitLine: '#BEE6E8',
  hitLineAlpha: 0.7,

  glow: { sizePx: 9, alpha: 0.35, layers: 6 },
  flash: { color: '#EEF0F0', halo: '#8EFBF7', radiusKeys: 2, ms: 380, holdAlpha: 0.4 },

  sparks: {
    pool: 1200,
    color: '#BFF6EF',
    perHit: 40,
    perSecondHeld: 90,
    lifeMs: [1500, 2500] as [number, number],
    sizePx: [1, 2] as [number, number],
    /** Prędkość startowa w górę i na boki, px/s. */
    launchUp: [60, 230] as [number, number],
    launchSide: 38,
    /** Ułamek prędkości tracony na sekundę (hamowanie). */
    drag: 2.2,
    /** Siła i rozmiar wirów. Mniejszy rozmiar to ciaśniejsze skręty. */
    swirl: 150,
    swirlSizePx: 95,
    rise: 34,
  },

  /** Zabawa w punkty: kolor iskier i ich mnożnik na poziomach 1–4. */
  game: {
    sparkColors: ['#BFF6EF', '#8EFBF7', '#FFE08A', '#FF9FE5'],
    sparkBoost: [1, 1.5, 2, 2.6],
    waveMs: 650,
  },

  keyboard: {
    heightRatio: 0.26,
    whiteTop: '#434B49', whiteBottom: '#87918E', whiteGap: '#0B0D0C',
    blackTop: '#050606', blackBottom: '#1D2221',
    label: '#171B1A',
    lit: '#8EFBF7', litBottom: '#3E9C98',
    pressed: '#C3CCC9',
    expected: '#68C9C2', expectedAlpha: 0.4,
    wrong: '#EF4444', wrongMs: 250,
  },

  drawing: {
    wood: '#8A5A2B', woodEdge: '#4F3216', neck: '#2B1D14', hole: '#0B0D0C', nut: '#E9E2D0', fret: '#9AA3A0',
    string: '#C9CFCB', active: '#68C9C2', good: '#34D07F', warn: '#F2B84B', bad: '#EF4444',
    text: '#E6EFEC', muted: '#6F7F7A', skin: '#D9A77F', cloth: '#2F6F6A', trousers: '#33414F', whiteKey: '#E3E8E5', blackKey: '#14191A',
  },

  /** Tabulatura gitary i języczki kalimby we wspólnym graniu. */
  lanes: { guitarBeats: 6, line: '#4A5552', guide: '#141716', label: '#04211E' },

  /** Realistyczny wygląd: światło i cienie na obrazkach z `public/real/`. */
  real: {
    room: [[0, '#050607'], [0.75, '#0B1012'], [1, '#141B1E']] as Stops,
    lacquer: ['#2B3236', '#0A0C0D', '#050606'], felt: '#6E1420', fallboardPx: 9, bed: '#070808',
    keyShade: 'rgba(0, 0, 0, 0.55)', blackShadow: 'rgba(0, 0, 0, 0.38)', stringShadow: 'rgba(0, 0, 0, 0.45)',
    nylon: ['#8F8B80', '#FBF8EE'], wound: ['#6B5836', '#F3E1B4'],
    glassLight: 'rgba(255, 255, 255, 0.55)', glassDark: 'rgba(0, 20, 18, 0.45)', clear: 'rgba(0, 0, 0, 0)',
    pearl: ['#F4FFFD', '#68C9C2', '#1E6F69'], pearlDone: ['#F0FFF5', '#34D07F', '#14693C'],
  },

  sheet: { background: '#F7F6F2', done: '#16A34A', cursor: '#2BB5AD' },
};
