// Udaje drugi telefon: łączy się z aplikacją w symulatorze lub emulatorze, która czeka na ekranie „Zaproś”.
// Sprawdza prawdziwą wtyczkę Peer: ustalenia, zegar, zgodę obu osób i start. Bonjour/NSD i Wi‑Fi sprawdza dopiero telefon.
//   node wspolne-granie.mjs            łączy się i sprawdza
//   node wspolne-granie.mjs android    najpierw otwiera ekran w aplikacji przez debugger WebView (port 9222)
import net from 'node:net';

export const OPEN = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = async (text) => {
    for (let i = 0; i < 100; i++) {
      const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('strong') ?? x).textContent === text);
      if (b) { b.click(); return; }
      await wait(200);
    }
  };
  await tap('Wspólne granie'); await tap('Zaproś'); await tap('Gotowe');
  console.log('PianoTrainer: wspólne granie, ekran gotowy');
})()`;
if (process.argv[2] === 'script') { console.log(OPEN.replace(/\n\s*/g, ' ')); process.exit(); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.argv[2] === 'android') {
  const [page] = await (await fetch('http://127.0.0.1:9222/json')).json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: OPEN } }));
  await sleep(500);
}

const fail = (text) => { console.error(`BŁĄD: ${text}`); process.exit(1); };
setTimeout(() => fail('minęło 90 s'), 90_000);
const now = () => performance.now();
let seen = {};
for (let attempt = 0; attempt < 40 && !seen.setup; attempt++) {
  await new Promise((done) => {
    const s = net.connect(47474, '127.0.0.1');
    let rest = '';
    const send = (m) => s.write(`${JSON.stringify(m)}\n`);
    s.on('connect', () => { send({ t: 'hello', v: 1, name: 'Żółty Test', instrument: 'guitar' }); send({ t: 'ping', a: now() }); });
    s.on('error', done);
    s.on('close', done);
    setTimeout(() => { if (!seen.setup) s.destroy(); }, 4000);
    s.on('data', (d) => {
      rest += d;
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) {
        const m = JSON.parse(line);
        if (m.t === 'ping') send({ t: 'pong', a: m.a, b: now() });
        if (m.t === 'pong') { seen.offset = m.b - (m.a + now()) / 2; console.log('opóźnienie tam i z powrotem', (now() - m.a).toFixed(1), 'ms'); }
        if (m.t === 'setup') {
          if (!seen.setup) {
            if (m.setup.members[1].name !== 'Żółty Test' || !m.song?.melody.length) fail(`złe ustalenia: ${line.slice(0, 300)}`);
            console.log('ustalenia', m.song.title, JSON.stringify(m.setup.members));
            send({ t: 'change', change: { ready: true } });
          }
          seen.setup = m.setup;
          if (m.setup.startAt) { seen.start = m.setup.startAt; console.log('start za', ((m.setup.startAt - now() - seen.offset) / 1000).toFixed(2), 's'); }
        }
        if (m.t === 'beat') { console.log('gra, pozycja', m.beat.toFixed(2)); s.destroy(); process.exit(seen.start ? 0 : 1); }
      }
    });
  });
  await sleep(1000);
}
fail(seen.setup ? 'połączenie zerwane przed startem' : 'aplikacja nie odpowiada');
