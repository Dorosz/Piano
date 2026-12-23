import { songId } from './library';

const VERSION = 1;
/** Długie pliki idą w kawałkach, żeby odbiorca widział postęp. */
const CHUNK = 48_000;
const MAX_SIZE = 8_000_000;
/** Tyle ciszy oznacza, że drugi telefon nie synchronizuje utworów. */
const LOST_MS = 10_000;

export interface Offer { id: string; title: string; group?: string }
type Message =
  /** Odbiorca: kim jest i co już ma. */
  | { t: 'want'; v: number; name: string; have: string[] }
  /** Zapisano (albo pominięto) utwór: można wysłać następny. */
  | { t: 'got'; id: string }
  | { t: 'list'; total: number }
  | { t: 'song'; id: string; title: string; group?: string; part: number; parts: number; text: string }
  | { t: 'end' }
  /** Doszły nowe utwory od innego telefonu: warto zapytać jeszcze raz. */
  | { t: 'more' }
  | { t: 'no'; text: string };

const read = (text: string): Message | undefined => { try { return JSON.parse(text) as Message; } catch { return undefined; } };

/** Wysyłanie: każdy telefon dostaje tylko to, czego nie ma. */
export class Sender {
  /** `sent` liczy utwory wysłane w całym spotkaniu, `left` te, które czekają. */
  readonly people = new Map<number, { name: string; sent: number; left: number; done: boolean }>();
  private readonly queues = new Map<number, Offer[]>();

  constructor(private readonly songs: () => Offer[], private readonly load: (id: string) => Promise<string>,
    private readonly send: (text: string, peer: number) => void, private readonly onChange: () => void) {}

  receive(text: string, peer: number): void {
    const m = read(text);
    // „hello” wysyła telefon, który chciał dołączyć do wspólnego grania.
    if ((m as { t?: string } | undefined)?.t === 'hello') { this.post({ t: 'no', text: 'Ten telefon synchronizuje teraz utwory.' }, peer); return; }
    if (m?.t === 'want') {
      if (m.v !== VERSION) { this.post({ t: 'no', text: 'Na telefonach są różne wersje aplikacji. Zainstaluj na wszystkich najnowszą.' }, peer); return; }
      const missing = this.songs().filter((s) => !m.have.includes(s.id));
      this.people.set(peer, { name: String(m.name).slice(0, 40), sent: this.people.get(peer)?.sent ?? 0, left: missing.length, done: false });
      this.queues.set(peer, missing);
      this.post({ t: 'list', total: missing.length }, peer);
      void this.next(peer);
    }
    if (m?.t === 'got' && this.queues.get(peer)?.[0]?.id === m.id) {
      const person = this.people.get(peer)!;
      this.queues.get(peer)!.shift();
      person.sent++;
      person.left--;
      void this.next(peer);
    }
  }

  left(peer: number): void {
    this.queues.delete(peer);
  }

  private async next(peer: number): Promise<void> {
    this.onChange();
    const song = this.queues.get(peer)?.[0];
    if (!song) {
      if (!this.queues.has(peer)) return;
      this.people.get(peer)!.done = true;
      this.post({ t: 'end' }, peer);
      this.onChange();
      return;
    }
    let xml: string;
    try { xml = await this.load(song.id); } catch {
      this.queues.get(peer)?.shift();
      void this.next(peer);
      return;
    }
    const parts = Math.max(1, Math.ceil(xml.length / CHUNK));
    for (let part = 0; part < parts && this.queues.has(peer); part++) {
      this.post({ t: 'song', id: song.id, title: song.title, group: song.group, part, parts, text: xml.slice(part * CHUNK, (part + 1) * CHUNK) }, peer);
    }
  }
  private post(m: Message, peer: number): void { this.send(JSON.stringify(m), peer); }
}

/** Odbieranie: jedno pytanie o brakujące utwory. */
export class Receiver {
  readonly saved: string[] = [];
  private failed = 0;
  private seen = 0;
  private total = 0;
  private text = '';
  private over = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(name: string, have: string[], private readonly send: (text: string) => void,
    /** Zapisuje utwór. Rzuca błąd, gdy to nie są poprawne nuty. */
    private readonly save: (title: string, xml: string, group?: string) => Promise<unknown>,
    private readonly events: { onProgress(text: string): void; onDone(saved: string[], failed: number): void; onProblem(text: string): void }) {
    this.post({ t: 'want', v: VERSION, name, have });
    this.wait();
  }

  get finished(): boolean { return this.over; }
  close(): void { this.over = true; clearTimeout(this.timer); }

  async receive(raw: string): Promise<void> {
    const m = read(raw);
    if (!m || this.over) return;
    this.wait();
    if (m.t === 'no') { this.problem(m.text); return; }
    if (m.t === 'list') this.total = m.total;
    if (m.t === 'end') { this.close(); this.events.onDone(this.saved, this.failed); return; }
    if (m.t !== 'song') return;
    if (m.part === 0) { this.text = ''; this.seen++; }
    this.text += m.text;
    if (this.text.length > MAX_SIZE) { this.problem('Ten plik jest za duży.'); return; }
    const percent = m.parts > 1 ? ` (${Math.round(((m.part + 1) / m.parts) * 100)}%)` : '';
    this.events.onProgress(`Pobieram ${this.seen} z ${this.total}: ${m.title}${percent}`);
    if (m.part < m.parts - 1) return;
    const xml = this.text;
    this.text = '';
    // Odczyt dużych nut trwa, a cisza jest wtedy po naszej stronie.
    clearTimeout(this.timer);
    try {
      if (songId(xml) !== m.id) throw new Error('Plik dotarł uszkodzony.');
      await this.save(m.title, xml, typeof m.group === 'string' ? m.group.slice(0, 40) : undefined);
      this.saved.push(m.title);
    } catch (e) {
      console.error(e);
      this.failed++;
    }
    if (this.over) return;
    this.wait();
    this.post({ t: 'got', id: m.id });
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.problem('Drugi telefon nie odpowiada. Czy na pewno synchronizuje utwory?'), LOST_MS);
  }
  private problem(text: string): void { this.close(); this.events.onProblem(text); }
  private post(m: Message): void { this.send(JSON.stringify(m)); }
}

/** Telefon w spotkaniu. `state`: trwa, wszystko wymienione albo rozłączony przed końcem. */
export interface Partner { name: string; state: 'busy' | 'done' | 'lost'; sent: number; got: string[]; failed: number; progress: string }

/**
 * Synchronizacja w obie strony: każdy telefon wysyła swoje wspólne utwory i pyta o brakujące.
 * Nowe utwory od jednego telefonu trafiają też do pozostałych połączonych.
 */
export class Sync {
  readonly partners = new Map<number, Partner>();
  private readonly sender: Sender;
  private readonly receivers = new Map<number, Receiver>();
  private readonly again = new Set<number>();

  constructor(private readonly o: {
    name: string;
    offers(): Offer[];
    known(): string[];
    load(id: string): Promise<string>;
    save(title: string, xml: string, from: string, group?: string): Promise<unknown>;
    send(text: string, peer: number): void;
    onChange(): void;
    onProblem(text: string): void;
  }) {
    this.sender = new Sender(() => o.offers(), (id) => o.load(id), (text, peer) => o.send(text, peer), () => this.refresh());
  }

  /** Połączono z telefonem. */
  opened(peer: number): void {
    this.partners.set(peer, { name: 'Drugi telefon', state: 'busy', sent: 0, got: [], failed: 0, progress: '' });
    this.ask(peer);
    this.o.onChange();
  }

  receive(text: string, peer: number): void {
    if (!this.partners.has(peer)) return;
    this.sender.receive(text, peer);
    if (read(text)?.t === 'more') {
      // Trwające pobieranie najpierw się kończy.
      if (this.receivers.get(peer)?.finished) this.ask(peer);
      else this.again.add(peer);
    } else void this.receivers.get(peer)?.receive(text);
  }

  left(peer: number): void {
    const p = this.partners.get(peer);
    this.receivers.get(peer)?.close();
    this.receivers.delete(peer);
    this.sender.left(peer);
    if (p && p.state !== 'done') p.state = 'lost';
    this.o.onChange();
  }

  close(): void { this.receivers.forEach((r) => r.close()); }

  private ask(peer: number): void {
    const p = this.partners.get(peer)!, before = p.got;
    this.receivers.get(peer)?.close();
    const receiver = new Receiver(this.o.name, this.o.known(), (text) => this.o.send(text, peer), async (title, xml, group) => {
      await this.o.save(title, xml, p.name, group);
      p.got = [...before, ...receiver.saved, title];
    }, {
      onProgress: (text) => { p.progress = text; this.refresh(); },
      onDone: (saved, failed) => {
        p.failed += failed;
        p.progress = '';
        if (this.again.delete(peer)) this.ask(peer);
        this.refresh();
        if (saved.length) for (const other of this.receivers.keys()) if (other !== peer) this.o.send(JSON.stringify({ t: 'more' }), other);
      },
      onProblem: (text) => { this.partners.delete(peer); this.o.onProblem(text); },
    });
    this.receivers.set(peer, receiver);
  }

  private refresh(): void {
    for (const [peer, p] of this.partners) {
      const s = this.sender.people.get(peer);
      if (s) { p.name = s.name; p.sent = s.sent; }
      if (p.state !== 'lost') p.state = s?.done && this.receivers.get(peer)?.finished ? 'done' : 'busy';
    }
    this.o.onChange();
  }
}
