// Otwiera stronę w Safari na symulatorze iPhone'a i łączy ją kodem z gościem (gosc.ts) w Chromium, przez prawdziwy serwer PeerJS.
//   node safari.mjs <adres strony>      wymaga uruchomionego symulatora, safaridriver na porcie 4444 i pakietu playwright
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(`${process.cwd()}/`)('playwright');
const site = process.argv[2];
const fail = (text) => { throw new Error(text); };
setTimeout(() => { console.error('BŁĄD: minęło 20 minut'); process.exit(1); }, 1_200_000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const call = async (method, path, body) => {
  const { value } = await (await fetch(`http://127.0.0.1:4444${path}`, { method, body: body && JSON.stringify(body) })).json();
  if (value?.error) throw new Error(`${value.error}: ${value.message}`);
  return value;
};
/** Świeżo uruchomiony symulator bywa zajęty i Safari nie zdąża wstać za pierwszym razem. */
const start = async () => {
  for (let i = 1; ; i++) {
    try { return await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true } } }); } catch (e) {
      console.log(`Safari nie wstało, próba ${i}: ${e.message}`);
      if (i === 5) throw e;
      await sleep(15_000);
    }
  }
};
const { sessionId, capabilities } = await start();
console.log('Safari', capabilities.browserVersion, capabilities.platformName);
const s = `/session/${sessionId}`;
const run = (script, ...args) => call('POST', `${s}/execute/sync`, { script, args });
const shot = async (name) => writeFileSync(name, Buffer.from(await call('GET', `${s}/screenshot`), 'base64'));
const until = async (what, script, ...args) => {
  for (let i = 0; i < 90; i++) { const v = await run(script, ...args); if (v) return v; await sleep(500); }
  await shot('safari-blad.png');
  fail(`${what}. Na ekranie: ${await run('return document.body.innerText.slice(0, 600)')}`);
};
/**
 * Prawdziwe stuknięcie palcem w element, bo Safari wymaga go do dźwięku. Zwykłe „click” sterownika na symulatorze
 * nie podnosi palca aż do następnego polecenia, więc Safari widziałoby przytrzymanie.
 * @returns czy strona dostała stuknięcie
 */
const touch = async (element, event = 'click') => {
  await run('window.touched = false; addEventListener(arguments[1], () => { window.touched = true; }, { capture: true, once: true }); return arguments[0].isConnected', element, event);
  const finger = (actions) => call('POST', `${s}/actions`, { actions: [{ type: 'pointer', id: 'palec', parameters: { pointerType: 'touch' }, actions }] });
  await finger([{ type: 'pointerMove', duration: 0, origin: element, x: 0, y: 0 }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 60 }, { type: 'pointerUp', button: 0 }]);
  const arrived = async () => { for (let i = 0; i < 4; i++) { if (await run('return window.touched')) return true; await sleep(250); } return false; };
  if (await arrived()) return true;
  await call('DELETE', `${s}/actions`);
  return arrived();
};
const tap = async (text) => {
  const has = 'const b = [...document.querySelectorAll("button")].find((b) => (b.querySelector("strong") ?? b).textContent === arguments[0] && !b.disabled);';
  await until(`nie ma przycisku ${text}`, `${has} return !!b`, text);
  for (let i = 1; i <= 3; i++) {
    const button = await run(`${has} return b`, text);
    // Spóźnione stuknięcie zadziałało i przycisk zniknął. Skutek i tak sprawdza następny krok.
    if (!button && i > 1) return;
    if (await touch(button)) return;
    console.log(`„${text}”: stuknięcie ${i} nie doszło`);
  }
  await shot('safari-blad.png');
  fail(`„${text}” nie reaguje na dotyk`);
};
/** Każdą część sprawdzamy także wtedy, gdy poprzednia zawiodła. */
const problems = [];
const part = async (name, steps) => {
  try { await steps(); } catch (e) { problems.push(name); console.error(`BŁĄD: ${name}: ${e.message}`); }
};

await call('POST', `${s}/url`, { url: site });
await tap('Rozumiem');
await until('wskazówka nie znika', 'return !document.querySelector("dialog[open]")');
await shot('safari-start.png');
console.log('ekran startowy:', await run('return `${innerWidth}×${innerHeight}, https lub localhost: ${isSecureContext}, mikrofon: ${!!navigator.mediaDevices}, WebRTC: ${!!window.RTCPeerConnection}`'));

// Praca bez internetu: wszystkie pliki mają być zapamiętane.
await until('strona nie działa bez internetu', 'return !!navigator.serviceWorker.controller');
console.log('zapamiętane pliki:', await call('POST', `${s}/execute/async`, { script: 'const done = arguments[0]; caches.keys().then((k) => caches.open(k[0])).then((c) => c.keys()).then((k) => done(k.length))', args: [] }));

// Dźwięk: kalimba na ekranie ma zagrać po dotknięciu.
await part('dźwięk', async () => {
  await run('window.made = []; const A = window.AudioContext; window.AudioContext = class extends A { constructor(o) { super(o); window.made.push(this); } };');
  await tap('Kalimba'); await tap('Nastrój');
  await until('stroik się nie otworzył', 'return !!document.querySelector(".command")');
  await tap('Kalimba na ekranie');
  await until('nie ma kalimby na ekranie', 'const c = document.querySelector(".dock canvas"); return !!c && c.offsetHeight > 0');
  const canvas = await run('return document.querySelector(".dock canvas")');
  if (!await touch(canvas, 'pointerup')) fail('kalimba na ekranie nie reaguje na dotyk');
  await sleep(1000);
  await shot('safari-stroik.png');
  const sound = await run('return window.made.map((c) => c.state).join(", ")');
  console.log('stroik:', await run('return document.querySelector(".command").textContent'), '| dźwięk:', sound);
  if (!sound.includes('running')) fail('dźwięk się nie włączył');
  await tap('Menu');
});

/** Zapisuje ruch między urządzeniami i przycięcia strony, żeby po zerwaniu było widać, kto zamilkł. */
const WATCH = `(() => {
  const w = window.ruch = { odebrane: [], wyslane: [], przyciecia: [], stan: '' };
  let t = performance.now();
  setInterval(() => { const n = performance.now(); if (n - t > 600) w.przyciecia.push([Math.round(t), Math.round(n - t)]); t = n; }, 100);
  const send = RTCDataChannel.prototype.send;
  RTCDataChannel.prototype.send = function (d) { w.wyslane.push(Math.round(performance.now())); w.kanal = this; return send.call(this, d); };
  const own = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', { ...own, set(f) { own.set.call(this, (e) => { w.odebrane.push(Math.round(performance.now())); f.call(this, e); }); } });
  const Old = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Old { constructor(...a) { super(...a); this.addEventListener('connectionstatechange', () => { w.stan += ' ' + Math.round(performance.now()) + ':' + this.connectionState; }); } };
})()`;
const REPORT = `(() => { const w = window.ruch, gaps = (l) => l.slice(1).map((x, i) => [l[i], x - l[i]]).filter(([, d]) => d > 1500).map((g) => g.join('+')).join(' ');
  return JSON.stringify({ teraz: Math.round(performance.now()), odebrane: w.odebrane.length, ostatnia: w.odebrane.at(-1), przerwyOdbioru: gaps(w.odebrane), wyslane: w.wyslane.length, przerwyWysylania: gaps(w.wyslane), przyciecia: w.przyciecia.map((x) => x.join('+')).join(' '), czeka: w.kanal?.bufferedAmount, stan: w.stan, ukryta: document.hidden }); })()`;

// Wspólne granie: iPhone zaprasza, gość w Chromium dołącza.
await part('wspólne granie', async () => {
  // Druga cała aplikacja obok symulatora zatrzymywała się na kilkanaście sekund, bo rysuje bez karty graficznej. Gościem jest
  // więc pusta karta z tym samym kodem łączenia; pełną grę dwóch przeglądarek sprawdza przegladarka.mjs.
  const [{ output }] = await build({ configFile: false, logLevel: 'error', build: { write: false, lib: { entry: fileURLToPath(new URL('gosc.ts', import.meta.url)), formats: ['iife'], name: 'gosc' } } });
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const page = await browser.newPage();
  await page.goto(`${site}manifest.webmanifest`);
  await call('POST', `${s}/url`, { url: site });
  await run(WATCH);
  await tap('Wspólne granie'); await tap('Zaproś');
  const code = await until('nie ma kodu', 'return document.querySelector(".code")?.textContent');
  console.log('kod z prawdziwego serwera:', code.replace(/\d/g, '•'));
  await page.evaluate(WATCH);
  await page.addScriptTag({ content: output[0].code });
  const guest = () => page.evaluate(() => { const { room, ...rest } = window.guest; return rest; });
  const traffic = async () => { console.log('ruch w Safari:', await run(`return ${REPORT}`)); console.log('ruch u gościa:', await page.evaluate(REPORT), JSON.stringify(await guest())); };
  await page.evaluate((c) => window.dolacz(c), code.replace(/\D/g, ''));
  await page.waitForFunction(() => window.guest.members === 2, null, { timeout: 40_000 }).catch(async () => fail(`gość nie dołączył: ${JSON.stringify(await guest())}`));
  await until('iPhone nie widzi gościa', 'return document.querySelectorAll(".member").length === 2');
  await shot('safari-pokoj.png');
  // Symulator bywa wolny, więc odliczanie zapamiętuje sama strona.
  await run('window.counted = false; setInterval(() => { window.counted ||= !!document.querySelector(".countdown"); }, 100);');
  await page.evaluate(() => window.guest.room.change({ ready: true })); await tap('Gotowe');
  await until('nie ma odliczania', 'return window.counted');
  await sleep(12_000);
  await traffic();
  await shot('safari-gra.png');
  if (await run('return !document.querySelector(".player")')) fail(`gra się urwała: ${await run('return document.querySelector(".hint")?.textContent')}`);
  if (await run('const o = document.querySelector(".overlay"); return !!o && getComputedStyle(o).display !== "none" && o.offsetHeight > 0')) fail('gra się nie zaczęła');
  await tap('Zakończ');
  await page.waitForFunction(() => window.guest.stoppedBy, null, { timeout: 15_000 });
  const end = await guest();
  if (!end.started || !end.beats || end.problem) fail(`gość nie dostał gry: ${JSON.stringify(end)}`);
  console.log('wspólne granie iPhone (Safari) z gościem w Chromium: połączenie, start i koniec');
  await browser.close();
});
await call('DELETE', s);
process.exit(problems.length ? 1 : 0);
