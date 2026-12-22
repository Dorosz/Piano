import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface LinkEvents {
  /** Telefony, które zapraszają. */
  onFound(list: { name: string; address: string }[]): void;
  onOpen(): void;
  onText(text: string): void;
  onClose(reason?: string): void;
}
/** Połączenie z drugim telefonem: przesyła krótkie teksty w obie strony. */
export interface Link {
  /** @returns adres do wpisania na drugim telefonie, gdyby sam się nie znalazł */
  host(name: string): Promise<string | undefined>;
  browse(): Promise<void>;
  connect(address: string): Promise<void>;
  send(text: string): void;
  close(): void;
}

interface PeerPlugin {
  host(o: { name: string }): Promise<{ address?: string }>;
  browse(): Promise<void>;
  connect(o: { address: string }): Promise<void>;
  send(o: { text: string }): Promise<void>;
  close(): Promise<void>;
  addListener(event: 'found', cb: (e: { names: string[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'open', cb: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'text', cb: (e: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'closed', cb: (e: { reason?: string }) => void): Promise<PluginListenerHandle>;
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
  private static readonly peer = registerPlugin<PeerPlugin>('Peer');
  private handles: Promise<PluginListenerHandle>[];

  constructor(events: LinkEvents) {
    const { peer } = NativeLink;
    this.handles = [
      peer.addListener('found', ({ names }) => {
        const list = names.flatMap((n) => parsePeer(n) ?? []);
        events.onFound(list.filter((p, i) => list.findIndex((q) => q.address === p.address) === i));
      }),
      peer.addListener('open', () => events.onOpen()),
      peer.addListener('text', ({ text }) => events.onText(text)),
      peer.addListener('closed', ({ reason }) => events.onClose(reason)),
    ];
  }

  async host(name: string): Promise<string | undefined> { return (await NativeLink.peer.host({ name: shortName(name) })).address; }
  browse(): Promise<void> { return NativeLink.peer.browse(); }
  connect(address: string): Promise<void> { return NativeLink.peer.connect({ address }); }
  send(text: string): void { NativeLink.peer.send({ text }).catch(() => { /* zerwanie zgłasza „closed” */ }); }
  close(): void {
    for (const h of this.handles) void h.then((x) => x.remove());
    void NativeLink.peer.close();
  }
}

/** W przeglądarce: dwie karty tej samej strony zamiast dwóch telefonów. */
class TabLink implements Link {
  private readonly channel = new BroadcastChannel('doroszowe-melodie');
  private readonly id = Math.random().toString(36).slice(2);
  private other?: string;
  private name?: string;

  constructor(events: LinkEvents) {
    this.channel.onmessage = ({ data }: MessageEvent<{ to?: string; from: string; kind: string; body?: string }>) => {
      if (data.to && data.to !== this.id) return;
      if (data.kind === 'who' && this.name && !this.other) this.post('here', this.name, data.from);
      else if (data.kind === 'here' && !this.other) events.onFound([{ name: data.body!, address: data.from }]);
      else if (data.kind === 'join' && this.name && !this.other) { this.other = data.from; this.post('joined'); events.onOpen(); }
      else if (data.kind === 'joined') { this.other = data.from; events.onOpen(); }
      else if (data.kind === 'text' && data.from === this.other) events.onText(data.body!);
      else if (data.kind === 'bye' && data.from === this.other) { this.other = undefined; events.onClose(); }
    };
  }

  async host(name: string): Promise<undefined> { this.name = name; this.post('here', name); }
  async browse(): Promise<void> { this.post('who'); }
  async connect(address: string): Promise<void> { this.post('join', undefined, address); }
  send(text: string): void { this.post('text', text); }
  close(): void { this.post('bye'); this.channel.close(); }
  private post(kind: string, body?: string, to = this.other): void { this.channel.postMessage({ kind, body, to, from: this.id }); }
}

export const createLink = (events: LinkEvents): Link => Capacitor.isNativePlatform() ? new NativeLink(events) : new TabLink(events);
