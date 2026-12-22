/** Utwór na liście. Nuty są osobno, bo pliki bywają duże. */
export interface SongInfo {
  /** Skrót treści pliku: ten sam plik ma ten sam numer na każdym telefonie. */
  id: string;
  title: string;
  added: number;
  /** Od kogo przyszedł z innego telefonu. */
  from?: string;
  /** We wspólnej bibliotece: dostają go telefony, z którymi się synchronizujemy. */
  shared?: boolean;
  /** Usunięty z tego telefonu: zostaje sam numer, żeby synchronizacja go nie przywróciła. */
  removed?: boolean;
  /** Zrobiony z nagrania: nowsza wersja zastępuje starszą. */
  recorded?: boolean;
  /** Czy plik ma słowa i akordy; brak, gdy jeszcze nie sprawdzono. */
  words?: boolean;
  chords?: boolean;
}

const describe = (xml: string): Pick<SongInfo, 'words' | 'chords'> => ({ words: /<lyric[\s>]/.test(xml), chords: /<harmony[\s>]/.test(xml) });

export function songId(xml: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < xml.length; i++) {
    const c = xml.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${xml.length.toString(36)}`;
}

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = (t: IDBTransaction): Promise<void> => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });

/** Utwory dodane na tym telefonie, wspólne dla wszystkich osób. */
export class Library {
  private songs: SongInfo[] = [];
  private db?: IDBDatabase;

  async open(): Promise<void> {
    const request = indexedDB.open('doroszowe-melodie', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('songs', { keyPath: 'id' });
      request.result.createObjectStore('files');
    };
    this.db = await done(request);
    this.songs = await done(this.db.transaction('songs').objectStore('songs').getAll());
    // Prosi system, żeby nie usuwał utworów, gdy brakuje miejsca.
    void navigator.storage?.persist?.().catch(() => false);
  }

  get list(): SongInfo[] { return this.songs.filter((s) => !s.removed).sort((a, b) => a.title.localeCompare(b.title, 'pl')); }
  find(id: string | undefined): SongInfo | undefined { return this.songs.find((s) => s.id === id && !s.removed); }
  /** Numery, których nie trzeba przysyłać. */
  get known(): string[] { return this.songs.map((s) => s.id); }

  /** @returns wpis na liście; `isNew`, gdy tego pliku jeszcze nie było */
  async add(title: string, xml: string, more: Pick<SongInfo, 'from' | 'recorded' | 'shared'> = {}): Promise<{ song: SongInfo; isNew: boolean }> {
    const id = songId(xml), old = this.find(id);
    if (old) return { song: old, isNew: false };
    const song: SongInfo = { id, title: title.trim().slice(0, 120) || 'Utwór', added: Date.now(), ...describe(xml), ...more };
    const outdated = more.recorded ? this.songs.filter((s) => s.recorded && s.title === song.title) : [];
    if (outdated.some((s) => s.shared)) song.shared = true;
    await this.write((songs, files) => {
      songs.put(song);
      files.put(xml, id);
      for (const s of outdated) { songs.delete(s.id); files.delete(s.id); }
    });
    this.songs = [...this.songs.filter((s) => s.id !== id && !outdated.includes(s)), song];
    return { song, isNew: true };
  }

  async xml(id: string): Promise<string> {
    const xml: unknown = await done(this.ready().transaction('files').objectStore('files').get(id));
    if (typeof xml !== 'string') throw new Error('Nie ma już tego utworu na telefonie.');
    return xml;
  }

  async remove(id: string): Promise<void> {
    const gone: SongInfo = { id, title: '', added: 0, removed: true };
    await this.write((songs, files) => { songs.put(gone); files.delete(id); });
    this.songs = [...this.songs.filter((s) => s.id !== id), gone];
  }

  /** Utwory dodane przed tą funkcją nie mają zapisanego, co jest w środku. */
  async describeOld(): Promise<boolean> {
    const old = this.list.filter((s) => s.words === undefined);
    for (const song of old) {
      Object.assign(song, describe(await this.xml(song.id)));
      await this.write((songs) => { songs.put({ ...song }); });
    }
    return old.length > 0;
  }

  async setShared(song: SongInfo, shared: boolean): Promise<void> {
    await this.write((songs) => { songs.put({ ...song, shared }); });
    song.shared = shared;
  }

  private ready(): IDBDatabase {
    if (!this.db) throw new Error('Telefon nie pozwala zapisywać utworów.');
    return this.db;
  }
  private async write(work: (songs: IDBObjectStore, files: IDBObjectStore) => void): Promise<void> {
    const t = this.ready().transaction(['songs', 'files'], 'readwrite');
    const end = finished(t);
    work(t.objectStore('songs'), t.objectStore('files'));
    try { await end; } catch { throw new Error('Nie udało się zapisać utworu. Sprawdź, czy telefon ma wolne miejsce.'); }
  }
}
