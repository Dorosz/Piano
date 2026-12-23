import { unzipSync } from 'fflate';
import { readXml } from '../score/loadScore';

export interface PackSong { title: string; xml: string; /** Folder w paczce; na liście jest działem. */ group?: string }

/**
 * Paczka .zip z wieloma utworami. Sprawdza tylko, czy to MusicXML: pełny odczyt setek nut trwałby na telefonie za długo.
 * @returns undefined, gdy to nie paczka, tylko zwykły plik albo pojedynczy .mxl
 */
export function readPack(data: Uint8Array): { songs: PackSong[]; failed: number } | undefined {
  if (data[0] !== 0x50 || data[1] !== 0x4b) return undefined;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => f.name === 'META-INF/container.xml' || /\.(musicxml|xml|mxl)$/i.test(f.name) });
  } catch {
    throw new Error('Paczka jest uszkodzona. Pobierz ją jeszcze raz.');
  }
  if (files['META-INF/container.xml']) return undefined;
  const songs: PackSong[] = [];
  let failed = 0;
  for (const [path, file] of Object.entries(files)) {
    const folders = path.split('/'), name = folders.pop()!;
    // Ukryte pliki dokłada macOS.
    if (name.startsWith('.') || folders[0] === '__MACOSX') continue;
    try {
      const { title, xml } = readXml(file, name);
      const group = folders.pop()?.trim().slice(0, 40);
      songs.push({ title, xml, ...(group ? { group } : {}) });
    } catch (e) {
      console.error(path, e);
      failed++;
    }
  }
  if (!songs.length) throw new Error('W tej paczce nie ma nut MusicXML.');
  return { songs, failed };
}
