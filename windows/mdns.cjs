// Ogłaszanie i szukanie urządzeń w sieci lokalnej (mDNS, to samo co Bonjour i NSD w telefonach).
// Własny krótki kod, bo nazwa usługi zawiera kropki („Ania|192.168.1.23”), których gotowe biblioteki nie zapisują poprawnie.
const dgram = require('node:dgram');
const os = require('node:os');

const GROUP = '224.0.0.251', PORT = 5353;
const PTR = 12, TXT = 16, A = 1, SRV = 33, ANY = 255;

const encodeName = (labels) => Buffer.concat([...labels.map((l) => { const b = Buffer.from(l); return Buffer.concat([Buffer.from([b.length]), b]); }), Buffer.from([0])]);
const same = (a, b) => a.length === b.length && a.every((l, i) => l.toLowerCase() === b[i].toLowerCase());

/** @returns {[string[], number]} części nazwy i miejsce za nią */
function readName(data, at) {
  const labels = [];
  let end = -1;
  for (let jumps = 0; ;) {
    const n = data.readUInt8(at);
    if (n >= 0xc0) {
      if (++jumps > 20) throw new Error('pętla w nazwie');
      if (end < 0) end = at + 2;
      at = data.readUInt16BE(at) & 0x3fff;
    } else if (!n) return [labels, end < 0 ? at + 1 : end];
    else { labels.push(data.toString('utf8', at + 1, at + 1 + n)); at += n + 1; }
  }
}

function parse(data) {
  const questions = [], records = [];
  let at = 12;
  for (let i = data.readUInt16BE(4); i > 0; i--) {
    const [name, next] = readName(data, at);
    questions.push({ name, type: data.readUInt16BE(next) });
    at = next + 4;
  }
  for (let i = data.readUInt16BE(6) + data.readUInt16BE(8) + data.readUInt16BE(10); i > 0; i--) {
    const [name, next] = readName(data, at);
    const type = data.readUInt16BE(next), from = next + 10;
    records.push({ name, type, ttl: data.readUInt32BE(next + 4), target: type === PTR ? readName(data, from)[0] : undefined });
    at = from + data.readUInt16BE(next + 8);
  }
  return { answer: !!(data.readUInt8(2) & 0x80), questions, records };
}

function record(name, type, ttl, data, unique) {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(unique ? 0x8001 : 1, 2);
  head.writeUInt32BE(ttl, 4);
  head.writeUInt16BE(data.length, 8);
  return Buffer.concat([encodeName(name), head, data]);
}

function header(flags, questions, answers) {
  const b = Buffer.alloc(12);
  b.writeUInt16BE(flags, 2);
  b.writeUInt16BE(questions, 4);
  b.writeUInt16BE(answers, 6);
  return b;
}

const cards = () => Object.entries(os.networkInterfaces()).flatMap(([card, list]) => (list ?? [])
  .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => ({ card, address: a.address })));

/** Adres, pod którym komputer widać w domowej sieci, a nie w sieci maszyn wirtualnych. */
async function address() {
  const all = cards();
  // Samo ustalenie trasy: nic nie jest wysyłane.
  const routed = await new Promise((done) => {
    const s = dgram.createSocket('udp4');
    s.on('error', () => done(undefined));
    s.connect(53, '1.1.1.1', () => { const { address: a } = s.address(); s.close(); done(a); });
  });
  const real = all.filter((c) => !/virtual|vethernet|vmware|docker|wsl|vpn|tap|tun|wireguard|nordlynx|tailscale|zerotier|hamachi|radmin|proton/i.test(c.card));
  // Przy włączonym VPN trasa prowadzi przez jego kartę, a telefony jej nie widzą.
  if (real.some((c) => c.address === routed)) return routed;
  return (real.find((c) => /wi-?fi|wlan|bezprzew/i.test(c.card)) ?? real[0] ?? all[0])?.address;
}

/** Jedno gniazdo na każdą kartę sieciową. */
class Mdns {
  /** @param type np. „_usluga._tcp”  @param onNames lista nazw widocznych w sieci */
  constructor(type, onNames) {
    this.type = [...type.split('.'), 'local'];
    this.onNames = onNames;
    this.sockets = new Map();
    this.timers = new Set();
    this.seen = new Map();
  }

  open() {
    for (const { address: own } of cards()) {
      if (this.sockets.has(own)) continue;
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.sockets.set(own, s);
      s.ready = new Promise((done) => {
        s.on('error', (e) => { console.error('mDNS', own, e.message); if (this.sockets.get(own) === s) this.sockets.delete(own); try { s.close(); } catch { /* już zamknięte */ } done(false); });
        s.bind(PORT, () => {
          try { s.addMembership(GROUP, own); s.setMulticastInterface(own); s.setMulticastTTL(255); s.setMulticastLoopback(true); done(true); } catch (e) { s.emit('error', e); }
        });
      });
      s.on('message', (data, from) => { try { this.receive(parse(data), from, s); } catch { /* cudzy, uszkodzony pakiet */ } });
    }
  }

  send(data) {
    for (const s of this.sockets.values()) void s.ready.then((ok) => { if (ok && [...this.sockets.values()].includes(s)) s.send(data, PORT, GROUP, () => {}); });
  }

  later(ms, run) {
    const t = setTimeout(() => { this.timers.delete(t); run(); }, ms);
    this.timers.add(t);
  }

  announce(name, port, own) {
    this.open();
    const instance = [name, ...this.type], host = [`melodie-${process.pid}-${own.replaceAll('.', '-')}`, 'local'];
    const srv = Buffer.alloc(6);
    srv.writeUInt16BE(port, 4);
    const build = (ttl) => Buffer.concat([header(0x8400, 0, 4),
      record(this.type, PTR, ttl, encodeName(instance), false),
      record(instance, SRV, ttl && 120, Buffer.concat([srv, encodeName(host)]), true),
      record(instance, TXT, ttl, Buffer.from([0]), true),
      record(host, A, ttl && 120, Buffer.from(own.split('.').map(Number)), true)]);
    this.own = { instance, host, build };
    for (const ms of [0, 1000, 3000]) this.later(ms, () => this.send(build(4500)));
  }

  browse() {
    this.open();
    this.seen.clear();
    this.browsing = true;
    const question = Buffer.concat([header(0, 1, 0), encodeName(this.type), Buffer.from([0, PTR, 0, 1])]);
    const ask = (wait) => {
      this.send(question);
      // Kto długo nie odpowiada, wyszedł z sieci bez pożegnania.
      const old = Date.now() - 45_000;
      for (const [name, time] of this.seen) if (time < old) this.forget(name);
      this.later(wait, () => ask(Math.min(wait * 2, 10_000)));
    };
    ask(1000);
  }

  forget(name) { if (this.seen.delete(name)) this.onNames([...this.seen.keys()]); }

  receive({ answer, questions, records }, from, socket) {
    if (!answer) {
      if (!this.own) return;
      const { instance, host, build } = this.own;
      const asked = questions.some((q) => (q.type === ANY || [PTR, SRV, TXT, A].includes(q.type)) && [this.type, instance, host].some((n) => same(n, q.name)));
      if (!asked) return;
      this.send(build(4500));
      if (from.port !== PORT) socket.send(build(10), from.port, from.address, () => {});
      return;
    }
    if (!this.browsing) return;
    for (const r of records) {
      if (r.type !== PTR || !same(r.name, this.type) || !r.target || !same(r.target.slice(-this.type.length), this.type)) continue;
      // Niektóre urządzenia dzielą nazwę na kropkach.
      const name = r.target.slice(0, -this.type.length).join('.');
      if (this.own && name === this.own.instance[0]) continue;
      if (!r.ttl) { this.forget(name); continue; }
      const isNew = !this.seen.has(name);
      this.seen.set(name, Date.now());
      if (isNew) this.onNames([...this.seen.keys()]);
    }
  }

  close() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    const bye = this.own?.build(0);
    this.own = undefined;
    this.browsing = false;
    for (const s of this.sockets.values()) void s.ready.then((ok) => { if (!ok) return; if (bye) s.send(bye, PORT, GROUP, () => s.close()); else s.close(); });
    this.sockets.clear();
  }
}

module.exports = { Mdns, address };
