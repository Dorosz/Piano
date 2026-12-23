// Okno Windows dla tej samej aplikacji, która działa w telefonach. Funkcje są w `src/`; tu jest tylko to, czego nie umie sama przeglądarka.
const { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Peer } = require('./peer.cjs');
const firewall = require('./firewall.cjs');

const ROOT = [path.join(__dirname, 'app'), path.join(__dirname, '..', 'dist')].find((d) => fs.existsSync(d));
const HOME = 'melodie://aplikacja/';
/** Utwory i nagrania są przypisane do tego adresu, więc nie wolno go zmieniać. */
protocol.registerSchemesAsPrivileged([{ scheme: 'melodie', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/** @type {BrowserWindow | undefined} */
let win;
const tell = (channel, ...data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, ...data); };
const peer = new Peer((event, data) => tell('peer', event, data));

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 740, minHeight: 420, backgroundColor: '#000000', title: 'Doroszowe Melodie', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false, zoomFactor: 1.25, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.removeMenu();
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('closed', () => { win = undefined; });
  const { webContents } = win;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e) => { if (!e.url.startsWith(HOME)) e.preventDefault(); });
  webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { peer.close(); pick(''); } });
  webContents.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.key !== 'F11') return;
    win.setFullScreen(!win.isFullScreen());
    e.preventDefault();
  });
  webContents.on('select-bluetooth-device', (e, devices, callback) => {
    e.preventDefault();
    choose = callback;
    tell('bluetooth', devices.map((d) => ({ id: d.deviceId, name: d.deviceName })));
  });
  void win.loadURL(HOME);
}

// Bluetooth: listę pianin pokazuje aplikacja, bo Electron nie ma własnej.
let choose;
const pick = (id) => { const done = choose; choose = undefined; done?.(id); };
ipcMain.on('bluetooth-pick', (_, id) => pick(String(id)));
// Szukanie wymaga dotknięcia, a zapamiętane pianino ma się połączyć samo.
ipcMain.on('bluetooth-again', (e) => { void e.sender.executeJavaScript('window.dispatchEvent(new Event("bluetooth-again"))', true); });

for (const method of ['host', 'browse', 'connect', 'send', 'close']) {
  ipcMain.handle(`peer-${method}`, async (_, options) => {
    try { return { value: await peer[method](options ?? {}) }; } catch (e) { return { error: e.message }; }
  });
}

ipcMain.handle('firewall-allowed', () => firewall.allowed());
ipcMain.handle('firewall-unblock', () => firewall.unblock());

ipcMain.on('confirm', (e, text) => {
  e.returnValue = dialog.showMessageBoxSync(win, { type: 'question', message: String(text), buttons: ['Tak', 'Nie'], defaultId: 1, cancelId: 1, noLink: true, title: 'Doroszowe Melodie' }) === 0;
});

/** Electron nie ma okna `prompt`, więc otwieramy własne. */
ipcMain.on('prompt', (e, text, value) => {
  const box = new BrowserWindow({
    parent: win, modal: true, width: 440, height: 210, resizable: false, minimizable: false, maximizable: false, backgroundColor: '#101414', title: 'Doroszowe Melodie',
    webPreferences: { preload: path.join(__dirname, 'prompt.cjs') },
  });
  box.removeMenu();
  let result = null;
  const answer = (from, v) => { if (from.sender !== box.webContents) return; result = v; box.close(); };
  ipcMain.on('prompt-answer', answer);
  box.on('closed', () => { ipcMain.off('prompt-answer', answer); e.returnValue = result; win?.focus(); });
  void box.loadFile(path.join(__dirname, 'prompt.html'), { query: { text: String(text ?? ''), value: String(value ?? '') } });
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => { peer.close(); app.quit(); });
  void app.whenReady().then(() => {
    protocol.handle('melodie', (request) => {
      const file = path.join(ROOT, decodeURIComponent(new URL(request.url).pathname));
      if (!file.startsWith(ROOT + path.sep)) return new Response('', { status: 404 });
      return net.fetch(pathToFileURL(file.endsWith(path.sep) ? path.join(file, 'index.html') : file).href);
    });
    // Pianino i mikrofon należą do aplikacji; o nic innego nie prosi.
    const allowed = new Set(['midi', 'midiSysex', 'media', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_, name, done) => done(allowed.has(name)));
    session.defaultSession.setPermissionCheckHandler((_, name) => allowed.has(name));
    session.defaultSession.setBluetoothPairingHandler?.((details, done) => done({ confirmed: details.pairingKind !== 'providePin' }));
    // Podczas grania nikt nie rusza myszą, a ekran ma nie gasnąć.
    powerSaveBlocker.start('prevent-display-sleep');
    createWindow();
  });
}
