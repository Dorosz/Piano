import { addressInput, networkHint, showCode } from '../duet/finder';
import { createLink, SHARE_MARK, type Link } from '../duet/link';
import { button, el, errorText } from '../ui/dom';
import { icon } from '../ui/icons';
import { CATEGORIES, catalog, type CatalogEntry } from '../songs';
import { plain, searchField } from '../songs/picker';
import type { Screen } from '../ui/screen';
import type { Library, SongInfo } from './library';
import { Sync } from './share';
import { DEVICE } from '../desktop';
import { web } from '../web';

export interface LibraryOptions {
  library: Library;
  /** Imię osoby: pod nim inni widzą ten telefon. */
  name: string;
  /** Utwór wybrany do grania; brak oznacza przykładowy. */
  current(): string | undefined;
  /** Ulubione utwory tej osoby. */
  favorites(): string[];
  favorite(id: string, on: boolean): void;
  /** Wybiera utwór i wraca na start. Bez `id` wybiera przykładowy. */
  choose(id?: string): Promise<void>;
  /** @returns co dodano i dział z paczki; undefined, gdy nic nie wybrano */
  addFile(): Promise<{ text: string; group?: string } | undefined>;
  /** Sprawdza i zapisuje utwór z innego telefonu. */
  save(title: string, xml: string, from: string, group?: string): Promise<unknown>;
  exit(): void;
}

interface Row { id?: string; title: string; about: string; group: string; song?: SongInfo; words?: boolean; chords?: boolean }
/** Przykładowy utwór też może być ulubiony, choć nie ma numeru. */
const SAMPLE = 'sample';
const PACK = 'pack:';
// Lista wraca tam, gdzie ktoś ją zostawił.
/** 'all', 'favorites', 'mine', dział wbudowanych pieśni albo `PACK` z nazwą działu z paczki. */
let filter = 'all', search = '';

const SEARCHING = web ? 'Połącz dwa urządzenia' : 'Szukam drugiego telefonu…';

/** Lista utworów na telefonie oraz przekazywanie ich między telefonami. */
export function openLibrary(o: LibraryOptions): Screen {
  const { library } = o;
  const body = el('div', 'screen-body');
  const root = el('div', 'screen page', el('header', '', el('h1', '', 'Utwory'), button('Menu', o.exit)), body);
  let link: Link | undefined;
  let sync: Sync | undefined;
  let timer = 0;
  let ready: CatalogEntry[] | undefined;

  const disconnect = (): void => {
    clearTimeout(timer);
    sync?.close();
    sync = undefined;
    const old = link;
    link = undefined;
    old?.close();
  };

  function list(text = '', good = false): void {
    disconnect();
    const message = el('p', good ? 'muted good' : 'hint', text);
    const run = (action: () => Promise<void>): void => {
      message.className = 'hint';
      message.textContent = '';
      action().catch((e: unknown) => { message.textContent = errorText(e); });
    };
    const badge = (name: 'words' | 'chords', label: string): HTMLElement => {
      const b = el('i', 'badge', icon(name));
      b.setAttribute('role', 'img');
      b.setAttribute('aria-label', label);
      return b;
    };
    const row = (r: Row): HTMLElement => {
      const { title, song } = r, key = r.id ?? SAMPLE;
      const pick = button('', () => run(() => o.choose(r.id)), 'song');
      pick.append(icon('songs'), el('strong', '', title), el('span', '', r.about),
        el('span', 'badges', ...(r.words ? [badge('words', 'ma słowa')] : []), ...(r.chords ? [badge('chords', 'ma akordy')] : [])));
      pick.setAttribute('aria-pressed', String(o.current() === r.id));
      const star = button('', () => {
        const on = !o.favorites().includes(key);
        o.favorite(key, on);
        star.setAttribute('aria-pressed', String(on));
      }, 'star');
      star.append(icon('star'));
      star.setAttribute('aria-pressed', String(o.favorites().includes(key)));
      star.setAttribute('aria-label', `Ulubiony: ${title}`);
      const line = el('div', 'song-row', star, pick);
      if (song) {
        const shared = button('Wspólny', () => run(async () => {
          await library.setShared(song, !song.shared);
          shared.setAttribute('aria-pressed', String(!!song.shared));
        })), remove = button('Usuń', () => run(async () => {
          if (!confirm(`Usunąć utwór „${title}” z tego ${DEVICE}?`)) return;
          await library.remove(song.id);
          o.favorite(song.id, false);
          list();
        }), 'quiet');
        shared.setAttribute('aria-pressed', String(!!song.shared));
        shared.setAttribute('aria-label', `Wspólny: ${title}`);
        remove.setAttribute('aria-label', `Usuń: ${title}`);
        line.append(shared, remove);
      }
      return line;
    };
    const date = (s: SongInfo): string => new Date(s.added).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
    const rows = (): Row[] => [
      { title: 'Oda do radości', about: 'Przykładowy utwór', group: 'all' },
      ...library.list.map((s): Row => ({ id: s.id, title: s.title, song: s, group: s.group ? PACK + s.group : 'mine', words: s.words, chords: s.chords, about: s.from ? `Od: ${s.from}, ${date(s)}` : `${s.recorded ? 'Z nagrania' : 'Dodano'}, ${date(s)}` })),
      ...(ready ?? []).map((s): Row => ({ id: s.id, title: s.title, group: s.category, words: s.words, chords: s.chords, about: [CATEGORIES[s.category], s.origin].filter(Boolean).join(' · ') })),
    ];
    const songs = el('div', 'songs'), chips = el('div', 'picks-row');
    const show = (): void => {
      const wanted = plain(search.trim()), stars = o.favorites();
      const found = rows().filter((r) => plain(r.title).includes(wanted)
        && (filter === 'all' || (filter === 'favorites' ? stars.includes(r.id ?? SAMPLE) : filter === 'mine' ? !!r.song : r.group === filter)));
      songs.replaceChildren(...found.map(row));
      if (!ready) songs.append(el('p', 'muted', 'Wczytuję pieśni…'));
      else if (!found.length) {
        songs.append(el('p', 'muted', wanted ? 'Nie ma takiego tytułu.' : filter === 'favorites' ? 'Dotknij gwiazdki przy utworze, a znajdziesz go tutaj.'
          : 'Dodaj plik z nutami albo dotknij „Synchronizuj” na tym telefonie i na tym, który ma już utwory. Zostaną tu na stałe, dla wszystkich osób na tym telefonie.'));
      }
      if (filter.startsWith(PACK) && !wanted) songs.append(el('div', 'row', button('Usuń cały dział', () => run(async () => {
        const group = filter.slice(PACK.length), ids = library.list.filter((s) => s.group === group).map((s) => s.id);
        if (!confirm(`Usunąć dział „${group}” z tego ${DEVICE}? Utworów: ${ids.length}.`)) return;
        await library.remove(...ids);
        ids.forEach((id) => o.favorite(id, false));
        list();
      }), 'quiet')));
      chips.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(filters[i][0] === filter)));
    };
    const groups = [...new Set(library.list.flatMap((s) => s.group ?? []))].sort((a, b) => a.localeCompare(b, 'pl'));
    if (filter.startsWith(PACK) && !groups.includes(filter.slice(PACK.length))) filter = 'mine';
    const filters: [string, string][] = [['all', 'Wszystkie'], ['favorites', 'Ulubione'], ['mine', 'Moje'],
      ...groups.map((g): [string, string] => [PACK + g, g]), ...Object.entries(CATEGORIES)];
    chips.append(...filters.map(([key, label]) => button(label, () => { filter = key; show(); songs.scrollTop = 0; })));
    const add = button('Dodaj plik', () => run(async () => {
      const added = await o.addFile();
      if (added) { filter = added.group ? PACK + added.group : 'mine'; search = ''; list(added.text, true); }
    }), 'primary');
    body.replaceChildren(el('div', 'row library-bar', searchField((text) => { search = text; show(); }, search), add, button('Synchronizuj', synchronize),
      el('p', 'muted legend', badge('words', ''), 'słowa ', badge('chords', ''), 'akordy')), chips, message, songs);
    show();
    if (filter === 'mine' && library.list.length) songs.append(el('p', 'muted', 'Utwory „Wspólne” trafią na drugi telefon, gdy na obu dotkniecie „Synchronizuj”.'));
    if (!ready) catalog().then((c) => { ready = c; show(); }, (e: unknown) => { ready = []; show(); message.textContent = errorText(e); });
    library.describeOld().then((changed) => { if (changed) show(); }, (e: unknown) => console.error(e));
  }

  const fail = (e: unknown): void => { if (link) list(errorText(e)); };

  /** Oba telefony robią to samo: są widoczne i szukają. Łączy się ten z niższym adresem. */
  function synchronize(): void {
    const hint = networkHint();
    const text = el('p', 'command', SEARCHING), people = el('div', 'column center'), address = el('p', 'muted'), code = el('p', 'muted');
    const help = el('div', 'column center', el('p', '', web ? 'Na drugim urządzeniu też wybierz: Utwory, Synchronizuj. Na jednym z nich wpisz kod z drugiego.' : 'Na drugim telefonie też wybierz: Utwory, Synchronizuj. Telefony muszą być w tej samej sieci Wi‑Fi.'),
      address, code, hint.root, addressInput((a) => connect(a), (t) => { text.textContent = t; }));
    const end = button('Zakończ', () => list());
    body.replaceChildren(el('div', 'column center waiting', text, people, help, end));

    let others: string[] = [];
    let connecting = false;
    const connect = (to: string): void => {
      connecting = true;
      text.textContent = 'Łączę…';
      connection.connect(to).catch(fail);
    };
    const together = (): boolean => [...current.partners.values()].some((p) => p.state !== 'lost');
    const look = (wait: number): void => {
      clearTimeout(timer);
      const best = [...others].sort().pop();
      if (!best || connecting || together()) return;
      if (!connection.address || connection.address < best) connect(best);
      // Drugi telefon powinien połączyć się sam. Gdy jest zajęty kimś innym, dołączamy do niego.
      else timer = window.setTimeout(() => { if (!connecting && !together()) connect(best); }, wait);
    };

    const current = new Sync({
      name: o.name,
      offers: () => library.list.filter((s) => s.shared),
      known: () => library.known,
      load: (id) => library.xml(id),
      save: o.save,
      send: (t, peer) => connection.send(t, peer),
      onProblem: (t) => list(t),
      onChange() {
        const all = [...current.partners.values()];
        const busy = all.some((p) => p.state === 'busy');
        help.hidden = all.some((p) => p.state !== 'lost');
        text.textContent = busy ? 'Synchronizuję…' : all.some((p) => p.state === 'done') ? 'Gotowe!' : SEARCHING;
        text.className = `command${all.length && !busy && help.hidden ? ' good' : ''}`;
        end.className = help.hidden && !busy ? 'primary' : '';
        people.replaceChildren(...all.map((p) => el('p', '', p.state === 'busy' ? `${p.name}: ${p.progress || 'porównuję listy…'}`
          : p.state === 'lost' ? `${p.name}: połączenie zostało przerwane.`
            : `${p.name}. ${p.got.length ? `Nowe u Ciebie: ${p.got.join(', ')}. ` : ''}${p.sent ? `Wysłane: ${p.sent}. ` : ''}${p.got.length || p.sent ? '' : 'Macie te same wspólne utwory. '}${p.failed ? `Nie udało się zapisać: ${p.failed}.` : ''}`)));
      },
    });
    const connection = createLink({
      onFound: (found) => {
        others = found.filter((p) => p.name.startsWith(SHARE_MARK) && p.address !== connection.address).map((p) => p.address);
        look(4000);
      },
      onOpen: (peer) => { connecting = false; clearTimeout(timer); current.opened(peer); },
      onText: (t, peer) => current.receive(t, peer),
      onProblem: (t) => hint.problem(t),
      onCode: (c) => { if (!connection.offline) code.replaceChildren(web ? `Kod tego ${DEVICE}: ` : 'Dla przeglądarki kod: ', el('strong', 'code', showCode(c))); },
      onClose: (reason, peer) => {
        if (link !== connection) return;
        const failed = connecting;
        connecting = false;
        if (reason) { list(reason); return; }
        if (peer !== undefined) current.left(peer);
        if (together()) return;
        text.textContent = failed ? web ? 'Nie udało się połączyć. Spróbuj jeszcze raz.' : 'Nie udało się połączyć. Szukam dalej…' : SEARCHING;
        clearTimeout(timer);
        timer = window.setTimeout(() => look(2000), 2000);
      },
    });
    link = connection;
    sync = current;
    connection.host(SHARE_MARK + o.name).then((a) => {
      if (a) address.textContent = `Telefony się nie widzą? Wpisz na drugim adres tego ${DEVICE}: ${a}`;
      if (connection.offline) hint.noWifi();
      return link === connection ? connection.browse(true) : undefined;
    }).catch(fail);
  }

  list();
  return { root, stop: disconnect };
}
