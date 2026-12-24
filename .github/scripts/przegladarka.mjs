// Sprawdza wersję przeglądarkową: dwie osobne przeglądarki łączą się kodem, synchronizują utwory i grają razem.
//   node przegladarka.mjs <adres strony> [adres serwera kodów]
// Bez drugiego adresu używa prawdziwego serwera PeerJS. Wymaga pakietu playwright.
import { createRequire } from 'node:module';
const { chromium } = createRequire(`${process.cwd()}/`)('playwright');
const [, , site, server] = process.argv;
const fail = (text) => { console.error(`BŁĄD: ${text}`); process.exit(1); };
setTimeout(() => fail('minęły 2 minuty'), 120_000);

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const problems = [];
async function open(name) {
  const context = await browser.newContext({ viewport: { width: 800, height: 360 }, permissions: ['microphone'] });
  if (server) await context.addInitScript((s) => { window.signalServer = s; }, server);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(site);
  await page.locator('button', { hasText: 'Wspólne granie' }).first().waitFor();
  return page;
}
const tap = (page, text) => page.locator('button', { hasText: text }).first().click();
const code = async (page) => {
  const c = page.locator('.code');
  await c.first().waitFor({ timeout: 20_000 });
  return (await c.first().textContent()).trim();
};
const enter = async (page, text) => { await page.locator('input[inputmode]').fill(text); await tap(page, /^Połącz$/); };
const [a, b] = await Promise.all([open('A'), open('B')]);

// Zły kod.
await tap(b, 'Wspólne granie'); await tap(b, /^Dołącz/);
await enter(b, '100 000');
await b.getByText('Nikt nie zaprasza pod tym kodem').waitFor({ timeout: 25_000 });
console.log('zły kod: jest komunikat');
await tap(b, /^Menu$/);

// Synchronizacja: długi utwór z polskimi znakami, dłuższy niż jedna wiadomość przeglądarki.
const note = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><lyric><text>żółć</text></lyric></note>';
const xml = `<score-partwise version="3.1"><work><work-title>Żółty utwór</work-title></work><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">${Array.from({ length: 900 }, (_, i) => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${note}</measure>`).join('')}</part></score-partwise>`;
await tap(a, /^Utwory/);
const [chooser] = await Promise.all([a.waitForEvent('filechooser'), tap(a, 'Dodaj plik')]);
await chooser.setFiles({ name: 'zolty.musicxml', mimeType: 'application/xml', buffer: Buffer.from(xml) });
await a.getByText('Dodano: Żółty utwór').waitFor();
await tap(b, /^Utwory/);
await tap(a, 'Synchronizuj'); await tap(b, 'Synchronizuj');
await enter(b, await code(a));
await b.getByText('Nowe u Ciebie: Żółty utwór').waitFor({ timeout: 30_000 });
console.log('synchronizacja: utwór dotarł,', xml.length, 'znaków');
for (const p of [a, b]) { await tap(p, 'Zakończ'); await tap(p, /^Menu$/); }

// Wspólne granie do startu.
await tap(a, 'Wspólne granie'); await tap(a, /^Zaproś/);
await tap(b, 'Wspólne granie'); await tap(b, /^Dołącz/);
await enter(b, await code(a));
for (const p of [a, b]) await p.locator('.member').nth(1).waitFor({ timeout: 30_000 });
await a.screenshot({ path: 'przegladarka-pokoj.png' });
await tap(a, /^Gotowe$/); await tap(b, /^Gotowe$/);
for (const p of [a, b]) await p.locator('.countdown').waitFor({ timeout: 5000 });
await a.waitForTimeout(11_500);
for (const p of [a, b]) if (await p.locator('.overlay').isVisible()) fail('gra się nie zaczęła');
await a.screenshot({ path: 'przegladarka-gra.png' });
await tap(a, 'Zakończ');
await b.getByText('kończy granie').waitFor();
await a.close();
await b.locator('text=/przerwane|rozłączono/').first().waitFor({ timeout: 15_000 });
console.log('wspólne granie: start, koniec i rozłączenie');

// Bez internetu strona ma się otworzyć i wczytać ekran, którego jeszcze nikt nie otwierał.
await b.evaluate(async () => { await navigator.serviceWorker.ready; });
await b.context().setOffline(true);
await b.reload();
await b.setDefaultTimeout(10_000);
await tap(b, /^Gitara$/); await tap(b, /^Nastrój/);
await b.locator('.command').waitFor();
await b.waitForFunction(() => document.querySelector('.command').textContent.startsWith('Zagraj'));
console.log('bez internetu: działa');
if (problems.length) fail(problems.join('\n'));
await browser.close();
process.exit(0);
