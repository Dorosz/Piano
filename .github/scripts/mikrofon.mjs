// Włącza stroik gitary w emulatorze Androida (debugger na porcie 9222) i sprawdza, że mikrofon się otworzył.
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
    throw new Error('nie ma przycisku ' + text + ': ' + document.body.innerText.slice(0, 300));
  };
  if (![...document.querySelectorAll('button')].some((b) => b.querySelector('strong')?.textContent === 'Wspólne granie')) {
    if ([...document.querySelectorAll('button')].some((b) => b.textContent === 'Zakończ')) await tap('Zakończ');
    await tap('Menu');
  }
  await tap('Gitara');
  await tap('Nastrój');
  const texts = [];
  for (let i = 0; i < 80; i++) {
    const text = document.querySelector('.command')?.textContent;
    if (text && texts.at(-1) !== text) texts.push(text);
    await wait(100);
  }
  await tap('Menu');
  await tap('Pianino');
  return texts;
})()`;
const answer = new Promise((done) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) done(m.result); }; });
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
const { result, exceptionDetails } = await answer;
if (exceptionDetails) { console.error('BŁĄD:', exceptionDetails.exception?.description ?? exceptionDetails.text); process.exit(1); }
const texts = result.value;
console.log('stroik:', texts.join(' | '));
// „Zagraj strunę” pojawia się dopiero, gdy mikrofon jest otwarty.
const good = texts.some((t) => t.startsWith('Zagraj strunę'));
if (!good) console.error('BŁĄD: mikrofon się nie włączył');
process.exit(good ? 0 : 1);
