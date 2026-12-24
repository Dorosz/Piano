// Sprawdza prawdziwy serwer kodów i serwery, które pomagają się połączyć. Nie wypisuje adresów sieciowych.
//   node serwer-kodow.mjs <adres strony>      wymaga pakietu playwright
import { createRequire } from 'node:module';
const { chromium } = createRequire(`${process.cwd()}/`)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(process.argv[2]);
// Oficjalna biblioteka jako wzorzec: czy z nią dwie karty się łączą.
await page.addScriptTag({ path: 'node_modules/peerjs/dist/peerjs.min.js' });
console.log('oficjalna biblioteka:', await page.evaluate(() => new Promise((resolve) => {
  const a = new window.Peer(), b = new window.Peer(), t = performance.now(), log = [];
  setTimeout(() => resolve(`nie połączyła się: ${log.join('; ')}`), 20000);
  for (const p of [a, b]) p.on('error', (e) => log.push(e.type)), p.on('disconnected', () => log.push('rozłączony'));
  a.on('connection', (c) => c.on('data', (d) => resolve(`doszło „${d}” po ${Math.round(performance.now() - t)} ms ${log}`)));
  a.on('open', (code) => { const go = () => { const c = b.connect(code); c.on('open', () => c.send('cześć')); }; if (b.open) go(); else b.on('open', go); });
})));
const out = await page.evaluate(async () => {
  const rows = [], id = () => `doroszowe-melodie-test-${Math.random().toString(36).slice(2)}`;
  const open = (me) => new Promise((resolve) => {
    const t = performance.now(), log = [], s = new WebSocket(`wss://0.peerjs.com/peerjs?key=peerjs&id=${me}&token=${Math.random().toString(36).slice(2)}&version=1.5.5`);
    s.onmessage = ({ data }) => { const m = JSON.parse(data); log.push(m); if (m.type === 'OPEN') resolve({ s, log, me, ms: Math.round(performance.now() - t) }); };
    s.onclose = (e) => { log.push({ type: `ZAMKNIĘTE ${e.code} ${e.reason}` }); resolve({ s, log, me, ms: -1 }); };
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // Która postać wiadomości przechodzi. Każda próba ma własną parę połączeń.
  const real = await (async () => { const pc = new RTCPeerConnection(); pc.createDataChannel('x'); await pc.setLocalDescription(await pc.createOffer()); const d = pc.localDescription.toJSON(); pc.close(); return d; })();
  const ours = (a, b) => ({ type: 'OFFER', src: b, dst: a, payload: { id: 'x', sdp: real } });
  const theirs = (a) => ({ type: 'OFFER', dst: a, payload: { sdp: real, type: 'data', connectionId: 'dc_proba', label: 'dc_proba', reliable: false, serialization: 'binary', browser: 'chrome' } });
  const variants = {
    'nasza': ours, 'nasza bez src': (a, b) => ({ ...ours(a, b), src: undefined }), 'jak PeerJS': theirs, 'jak PeerJS z src': (a, b) => ({ ...theirs(a), src: b }),
    'connectionId zamiast id': (a) => ({ type: 'OFFER', dst: a, payload: { connectionId: 'dc_x', type: 'data', sdp: real } }),
    'jak PeerJS z naszym polem': (a) => { const m = theirs(a); m.payload.id = 'x'; return m; },
    'kandydat PeerJS': (a) => ({ type: 'CANDIDATE', dst: a, payload: { candidate: { candidate: 'candidate:1 1 udp 1 192.0.2.1 9 typ host', sdpMid: '0', sdpMLineIndex: 0 }, type: 'data', connectionId: 'dc_x' } }),
    'nikogo nie ma': () => theirs(id()), 'sam HEARTBEAT': () => ({ type: 'HEARTBEAT' }),
  };
  rows.push(...await Promise.all(Object.entries(variants).map(async ([name, make], i) => {
    await wait(i * 400);
    const [a, b] = await Promise.all([open(id()), open(id())]);
    b.s.send(JSON.stringify(make(a.me, b.me)));
    await wait(8000);
    const text = (x) => x.log.map((m) => m.type + (m.payload ? ` {${Object.keys(m.payload)}}` : '') + (m.src ? ' src' : '')).join(', ');
    a.s.close(); b.s.close();
    return `${name}: A [${text(a)}] B [${text(b)}]`;
  })));
  const ice = async (name, server, relay) => {
    const pc = new RTCPeerConnection({ iceServers: [server], iceTransportPolicy: relay ? 'relay' : 'all' }), types = {}, errors = new Set(), t = performance.now();
    pc.onicecandidate = ({ candidate }) => { if (candidate) types[candidate.type] = Math.round(performance.now() - t); };
    pc.onicecandidateerror = (e) => errors.add(`${e.errorCode} ${e.errorText}`);
    pc.createDataChannel('x');
    await pc.setLocalDescription(await pc.createOffer());
    for (let i = 0; i < 24 && pc.iceGatheringState !== 'complete'; i++) await wait(500);
    pc.close();
    return `${name}: ${JSON.stringify(types)} ${[...errors].join('; ')}`;
  };
  const turn = (urls, username, credential) => ({ urls, username, credential });
  rows.push(...await Promise.all([
    ice('STUN Google', { urls: 'stun:stun.l.google.com:19302' }), ice('STUN Cloudflare', { urls: 'stun:stun.cloudflare.com:3478' }),
    ...[['turn:openrelay.metered.ca:80', 'openrelayproject', 'openrelayproject'], ['turn:openrelay.metered.ca:443?transport=tcp', 'openrelayproject', 'openrelayproject'],
      ['turn:freeturn.net:3478', 'free', 'free'], ['turns:freeturn.net:5349', 'free', 'free']].map((t) => ice(t[0], turn(...t), true)),
  ]));
  rows.push(...await Promise.all(['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'].map((url) => new Promise((resolve) => {
    const t = performance.now(), s = new WebSocket(url, 'mqtt'), end = (text) => { resolve(`${url}: ${text}`); s.close(); };
    s.onopen = () => end(`${Math.round(performance.now() - t)} ms`); s.onerror = () => end('nie działa'); setTimeout(() => end('cisza'), 8000);
  }))));
  return rows;
});
console.log(out.join('\n'));
await browser.close();
