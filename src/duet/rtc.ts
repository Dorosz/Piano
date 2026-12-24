import { type Link, type LinkEvents } from './link';

/**
 * Darmowy, publiczny serwer PeerJS. Strona w przeglądarce nie widzi innych urządzeń w Wi‑Fi, więc ktoś musi je
 * sobie przedstawić. Przez serwer idą tylko dane potrzebne do połączenia; utwory i granie idą już bezpośrednio.
 */
const SERVER = 'wss://0.peerjs.com/peerjs';
/** Pomagają urządzeniom poznać własny adres. Darmowego serwera, który przekazywałby dane, gdy sieć nie wpuszcza połączeń bezpośrednich, nie ma. */
const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const PREFIX = 'doroszowe-melodie-';
const BEAT_MS = 5000, AGAIN_MS = 3000, PATIENCE_MS = 20_000;
/** Darmowy serwer albo słaby internet czasem nie odpowie za pierwszym razem. */
const TRIES = 3, RETRY_MS = 1000;
/** Przeglądarki przyjmują krótkie wiadomości, a utwór bywa długi. */
const PIECE = 16_000;

const NO_SERVER = 'Nie udało się połączyć z serwerem kodów. Sprawdź internet i spróbuj ponownie.';
const NO_CODE = 'Nikt nie zaprasza pod tym kodem. Sprawdź cyfry i czy na drugim urządzeniu nadal widać kod.';

/** Dzieli tekst na kawałki: „+” zapowiada dalszy ciąg, „.” kończy. Nie rozcina par, z których składają się np. emoji. */
export function pieces(text: string, size = PIECE): string[] {
  const out: string[] = [];
  for (let at = 0; ;) {
    let end = Math.min(text.length, at + size);
    if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
    out.push((end < text.length ? '+' : '.') + text.slice(at, end));
    if (end >= text.length) return out;
    at = end;
  }
}

interface Payload { connectionId: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
interface Signal { type: string; src?: string; dst?: string; payload?: Payload }

/** Serwer rozłącza każdego, kto pominie choć jedno z pól wysyłanych przez bibliotekę PeerJS, także tych, których nie używamy. */
export const signalPayload = (type: 'OFFER' | 'ANSWER' | 'CANDIDATE', id: string, data: Omit<Payload, 'connectionId'>): Payload => ({
  ...data, type: 'data', connectionId: id,
  ...(type === 'OFFER' ? { label: id, reliable: true, serialization: 'raw', browser: 'chrome' } : {}),
}) as Payload;

interface Peer { key: string; remote: string; id: string; pc: RTCPeerConnection; channel?: RTCDataChannel; number: number; waiting: RTCIceCandidateInit[]; ready: boolean; text: string; timer: ReturnType<typeof setTimeout> }

/** Połączenie po wpisaniu sześciu cyfr. Działa w każdej przeglądarce, także między przeglądarką a zainstalowaną aplikacją. */
export class RtcLink implements Link {
  readonly offline = false;
  private readonly token = Math.random().toString(36).slice(2);
  private socket?: WebSocket;
  private me = '';
  private opening?: Promise<void>;
  private readonly peers = new Map<string, Peer>();
  private count = 0;
  private hosting = false;
  private closed = false;
  private readonly beat = setInterval(() => this.signal({ type: 'HEARTBEAT' }), BEAT_MS);

  constructor(private readonly events: Omit<LinkEvents, 'onFound'>) {}

  /** @returns kod dla pozostałych */
  async host(): Promise<string> {
    this.hosting = true;
    for (let i = 0; i < 5; i++) {
      const code = String(100_000 + Math.floor(Math.random() * 900_000));
      this.me = PREFIX + code;
      try { await this.open(); return code; } catch (e) {
        // Ten kod ma już ktoś inny.
        if (!(e instanceof Error) || e.message !== 'ID-TAKEN') throw e;
      }
    }
    throw new Error(NO_SERVER);
  }
  async browse(): Promise<void> { /* bez kodu nikogo nie widać */ }

  async connect(code: string): Promise<void> {
    this.me ||= PREFIX + this.token;
    await this.open();
    const peer = this.create(PREFIX + code, `dc_${Math.random().toString(36).slice(2)}`);
    this.attach(peer, peer.pc.createDataChannel('melodie'));
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    this.tell(peer, 'OFFER', { sdp: peer.pc.localDescription!.toJSON() as RTCSessionDescriptionInit });
  }

  send(text: string, peer?: number): void {
    for (const p of [...this.peers.values()]) {
      if (p.channel?.readyState !== 'open' || (peer !== undefined && peer !== p.number)) continue;
      try { for (const piece of pieces(text)) p.channel.send(piece); } catch (e) { console.error(e); this.drop(p); }
    }
  }

  close(): void {
    this.closed = true;
    clearInterval(this.beat);
    this.socket?.close();
    for (const p of this.peers.values()) this.end(p);
    this.peers.clear();
  }

  // --- Serwer kodów ---

  private open(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    return this.opening ??= this.reach().finally(() => { this.opening = undefined; });
  }
  private async reach(): Promise<void> {
    for (let i = 1; ; i++) {
      try { await this.dial(); return; } catch (e) {
        if (i === TRIES || this.closed || !(e instanceof Error) || e.message !== NO_SERVER) throw e;
        await new Promise((done) => { setTimeout(done, RETRY_MS); });
        if (this.closed) throw e;
      }
    }
  }
  private dial(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      // Test podstawia własny serwer.
      const server = (window as { signalServer?: string }).signalServer ?? SERVER;
      const socket = this.socket = new WebSocket(`${server}?key=peerjs&id=${this.me}&token=${this.token}&version=1.5.5`);
      let ready = false;
      const timer = setTimeout(() => socket.close(), 10_000);
      socket.onmessage = ({ data }) => {
        let m: Signal;
        try { m = JSON.parse(String(data)) as Signal; } catch { return; }
        if (m.type === 'OPEN') { ready = true; clearTimeout(timer); resolve(); }
        else if (m.type === 'ID-TAKEN') { reject(new Error('ID-TAKEN')); socket.close(); }
        else this.receive(m).catch((e: unknown) => console.error('PianoTrainer: WebRTC', e));
      };
      socket.onclose = () => {
        clearTimeout(timer);
        if (!ready) { reject(new Error(NO_SERVER)); return; }
        // Odpowiedź już nie przyjdzie, więc nie ma na co czekać.
        for (const p of [...this.peers.values()]) if (!p.ready) this.drop(p, NO_SERVER);
        // Połączeni grają dalej bez serwera, ale kolejna osoba potrzebuje działającego kodu.
        if (this.hosting && !this.closed && this.socket === socket) this.again();
      };
    });
  }
  private again(): void {
    setTimeout(() => { if (!this.closed) this.open().catch(() => this.again()); }, AGAIN_MS);
  }
  private signal(m: Signal): void { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  private tell(p: Peer, type: 'OFFER' | 'ANSWER' | 'CANDIDATE', data: Omit<Payload, 'connectionId'>): void {
    this.signal({ type, dst: p.remote, payload: signalPayload(type, p.id, data) });
  }

  private async receive({ type, src = '', payload }: Signal): Promise<void> {
    if (type === 'EXPIRE') {
      for (const p of [...this.peers.values()]) if (p.remote === src && !p.number) this.drop(p, NO_CODE);
      return;
    }
    if (!payload || this.closed) return;
    let peer = this.peers.get(src + payload.connectionId);
    if (type === 'OFFER' && payload.sdp && !peer && this.hosting) {
      peer = this.create(src, payload.connectionId);
      const { pc } = peer, p = peer;
      pc.ondatachannel = ({ channel }) => this.attach(p, channel);
      await this.remote(p, payload.sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      this.tell(p, 'ANSWER', { sdp: pc.localDescription!.toJSON() as RTCSessionDescriptionInit });
    } else if (type === 'ANSWER' && payload.sdp && peer) await this.remote(peer, payload.sdp);
    else if (type === 'CANDIDATE' && payload.candidate && peer) {
      if (peer.ready) await peer.pc.addIceCandidate(payload.candidate);
      else peer.waiting.push(payload.candidate);
    }
  }
  private async remote(p: Peer, sdp: RTCSessionDescriptionInit): Promise<void> {
    await p.pc.setRemoteDescription(sdp);
    p.ready = true;
    for (const c of p.waiting.splice(0)) await p.pc.addIceCandidate(c);
  }

  // --- Połączenie z jedną osobą ---

  private create(remote: string, id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p: Peer = { key: remote + id, remote, id, pc, number: 0, waiting: [], ready: false, text: '', timer: setTimeout(() => this.drop(p), PATIENCE_MS) };
    this.peers.set(p.key, p);
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.tell(p, 'CANDIDATE', { candidate: candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.drop(p); };
    return p;
  }
  private attach(p: Peer, channel: RTCDataChannel): void {
    p.channel = channel;
    channel.onopen = () => {
      if (p.number) return;
      clearTimeout(p.timer);
      p.number = ++this.count;
      this.events.onOpen(p.number);
    };
    channel.onmessage = ({ data }: MessageEvent<string>) => {
      p.text += data.slice(1);
      if (data[0] !== '.') return;
      const { text } = p;
      p.text = '';
      this.events.onText(text, p.number);
    };
    channel.onclose = () => this.drop(p);
  }
  private drop(p: Peer, reason?: string): void {
    if (this.closed || !this.peers.delete(p.key)) return;
    this.end(p);
    // Gość, któremu się nie udało, nie obchodzi zapraszającego.
    if (p.number) this.events.onClose(undefined, p.number);
    else if (!p.pc.ondatachannel) this.events.onClose(reason);
  }
  private end(p: Peer): void {
    clearTimeout(p.timer);
    // Najpierw kanał: zdąży wysłać ostatnie słowa, np. „kończy granie”.
    p.channel?.close();
    setTimeout(() => p.pc.close(), 500);
  }
}
