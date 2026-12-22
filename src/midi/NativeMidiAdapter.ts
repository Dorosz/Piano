import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { BaseMidiInput } from './MidiInput';

interface MidiPlugin {
  start(): Promise<void>;
  listDevices(): Promise<{ sources: string[]; destinations: string[] }>;
  send(options: { bytes: number[] }): Promise<void>;
  showBluetoothPairing(): Promise<void>;
  pickFile(): Promise<{ name?: string; base64?: string }>;
  shareFile(options: { name: string; mime: string; base64: string }): Promise<void>;
  addListener(event: 'midi', cb: (e: { status: number; data1: number; data2: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'devicesChanged', cb: (e: { names: string[] }) => void): Promise<PluginListenerHandle>;
}

const Midi = registerPlugin<MidiPlugin>('Midi');

export class NativeMidiAdapter extends BaseMidiInput {
  async start(): Promise<void> {
    await Midi.addListener('midi', (e) => this.handleMessage(e.status, e.data1, e.data2));
    await Midi.addListener('devicesChanged', (e) => this.emitDevices(e.names));
    await Midi.start();
    this.emitDevices((await Midi.listDevices()).sources);
  }

  async send(bytes: number[]): Promise<void> { await Midi.send({ bytes }); }
  async showBluetoothPairing(): Promise<void> { await Midi.showBluetoothPairing(); }
}

/** Systemowe okno aplikacji Pliki. Zwraca undefined, gdy użytkownik je zamknie. */
export async function pickNativeFile(): Promise<{ name: string; data: Uint8Array } | undefined> {
  const { name, base64 } = await Midi.pickFile();
  if (name === undefined || base64 === undefined) return undefined;
  return { name, data: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) };
}

/** Systemowe okno udostępniania: zapis w plikach, wysłanie, a na iPhonie także druk. */
export async function shareNativeFile(name: string, mime: string, data: Uint8Array): Promise<void> {
  let binary = '';
  // Porcjami, bo zbyt wiele argumentów naraz przepełnia stos.
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
  await Midi.shareFile({ name, mime, base64: btoa(binary) });
}
