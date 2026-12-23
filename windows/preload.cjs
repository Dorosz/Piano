const { contextBridge, ipcRenderer } = require('electron');

const listeners = { found: new Set(), open: new Set(), text: new Set(), closed: new Set(), problem: new Set() };
ipcRenderer.on('peer', (_, event, data) => { for (const cb of listeners[event]) cb(data); });
let onDevices = () => {};
ipcRenderer.on('bluetooth', (_, list) => onDevices(list));
const call = (method) => async (options) => {
  const { value, error } = await ipcRenderer.invoke(`peer-${method}`, options);
  if (error) throw new Error(error);
  return value;
};

// Opis typów: src/desktop.ts.
contextBridge.exposeInMainWorld('desktop', {
  peer: {
    host: call('host'), browse: call('browse'), connect: call('connect'), send: call('send'), close: call('close'),
    addListener: async (event, cb) => { listeners[event].add(cb); return { remove: async () => { listeners[event].delete(cb); } }; },
  },
  bluetooth: {
    onDevices: (cb) => { onDevices = cb; },
    pick: (id) => ipcRenderer.send('bluetooth-pick', id),
    again: () => ipcRenderer.send('bluetooth-again'),
  },
  firewall: { allowed: () => ipcRenderer.invoke('firewall-allowed'), unblock: () => ipcRenderer.invoke('firewall-unblock') },
  confirm: (text) => ipcRenderer.sendSync('confirm', text),
  prompt: (text, value) => ipcRenderer.sendSync('prompt', text, value),
});
