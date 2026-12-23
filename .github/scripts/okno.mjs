// Sprawdza w zainstalowanej aplikacji Windows (debugger na porcie 9222), że ekran startowy działa, zapora daje się odblokować, a zapis, MIDI i Bluetooth odpowiadają.
import { writeFileSync } from 'node:fs';

const [page] = (await (await fetch('http://127.0.0.1:9222/json')).json()).filter((p) => p.url.startsWith('melodie://'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0;
const ask = (method, params = {}) => new Promise((done) => {
  const mine = ++id;
  ws.addEventListener('message', function get(e) {
    const m = JSON.parse(e.data);
    if (m.id === mine) { ws.removeEventListener('message', get); done(m.result); }
  });
  ws.send(JSON.stringify({ id: mine, method, params }));
});
const run = async (expression) => {
  const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
setTimeout(() => { console.error('BŁĄD: brak odpowiedzi'); process.exit(1); }, 120_000);

const state = await run(`(async () => {
  for (let i = 0; i < 100 && !document.querySelector('.tile'); i++) await new Promise((r) => setTimeout(r, 200));
  const midi = await navigator.requestMIDIAccess();
  return {
    kafelki: document.querySelectorAll('.tile').length,
    okno: [innerWidth, innerHeight],
    zapis: (await indexedDB.databases()).map((d) => d.name),
    midi: [...midi.inputs.values()].map((i) => i.name),
    bluetooth: await navigator.bluetooth.getAvailability(),
    zapora: [await window.desktop.firewall.allowed(), await window.desktop.firewall.unblock(), await window.desktop.firewall.allowed()],
    windows: typeof window.desktop?.peer.host,
  };
})()`);
console.log(state);
writeFileSync('start.png', Buffer.from((await ask('Page.captureScreenshot')).data, 'base64'));
process.exit(state.kafelki >= 4 && state.zapis.length && state.windows === 'function' && String(state.zapora) === 'false,true,true' ? 0 : 1);
