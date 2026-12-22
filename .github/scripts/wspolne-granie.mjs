// Udaje drugi i trzeci telefon: łączy się z aplikacją w symulatorze lub emulatorze, która sama otwiera kolejne ekrany.
// Sprawdza prawdziwą wtyczkę Peer: synchronizację utworów w obie strony, a potem ustalenia, zegar, zgodę wszystkich, przekazywanie postępu i start. Bonjour/NSD i Wi‑Fi sprawdza dopiero telefon.
//   node wspolne-granie.mjs            łączy się i sprawdza
//   node wspolne-granie.mjs android    najpierw otwiera ekran w aplikacji przez debugger WebView (port 9222)
import net from 'node:net';

export const OPEN = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = async (text) => {
    for (let i = 0; i < 600; i++) {
      const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('strong') ?? x).textContent === text);
      if (b) { b.click(); return; }
      await wait(200);
    }
  };
  await tap('Utwory'); await tap('Synchronizuj');
  for (let i = 0; i < 1500 && !document.querySelector('.command.good'); i++) await wait(200);
  await tap('Zakończ'); await tap('Menu');
  await tap('Wspólne granie'); await tap('Zaproś');
  // Dołączenie kolejnej osoby cofa zgodę, więc czekamy na całą trójkę.
  for (let i = 0; i < 1200 && document.querySelectorAll('.member').length < 3; i++) await wait(200);
  await tap('Gotowe');
  console.log('PianoTrainer: wspólne granie, ekran gotowy');
})()`;
if (process.argv[2] === 'script') { console.log(OPEN.replace(/\/\/.*/g, '').replace(/\n\s*/g, ' ')); process.exit(); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.argv[2] === 'android') {
  const [page] = await (await fetch('http://127.0.0.1:9222/json')).json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: OPEN } }));
  await sleep(500);
}

const fail = (text) => { console.error(`BŁĄD: ${text}`); process.exit(1); };
// Symulator na wolnym Macu potrzebuje nawet kilku minut na start aplikacji.
setTimeout(() => fail('minęło 8 minut'), 480_000);
const now = () => performance.now();

// Utwór na próbę. Numer liczy songId() z src/library/library.ts.
const XML = '<score-partwise version="3.1"><work><work-title>Żółty utwór</work-title></work><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
const ID = '1anw2hh-mycp6l-d2';

/** Oddaje aplikacji utwór, a potem prosi o niego jak telefon, który go nie ma. */
function synchronize() {
  return new Promise((done) => {
    const s = net.connect(47474, '127.0.0.1');
    const send = (m) => s.write(`${JSON.stringify(m)}\n`);
    let rest = '', ok = false;
    s.setTimeout(15_000, () => s.destroy());
    s.on('error', () => {});
    s.on('close', () => done(ok));
    s.on('data', (d) => {
      rest += d;
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const m of lines.map((l) => JSON.parse(l))) {
        if (m.t === 'no') fail(`synchronizacja: ${m.text}`);
        if (m.t === 'want') {
          if (m.have.includes(ID)) fail('aplikacja ma już utwór na próbę');
          send({ t: 'list', total: 1 });
          send({ t: 'song', id: ID, title: 'Żółty utwór', part: 0, parts: 2, text: XML.slice(0, 200) });
          send({ t: 'song', id: ID, title: 'Żółty utwór', part: 1, parts: 2, text: XML.slice(200) });
        }
        if (m.t === 'got') { send({ t: 'end' }); send({ t: 'want', v: 1, name: 'Żółty Test', have: [] }); }
        if (m.t === 'song') {
          if (m.id !== ID || m.text !== XML) fail('aplikacja oddała inny utwór');
          send({ t: 'got', id: ID });
          ok = true;
        }
        if (m.t === 'end' && ok) s.end();
      }
    });
  });
}

/** Udawany telefon. Kończy się obietnicą `closed`, gdy połączenie zniknie. */
function phone(name, instrument, onMessage) {
  const s = net.connect(47474, '127.0.0.1');
  const p = { name, send: (m) => s.write(`${JSON.stringify(m)}\n`), end: () => s.destroy() };
  let rest = '';
  s.on('connect', () => { p.send({ t: 'hello', v: 2, name, instrument }); p.send({ t: 'ping', a: now() }); });
  s.on('data', (d) => {
    rest += d;
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const m = JSON.parse(line);
      if (m.t === 'ping') p.send({ t: 'pong', a: m.a, b: now() });
      if (m.t === 'pong') { p.offset = m.b - (m.a + now()) / 2; console.log(name, 'opóźnienie tam i z powrotem', (now() - m.a).toFixed(1), 'ms'); }
      // Aplikacja jeszcze nie zamknęła synchronizacji: spróbujemy ponownie.
      if (m.t === 'no' && m.text.includes('synchronizuje')) { p.end(); return; }
      if (m.t === 'no') fail(`${name}: ${m.text}`);
      if (m.t === 'setup') {
        if (m.setup.members[m.you]?.name !== name) fail(`${name}: złe miejsce na liście: ${line.slice(0, 300)}`);
        p.setup = m.setup;
        p.start ??= m.setup.startAt;
      }
      onMessage(p, m);
    }
  });
  p.closed = new Promise((done) => { s.on('error', done); s.on('close', done); });
  return p;
}

let synced = false;
for (const until = now() + 300_000; now() < until && !synced;) if (!(synced = await synchronize())) await sleep(1000);
if (!synced) fail('synchronizacja utworów nie ruszyła');
console.log('synchronizacja: utwór w obie strony');

let second, third, relayed = false;
for (const until = now() + 300_000; now() < until && !second?.setup;) {
  second = phone('Żółty Test', 'guitar', (p, m) => {
    if (m.t === 'progress' && m.from === 2) relayed = true;
    if (m.t !== 'setup' || third) return;
    if (!m.song?.melody.length) fail('brak utworu w ustaleniach');
    console.log('ustalenia', m.song.title, JSON.stringify(m.setup.members));
    // Dopiero gdy pierwszy telefon już jest, dołącza kolejny.
    third = phone('Trzeci', 'flute', (q, n) => {
      if (n.t === 'setup' && n.song) {
        console.log('we troje', JSON.stringify(n.setup.members));
        for (const x of [second, q]) x.send({ t: 'change', change: { ready: true } });
        q.send({ t: 'progress', progress: { next: 0, hits: 0 }, from: 2 });
      }
      if (n.t === 'beat') {
        console.log('gra, pozycja', n.beat.toFixed(2));
        if (!second.start || second.start !== q.start) fail('telefony mają różny start');
        if (!relayed) fail('postęp trzeciego telefonu nie dotarł do drugiego');
        console.log('odliczanie trwało do', ((q.start - now() - q.offset) / 1000).toFixed(2), 's od teraz');
        process.exit(0);
      }
    });
    third.closed.then(() => fail('trzeci telefon rozłączony'));
  });
  const p = second;
  setTimeout(() => { if (!p.setup) p.end(); }, 15_000);
  await p.closed;
  await sleep(1000);
}
fail(second.setup ? 'połączenie zerwane przed startem' : 'aplikacja nie odpowiada');
