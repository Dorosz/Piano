// Sprawdza prawdziwy serwer kodów i serwery, które pomagają się połączyć. Nie wypisuje adresów sieciowych.
//   node serwer-kodow.mjs <adres strony>      wymaga pakietu playwright
import { createRequire } from 'node:module';
const { chromium } = createRequire(`${process.cwd()}/`)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(process.argv[2]);
const out = await page.evaluate(async () => {
  const rows = [], id = () => `doroszowe-melodie-test-${Math.random().toString(36).slice(2)}`;
  const open = (me) => new Promise((resolve) => {
    const t = performance.now(), log = [], s = new WebSocket(`wss://0.peerjs.com/peerjs?key=peerjs&id=${me}&token=${Math.random().toString(36).slice(2)}&version=1.5.5`);
    s.onmessage = ({ data }) => { const m = JSON.parse(data); log.push(m); if (m.type === 'OPEN') resolve({ s, log, me, ms: Math.round(performance.now() - t) }); };
    s.onclose = (e) => { log.push({ type: `ZAMKNIĘTE ${e.code} ${e.reason}` }); resolve({ s, log, me, ms: -1 }); };
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const [a, b] = await Promise.all([open(id()), open(id())]);
  rows.push(`serwer kodów: otwarcie ${a.ms} ms i ${b.ms} ms`);
  for (const type of ['OFFER', 'CANDIDATE', 'ANSWER']) b.s.send(JSON.stringify({ type, src: b.me, dst: a.me, payload: { id: 'x', proba: type } }));
  b.s.send(JSON.stringify({ type: 'OFFER', src: b.me, dst: id(), payload: { id: 'y' } }));
  await wait(9000);
  rows.push(`doszło do A: ${a.log.map((m) => m.type).join(', ')}`, `doszło do B: ${b.log.map((m) => m.type).join(', ')}`);
  a.s.close(); b.s.close();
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
  const turn = (urls) => ({ urls, username: 'peerjs', credential: 'peerjsp' });
  rows.push(...await Promise.all([
    ice('STUN Google', { urls: 'stun:stun.l.google.com:19302' }), ice('STUN Cloudflare', { urls: 'stun:stun.cloudflare.com:3478' }),
    ice('TURN eu-0 udp', turn('turn:eu-0.turn.peerjs.com:3478'), true), ice('TURN us-0 udp', turn('turn:us-0.turn.peerjs.com:3478'), true),
    ice('TURN eu-0 tcp', turn('turn:eu-0.turn.peerjs.com:3478?transport=tcp'), true), ice('TURN us-0 tcp', turn('turn:us-0.turn.peerjs.com:3478?transport=tcp'), true),
  ]));
  return rows;
});
console.log(out.join('\n'));
await browser.close();
