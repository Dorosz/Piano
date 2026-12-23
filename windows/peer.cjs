// Połączenie z telefonami w tej samej sieci. Te same metody i zdarzenia co PeerPlugin.java i PeerPlugin w AppDelegate.swift.
const net = require('node:net');
const { StringDecoder } = require('node:string_decoder');
const { Mdns, address } = require('./mdns.cjs');

const SERVICE = '_doroszmelodie._tcp', PORT = 47474;
/** Zapas ponad liczbę osób: nadmiarowym telefonom aplikacja odpowiada, że nie ma miejsca. */
const MAX_PEERS = 8;

class Peer {
  /** @param {(event: string, data: object) => void} emit */
  constructor(emit) {
    this.emit = emit;
    this.peers = new Map();
    this.nextId = 1;
  }

  async host({ name }) {
    this.close();
    const own = await address();
    this.close();
    const server = net.createServer((s) => { if (this.server !== server || this.peers.size >= MAX_PEERS) s.destroy(); else this.begin(s); });
    this.server = server;
    await new Promise((ok, no) => {
      server.once('error', () => { if (this.server === server) this.server = undefined; no(new Error('Nie udało się zaprosić. Zamknij aplikację i spróbuj ponownie.')); });
      server.listen(PORT, '0.0.0.0', ok);
    });
    if (this.server === server && own) this.network().announce(`${name}|${own}`, PORT, own);
    return own ? { address: own } : {};
  }

  /** `keep`: komputer dalej jest widoczny dla innych (synchronizacja utworów). */
  async browse({ keep }) {
    if (!keep) this.close();
    this.network().browse();
    const own = await address();
    return own ? { address: own } : {};
  }

  connect({ address: to }) {
    if (!net.isIPv4(to)) throw new Error('Nieprawidłowy adres.');
    this.dropConnections();
    const s = net.connect({ host: to, port: PORT });
    this.connecting = s;
    const failed = () => {
      if (this.connecting !== s) return;
      this.connecting = undefined;
      s.destroy();
      this.emit('closed', {});
    };
    s.setTimeout(6000, failed);
    s.on('error', failed);
    s.on('connect', () => {
      if (this.connecting !== s) return;
      this.connecting = undefined;
      s.setTimeout(0);
      this.begin(s);
    });
  }

  /** Do jednego telefonu (`peer`) albo do wszystkich. */
  send({ text, peer }) {
    for (const [id, s] of this.peers) if (peer === undefined || peer === id) s.write(`${text}\n`);
  }

  close() {
    this.dropConnections();
    this.server?.close();
    this.server = undefined;
    this.mdns?.close();
    this.mdns = undefined;
  }

  network() {
    if (!this.mdns) {
      const mdns = this.mdns = new Mdns(SERVICE, (names) => { if (this.mdns === mdns) this.emit('found', { names }); });
    }
    return this.mdns;
  }

  begin(s) {
    const id = this.nextId++, decoder = new StringDecoder('utf8');
    this.peers.set(id, s);
    // Bez łączenia małych paczek: liczy się czas, a nie ilość danych.
    s.setNoDelay(true);
    this.emit('open', { peer: id });
    let rest = '';
    s.on('data', (data) => {
      const lines = decoder.write(data).split('\n');
      lines[0] = rest + lines[0];
      rest = lines.pop();
      for (const text of lines) if (this.peers.get(id) === s) this.emit('text', { peer: id, text: text.replace(/\r$/, '') });
    });
    s.on('error', () => {});
    s.on('close', () => {
      if (this.peers.get(id) !== s) return;
      this.peers.delete(id);
      this.emit('closed', { peer: id });
    });
    s.on('end', () => s.destroy());
  }

  dropConnections() {
    const { connecting } = this, open = [...this.peers.values()];
    this.connecting = undefined;
    this.peers.clear();
    connecting?.destroy();
    // `end` dosyła to, co już zapisano.
    for (const s of open) { s.end(); setTimeout(() => s.destroy(), 1000).unref(); }
  }
}

module.exports = { Peer };
