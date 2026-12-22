import { midiName } from '../mic/pitch';

/** Szkolny flet sopranowy brzmi od C5. W nutach zapisuje się go oktawę niżej. */
export type FluteSystem = 'german' | 'baroque';
export const SYSTEM_NAMES: [FluteSystem, string][] = [['german', 'Niemiecki'], ['baroque', 'Barokowy']];

/** Chwyt: palce 1–7 na zakrytych otworach i kciuk z tyłu (uchylony odsłania wąską szparę). */
export interface Fingering { thumb: 'closed' | 'half' | 'open'; holes: string }
type Row = [thumb: Fingering['thumb'], german: string, baroque?: string];

const CHART: Record<number, Row> = {
  72: ['closed', '1234567'], 74: ['closed', '123456'], 76: ['closed', '12345'],
  77: ['closed', '1234', '123467'], 78: ['closed', '123567', '12356'],
  79: ['closed', '123'], 80: ['closed', '1245'], 81: ['closed', '12'], 82: ['closed', '134'], 83: ['closed', '1'],
  84: ['closed', '2'], 85: ['open', '12'], 86: ['open', '2'],
  88: ['half', '12345'], 89: ['half', '1234', '12346'],
};
/** Dźwięki, które zna aplikacja, od najniższego. */
export const FLUTE_NOTES = Object.keys(CHART).map(Number);

/** System fletu wybranej osoby. Ustawia go `main.ts`, bo potrzebują go też rysunki. */
export const flute = {
  system: 'german' as FluteSystem,
  onChange: (_: FluteSystem): void => {},
  set(system: FluteSystem): void { this.system = system; this.onChange(system); },
};

export function fingering(midi: number): Fingering {
  const [thumb, german, baroque = german] = CHART[midi];
  return { thumb, holes: flute.system === 'german' ? german : baroque };
}
/** Nazwa z opisem oktawy, np. „C wysokie”. */
export const fluteName = (midi: number): string => midiName(midi) + (midi >= 84 ? ' wysokie' : '');
/** Chwyt słowami, np. „kciuk, palce 1 2 3”. */
export function fingerText(midi: number): string {
  const { thumb, holes } = fingering(midi);
  const fingers = `${holes.length > 1 ? 'palce' : 'palec'} ${[...holes].join(' ')}`;
  return thumb === 'closed' ? `kciuk i ${fingers}` : `${thumb === 'half' ? 'kciuk uchylony' : 'bez kciuka'}, ${fingers}`;
}
