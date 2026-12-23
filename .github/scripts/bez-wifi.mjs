// Sprawdza w emulatorze Androida (debugger na porcie 9222), co pokazują „Zaproś” i „Dołącz”.
//   node bez-wifi.mjs jest    Wi‑Fi włączone: jest adres, nie ma komunikatu
//   node bez-wifi.mjs brak    tylko sieć operatora: nie ma adresu, jest komunikat
const online = process.argv[2] === 'jest';
const [page] = await (await fetch('http://127.0.0.1:9222/json')).json();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
setTimeout(() => { console.error('BŁĄD: brak odpowiedzi'); process.exit(1); }, 90_000);
const expression = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = async (text) => {
    for (let i = 0; i < 150; i++) {
      const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('strong') ?? x).textContent === text);
      if (b) { b.click(); return; }
      await wait(100);
    }
    throw new Error('nie ma przycisku ' + text);
  };
  if (![...document.querySelectorAll('button')].some((b) => b.textContent === 'Wspólne granie' || b.querySelector('strong')?.textContent === 'Wspólne granie')) {
    if ([...document.querySelectorAll('button')].some((b) => b.textContent === 'Zakończ')) await tap('Zakończ');
    await tap('Menu');
  }
  await tap('Wspólne granie');
  const out = [];
  for (const name of ['Zaproś', 'Dołącz']) { await tap(name); await wait(2000); out.push(document.body.innerText); await tap('Wróć'); }
  await tap('Menu');
  return out;
})()`;
const answer = new Promise((done) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) done(m.result); }; });
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
const { result, exceptionDetails } = await answer;
if (exceptionDetails) { console.error('BŁĄD:', exceptionDetails.exception?.description ?? exceptionDetails.text); process.exit(1); }
const [invite, join] = result.value, asks = (t) => t.includes('Połącz się z siecią Wi‑Fi');
console.log(online ? 'Wi‑Fi:' : 'tylko sieć operatora:', invite.replace(/\n+/g, ' | '), '\n  Dołącz:', join.replace(/\n+/g, ' | '));
const good = online ? /\d+\.\d+\.\d+\.\d+/.test(invite) && !asks(invite) && !asks(join) : !/\d+\.\d+\.\d+\.\d+/.test(invite) && asks(invite) && asks(join);
if (!good) console.error('BŁĄD: zły komunikat');
process.exit(good ? 0 : 1);
