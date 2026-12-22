import { NETWORK_HINT, addressInput } from '../duet/finder';
import { createLink, SHARE_MARK, type Link } from '../duet/link';
import { button, el, errorText } from '../ui/dom';
import { icon } from '../ui/icons';
import type { Screen } from '../ui/screen';
import type { Library, SongInfo } from './library';
import { Sync } from './share';

export interface LibraryOptions {
  library: Library;
  /** Imię osoby: pod nim inni widzą ten telefon. */
  name: string;
  /** Utwór wybrany do grania; brak oznacza przykładowy. */
  current(): string | undefined;
  /** Wybiera utwór i wraca na start. Bez `id` wybiera przykładowy. */
  choose(id?: string): Promise<void>;
  /** @returns tytuł dodanego utworu; undefined, gdy nic nie wybrano */
  addFile(): Promise<string | undefined>;
  /** Sprawdza i zapisuje utwór z innego telefonu. */
  save(title: string, xml: string, from: string): Promise<unknown>;
  exit(): void;
}

/** Lista utworów na telefonie oraz przekazywanie ich między telefonami. */
export function openLibrary(o: LibraryOptions): Screen {
  const { library } = o;
  const body = el('div', 'screen-body');
  const root = el('div', 'screen page', el('header', '', el('h1', '', 'Utwory'), button('Menu', o.exit)), body);
  let link: Link | undefined;
  let sync: Sync | undefined;
  let timer = 0;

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
    const row = (title: string, about: string, id?: string, song?: SongInfo): HTMLElement => {
      const pick = button('', () => run(() => o.choose(id)), 'song');
      pick.append(icon('songs'), el('strong', '', title), el('span', '', about));
      pick.setAttribute('aria-pressed', String(o.current() === id));
      const line = el('div', 'song-row', pick);
      if (song) {
        const shared = button('Wspólny', () => run(async () => {
          await library.setShared(song, !song.shared);
          shared.setAttribute('aria-pressed', String(!!song.shared));
        })), remove = button('Usuń', () => run(async () => {
          if (!confirm(`Usunąć utwór „${title}” z tego telefonu?`)) return;
          await library.remove(song.id);
          list();
        }), 'quiet');
        shared.setAttribute('aria-pressed', String(!!song.shared));
        shared.setAttribute('aria-label', `Wspólny: ${title}`);
        remove.setAttribute('aria-label', `Usuń: ${title}`);
        line.append(shared, remove);
      }
      return line;
    };
    const songs = library.list;
    const date = (s: SongInfo): string => new Date(s.added).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
    const add = button('Dodaj plik', () => run(async () => {
      const title = await o.addFile();
      if (title) list(`Dodano: ${title}.`, true);
    }), 'primary');
    body.replaceChildren(el('div', 'row library-bar', add, button('Synchronizuj', synchronize),
      el('p', 'muted', 'Utwory „Wspólne” trafią na drugi telefon, gdy na obu dotkniecie „Synchronizuj”.')), message,
      el('div', 'songs', row('Oda do radości', 'Przykładowy utwór'),
        ...songs.map((s) => row(s.title, s.from ? `Od: ${s.from}, ${date(s)}` : `${s.recorded ? 'Z nagrania' : 'Dodano'}, ${date(s)}`, s.id, s)),
        ...(songs.length ? [] : [el('p', 'muted', 'Dodaj plik z nutami albo dotknij „Synchronizuj” na tym telefonie i na tym, który ma już utwory. Zostaną tu na stałe, dla wszystkich osób na tym telefonie.')])));
  }

  const fail = (e: unknown): void => { if (link) list(errorText(e)); };

  /** Oba telefony robią to samo: są widoczne i szukają. Łączy się ten z niższym adresem. */
  function synchronize(): void {
    const text = el('p', 'command', 'Szukam drugiego telefonu…'), people = el('div', 'column center'), address = el('p', 'muted');
    const help = el('div', 'column center', el('p', '', 'Na drugim telefonie też wybierz: Pianino, Utwory, Synchronizuj. Telefony muszą być w tej samej sieci Wi‑Fi.'),
      address, el('p', 'muted', NETWORK_HINT), addressInput((a) => connect(a), (t) => { text.textContent = t; }));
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
        text.textContent = busy ? 'Synchronizuję…' : all.some((p) => p.state === 'done') ? 'Gotowe!' : 'Szukam drugiego telefonu…';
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
      onClose: (reason, peer) => {
        if (link !== connection) return;
        connecting = false;
        if (reason) { list(reason); return; }
        if (peer !== undefined) current.left(peer);
        if (together()) return;
        text.textContent = 'Szukam drugiego telefonu…';
        clearTimeout(timer);
        timer = window.setTimeout(() => look(2000), 2000);
      },
    });
    link = connection;
    sync = current;
    connection.host(SHARE_MARK + o.name).then((a) => {
      if (a) address.textContent = `Telefony się nie widzą? Wpisz na drugim adres tego telefonu: ${a}`;
      return link === connection ? connection.browse(true) : undefined;
    }).catch(fail);
  }

  list();
  return { root, stop: disconnect };
}
