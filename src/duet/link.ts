import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { desktop } from '../desktop';

export interface LinkEvents {
  /** Telefony, które zapraszają. */
  onFound(list: { name: string; address: string }[]): void;
  /** `peer` to numer połączenia: zapraszający ma ich kilka, gość jedno. */
  onOpen(peer: number): void;
  onText(text: string, peer: number): void;
  /** System wstrzymuje sieć, np. czeka na zgodę; pusty tekst: już działa. Zgłasza to tylko iPhone. */
  onProblem(text: string): void;
  /** Bez `peer`: nie udało się połączyć albo szukać. */
  onClose(reason?: string, peer?: number): void;
}
/** Początek nazwy telefonu, który synchronizuje utwory, a nie zaprasza do grania. */
export const SHARE_MARK = '♪ ';

/** Połączenie telefonów: przesyła krótkie teksty między gośćmi a tym, kto zaprosił. */
export interface Link {
  /** @returns adres do wpisania na innych telefonach, gdyby sam się nie znalazł */
  host(name: string): Promise<string | undefined>;
  /** @param keep telefon dalej jest widoczny dla innych */
  browse(keep?: boolean): Promise<void>;
  connect(address: string): Promise<void>;
  /** Własny adres, znany po `host`. */
  readonly address?: string;
  /** Po `host` i `browse`: urządzenie nie jest w Wi‑Fi, więc nikt się z nim nie połączy. */
  readonly offline: boolean;
  /** Do jednego telefonu albo do wszystkich połączonych. */
  send(text: string, peer?: number): void;
  close(): void;
}

export interface PeerPlugin {
  host(o: { name: string }): Promise<{ address?: string }>;
  browse(o: { keep: boolean }): Promise<{ address?: string }>;
  connect(o: { address: string }): Promise<void>;
  send(o: { text: string; peer?: number }): Promise<void>;
  close(): Promise<void>;
  addListener(event: 'found', cb: (e: { names: string[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'open', cb: (e: { peer: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'text', cb: (e: { text: string; peer: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'problem', cb: (e: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'closed', cb: (e: { reason?: string; peer?: number }) => void): Promise<PluginListenerHandle>;
}

/** Nazwa w sieci to „Ania|192.168.1.23”. Starsze Androidy zapisują znaki spoza ASCII jako \ddd. */
export function parsePeer(raw: string): { name: string; address: string } | undefined {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const code = /^\\(\d{3})/.exec(raw.slice(i, i + 4));
    if (code) { bytes.push(Number(code[1])); i += 3; } else bytes.push(...new TextEncoder().encode(raw[i]));
  }
  const m = /^(.*)\|(\d{1,3}(?:\.\d{1,3}){3})/.exec(new TextDecoder().decode(new Uint8Array(bytes)));
  return m ? { name: m[1], address: m[2] } : undefined;
}

/** Nazwa usługi ma najwyżej 63 bajty, razem z adresem. */
export function shortName(name: string): string {
  let out = '';
  for (const c of name.replace(/[|\\\n]/g, ' ')) {
    if (new TextEncoder().encode(out + c).length > 40) break;
    out += c;
  }
  return out;
}

class NativeLink implements Link {
  private static readonly peer = desktop?.peer ?? registerPlugin<PeerPlugin>('Peer');
  private handles: Promise<PluginListenerHandle>[];

  constructor(events: LinkEvents) {
    const { peer } = NativeLink;
    this.handles = [
      peer.addListener('found', ({ names }) => {
        const list = names.flatMap((n) => parsePeer(n) ?? []);
        events.onFound(list.filter((p, i) => list.findIndex((q) => q.address === p.address) === i));
      }),
      peer.addListener('open', ({ peer: id }) => events.onOpen(id)),
      peer.addListener('text', ({ text, peer: id }) => events.onText(text, id)),
      peer.addListener('problem', ({ text }) => events.onProblem(text)),
      peer.addListener('closed', ({ reason, peer: id }) => events.onClose(reason, id)),
    ];
  }

  address?: string;
  offline = false;
  async host(name: string): Promise<string | undefined> {
    this.address = (await NativeLink.peer.host({ name: shortName(name) })).address;
    this.offline = !this.address;
    return this.address;
  }
  async browse(keep = false): Promise<void> { this.offline = !(await NativeLink.peer.browse({ keep })).address; }
  connect(address: string): Promise<void> { return NativeLink.peer.connect({ address }); }
  send(text: string, peer?: number): void { NativeLink.peer.send({ text, peer }).catch(() => { /* zerwanie zgłasza „closed” */ }); }
  close(): void {
    for (const h of this.handles) void h.then((x) => x.remove());
    void NativeLink.peer.close();
  }
}

/** W przeglądarce: karty tej samej strony zamiast telefonów. */
class TabLink implements Link {
  private readonly channel = new BroadcastChannel('doroszowe-melodie');
  readonly offline = false;
  readonly address = Math.random().toString(36).slice(2);
  /** Karta, z którą się łączymy. */
  private asked = '';
  /** Połączone karty; numer połączenia to miejsce na liście + 1. */
  private readonly others: (string | undefined)[] = [];
  private name?: string;
  private closed = false;

  constructor(events: LinkEvents) {
    const found = new Map<string, string>();
    this.channel.onmessage = ({ data }: MessageEvent<{ to?: string; from: string; kind: string; body?: string }>) => {
      if (data.to && data.to !== this.address) return;
      const peer = this.others.indexOf(data.from) + 1;
      if (data.kind === 'who' && this.name) this.post('here', this.name, data.from);
      else if (data.kind === 'here' && !this.others.length) {
        found.set(data.from, data.body!);
        events.onFound([...found].map(([address, name]) => ({ name, address })));
      } else if (data.kind === 'join' && this.name && !peer) { this.post('joined', undefined, data.from); events.onOpen(this.others.push(data.from)); }
      else if (data.kind === 'joined' && data.from === this.asked) events.onOpen(this.others.push(data.from));
      else if (data.kind === 'text' && peer) events.onText(data.body!, peer);
      else if (data.kind === 'bye' && peer) { this.others[peer - 1] = undefined; events.onClose(undefined, peer); }
    };
  }

  async host(name: string): Promise<undefined> { this.name = name; this.post('here', name); }
  async browse(): Promise<void> { this.post('who'); }
  async connect(address: string): Promise<void> { this.asked = address; this.post('join', undefined, address); }
  send(text: string, peer?: number): void {
    this.others.forEach((to, i) => { if (to && (peer === undefined || peer === i + 1)) this.post('text', text, to); });
  }
  close(): void { this.others.forEach((to) => { if (to) this.post('bye', undefined, to); }); this.closed = true; this.channel.close(); }
  private post(kind: string, body?: string, to?: string): void { if (!this.closed) this.channel.postMessage({ kind, body, to, from: this.address }); }
}

export const createLink = (events: LinkEvents): Link => desktop || Capacitor.isNativePlatform() ? new NativeLink(events) : new TabLink(events);
