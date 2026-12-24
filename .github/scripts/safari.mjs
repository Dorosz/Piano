// Otwiera stronę w Safari na symulatorze iPhone'a i łączy ją kodem z Chromium, przez prawdziwy serwer PeerJS.
//   node safari.mjs <adres strony>      wymaga uruchomionego symulatora, safaridriver na porcie 4444 i pakietu playwright
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(`${process.cwd()}/`)('playwright');
const site = process.argv[2];
const fail = (text) => { throw new Error(text); };
setTimeout(() => { console.error('BŁĄD: minęło 12 minut'); process.exit(1); }, 720_000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const call = async (method, path, body) => {
  const { value } = await (await fetch(`http://127.0.0.1:4444${path}`, { method, body: body && JSON.stringify(body) })).json();
  if (value?.error) throw new Error(`${value.error}: ${value.message}`);
  return value;
};
const { sessionId, capabilities } = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true } } });
console.log('Safari', capabilities.browserVersion, capabilities.platformName);
const s = `/session/${sessionId}`;
const run = (script, ...args) => call('POST', `${s}/execute/sync`, { script, args });
const shot = async (name) => writeFileSync(name, Buffer.from(await call('GET', `${s}/screenshot`), 'base64'));
const until = async (what, script, ...args) => {
  for (let i = 0; i < 60; i++) { const v = await run(script, ...args); if (v) return v; await sleep(500); }
  await shot('safari-blad.png');
  fail(`${what}. Na ekranie: ${await run('return document.body.innerText.slice(0, 600)')}`);
};
/** Prawdziwe dotknięcie, bo Safari wymaga go do dźwięku. */
const tap = async (text) => {
  await until(`nie ma przycisku ${text}`, 'return [...document.querySelectorAll("button")].some((b) => (b.querySelector("strong") ?? b).textContent === arguments[0] && !b.disabled)', text);
  const find = 'const b = [...document.querySelectorAll("button")].find((b) => (b.querySelector("strong") ?? b).textContent === arguments[0] && !b.disabled);';
  for (let i = 1; ; i++) {
    const button = await run(`${find} return b`, text);
    try {
      await call('POST', `${s}/element/${Object.values(button)[0]}/click`, {});
      if (i > 1) console.log(`„${text}” zadziałało za ${i}. razem`);
      return;
    } catch (e) {
      // Zrzutów nie da się obejrzeć w logu, więc piszemy, co leży w miejscu dotknięcia.
      console.log(`„${text}”, próba ${i}: ${e.message}`, await run(`${find} if (!b) return "nie ma przycisku"; const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return JSON.stringify({ przycisk: [r.x, r.y, r.width, r.height].map(Math.round), ekran: [innerWidth, innerHeight, visualViewport.offsetTop, visualViewport.scale, scrollY], pod: e && e.tagName + " " + e.getAttribute("class"), trafia: !!e && b.contains(e), okno: !!document.querySelector("dialog[open]") })`, text));
      if (i === 4) { await shot('safari-blad.png'); throw e; }
      await sleep(700);
    }
  }
};
/** Każdą część sprawdzamy także wtedy, gdy poprzednia zawiodła. */
const problems = [];
const part = async (name, steps) => {
  try { await steps(); } catch (e) { problems.push(name); console.error(`BŁĄD: ${name}: ${e.message}`); }
};

await call('POST', `${s}/url`, { url: site });
await part('wskazówka', async () => {
  // Zapisujemy wszystko, co Safari przekazuje stronie po dotknięciu.
  await run(`window.seen = []; const t0 = performance.now(); for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'blur', 'visibilitychange'])
    addEventListener(type, (e) => { const p = e.changedTouches?.[0] ?? e; window.seen.push([type, Math.round(performance.now() - t0), Math.round(p.clientX ?? -1), Math.round(p.clientY ?? -1), e.target.tagName ?? 'okno'].join(' ')); }, true);`);
  const opened = 'return !!document.querySelector("dialog[open]")';
  for (let i = 1; i <= 4; i++) {
    await tap('Rozumiem').catch((e) => console.log(e.message));
    await sleep(1500);
    const open = await run(opened);
    console.log(`„Rozumiem”, dotknięcie ${i}:`, open ? 'okno zostało' : 'okno zniknęło', await run(`const b = document.querySelector('dialog button')?.getBoundingClientRect(); const out = JSON.stringify({ przycisk: b && [b.x, b.y, b.width, b.height].map(Math.round), widok: [innerWidth, innerHeight, Math.round(visualViewport.height), Math.round(visualViewport.offsetTop)], zdarzenia: window.seen, fokus: document.hasFocus() }); window.seen = []; return out`));
    if (!open) return;
  }
  await shot('safari-blad.png');
  await run('document.querySelector("dialog button").click()');
  fail(await run(opened) ? 'nie zamyka się nawet ze skryptu' : 'dotknięcie nie zamyka okna, a kliknięcie ze skryptu tak');
});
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
  await call('POST', `${s}/element/${Object.values(canvas)[0]}/click`, {});
  await sleep(1000);
  await shot('safari-stroik.png');
  const sound = await run('return window.made.map((c) => c.state).join(", ")');
  console.log('stroik:', await run('return document.querySelector(".command").textContent'), '| dźwięk:', sound);
  if (!sound.includes('running')) fail('dźwięk się nie włączył');
  await tap('Menu');
});

// Wspólne granie: iPhone zaprasza, Chromium dołącza.
await part('wspólne granie', async () => {
  await call('POST', `${s}/url`, { url: site });
  await tap('Wspólne granie'); await tap('Zaproś');
  const code = await until('nie ma kodu', 'return document.querySelector(".code")?.textContent');
  console.log('kod z prawdziwego serwera:', code.replace(/\d/g, '•'));
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 360 } });
  await page.goto(site);
  const click = (text) => page.locator('button', { hasText: text }).first().click();
  await click('Wspólne granie'); await click(/^Dołącz/);
  await page.locator('input[inputmode]').fill(code); await click(/^Połącz$/);
  await page.locator('.member').nth(1).waitFor({ timeout: 40_000 }).catch(async () => fail(`Chromium nie dołączyło: ${await page.locator('body').innerText()}`));
  await until('iPhone nie widzi gościa', 'return document.querySelectorAll(".member").length === 2');
  await shot('safari-pokoj.png');
  await click(/^Gotowe$/); await tap('Gotowe');
  await until('nie ma odliczania', 'return !!document.querySelector(".countdown")');
  await sleep(12_000);
  await shot('safari-gra.png');
  if (await run('const o = document.querySelector(".overlay"); return !!o && getComputedStyle(o).display !== "none" && o.offsetHeight > 0')) fail('gra się nie zaczęła');
  await tap('Zakończ');
  await page.getByText('kończy granie').waitFor();
  console.log('wspólne granie iPhone (Safari) z Chromium: połączenie, start i koniec');
  await browser.close();
});
await call('DELETE', s);
process.exit(problems.length ? 1 : 0);
