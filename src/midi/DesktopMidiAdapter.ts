import { desktop } from '../desktop';
import { button, el } from '../ui/dom';
import { isPiano } from './MidiInput';
import { WebMidiAdapter } from './WebMidiAdapter';

// Tyle z Web Bluetooth, ile potrzeba; TypeScript nie ma tych typów.
interface Characteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  writeValueWithoutResponse(data: Uint8Array<ArrayBuffer>): Promise<void>;
}
interface Device extends EventTarget {
  id: string;
  name?: string;
  gatt: { connected: boolean; connect(): Promise<{ getPrimaryService(id: string): Promise<{ getCharacteristic(id: string): Promise<Characteristic> }> }>; disconnect(): void };
}
interface Bluetooth { getAvailability(): Promise<boolean>; requestDevice(options: object): Promise<Device> }

const SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700', CHARACTERISTIC = '7772e5db-3868-4112-a1a9-f2669d106bf3';
/** Nazwa ostatniego pianina: numery urządzeń zmieniają się po każdym starcie. */
const LAST = 'pianotrainer.bluetooth';
const AGAIN_MS = 5000;

/**
 * Pakiet MIDI przez Bluetooth: nagłówek, a potem wiadomości poprzedzone znacznikiem czasu.
 * Status może się nie powtarzać, a SysEx i zegar pomijamy.
 */
export function parseBleMidi(data: Uint8Array, message: (status: number, data1: number, data2: number) => void): void {
  let status = 0;
  for (let i = 1; i < data.length;) {
    if (data[i] & 0x80) {
      i++;
      if (i < data.length && data[i] & 0x80) {
        const next = data[i++];
        if (next < 0xf8) status = next;
        if (next >= 0xf0) continue;
      }
    }
    if (status < 0x80 || status >= 0xf0) { i++; continue; }
    const size = (status & 0xe0) === 0xc0 ? 1 : 2;
    if (i + size > data.length) return;
    message(status, data[i], size === 2 ? data[i + 1] : 0);
    i += size;
  }
}

/** Windows: USB jak w Chrome, a Bluetooth z listą pianin i samodzielnym powrotem, tak jak w telefonie. */
export class DesktopMidiAdapter extends WebMidiAdapter {
  private wired: string[] = [];
  private piano?: Device;
  private output?: Characteristic;
  private list?: HTMLDialogElement;

  override async start(): Promise<void> {
    window.addEventListener('bluetooth-again', () => { if (!this.list && !this.piano) void this.search((name) => name === localStorage.getItem(LAST)).catch(() => { /* wyłączone albo daleko */ }); });
    try { await super.start(); } finally {
      if (localStorage.getItem(LAST) && !this.wired.some(isPiano)) desktop!.bluetooth.again();
    }
  }

  protected override emitDevices(names: string[]): void {
    this.wired = names;
    this.changed();
  }
  private changed(): void { super.emitDevices(this.output ? [...this.wired, `${this.piano!.name ?? 'Pianino'} (Bluetooth)`] : this.wired); }

  override async send(bytes: number[]): Promise<void> {
    if (!this.output || this.wired.some(isPiano)) return super.send(bytes);
    const time = performance.now() & 0x1fff;
    await this.queue(Uint8Array.of(0x80 | time >> 7, 0x80 | time & 0x7f, ...bytes));
  }
  /** Bluetooth przyjmuje jeden zapis naraz. */
  private last: Promise<unknown> = Promise.resolve();
  private queue(data: Uint8Array<ArrayBuffer>): Promise<void> {
    const next = this.last.then(() => this.output?.writeValueWithoutResponse(data));
    this.last = next.catch(() => { /* zgłasza ten, kto wysyłał */ });
    return next;
  }

  async showBluetoothPairing(): Promise<void> {
    const { bluetooth } = navigator as unknown as { bluetooth?: Bluetooth };
    if (!bluetooth || !await bluetooth.getAvailability()) throw new Error('Włącz Bluetooth w Windows i spróbuj ponownie. Jeśli laptop go nie ma, podłącz pianino kablem USB.');
    // Wcześniejsze ciche szukanie blokowałoby nowe.
    desktop!.bluetooth.pick('');
    const names = el('div', 'column'), list = this.list = el('dialog', 'panel', el('p', 'command', 'Szukam pianina…'), el('p', 'muted', 'Włącz je i kliknij nazwę, gdy się pojawi.'), names);
    list.append(button('Zamknij', () => list.close()));
    list.onclose = () => { desktop!.bluetooth.pick(''); list.remove(); this.list = undefined; };
    document.body.append(list);
    list.showModal();
    try {
      await this.search(undefined, (found, choose) => names.replaceChildren(...found.map((d) => button(d.name || 'Urządzenie MIDI', () => choose(d.id), 'primary'))));
    } finally { list.close(); }
  }

  /** @param wanted bez pytania łączy z tym pianinem */
  private async search(wanted?: (name: string) => boolean, show?: (found: { id: string; name: string }[], choose: (id: string) => void) => void): Promise<void> {
    const { bluetooth } = navigator as unknown as { bluetooth: Bluetooth };
    let chosen = false;
    const choose = (id: string): void => { chosen = true; desktop!.bluetooth.pick(id); };
    desktop!.bluetooth.onDevices((found) => {
      if (chosen) return;
      const known = wanted && found.find((d) => wanted(d.name));
      if (known) choose(known.id);
      else show?.(found, choose);
    });
    // Ciche szukanie nie trwa bez końca.
    if (wanted) setTimeout(() => { if (!chosen && !this.list) desktop!.bluetooth.pick(''); }, 60_000);
    let device: Device;
    try {
      device = await bluetooth.requestDevice({ filters: [{ services: [SERVICE] }, { namePrefix: 'FP-' }, { namePrefix: 'Roland' }], optionalServices: [SERVICE] });
    } catch (e) {
      // Zamknięcie listy to nie błąd.
      if (!chosen) return;
      throw e;
    }
    try { await this.connect(device); } catch {
      throw new Error('Nie udało się połączyć. Sprawdź, czy pianino nie jest połączone z telefonem, i spróbuj ponownie.');
    }
    if (device.name) localStorage.setItem(LAST, device.name);
  }

  private async connect(device: Device): Promise<void> {
    const server = await device.gatt.connect();
    const line = await (await server.getPrimaryService(SERVICE)).getCharacteristic(CHARACTERISTIC);
    line.addEventListener('characteristicvaluechanged', () => {
      // To samo pianino połączone też kablem przysłałoby każdą nutę dwa razy.
      const { value } = line;
      if (value && !this.wired.some(isPiano)) parseBleMidi(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), (...m) => this.handleMessage(...m));
    });
    await line.startNotifications();
    const old = this.piano;
    this.piano = device;
    this.output = line;
    if (old && old !== device) old.gatt.disconnect();
    device.addEventListener('gattserverdisconnected', () => {
      if (this.piano !== device) return;
      this.output = undefined;
      this.changed();
      const again = (): void => {
        if (this.piano !== device || this.output) return;
        this.connect(device).catch(() => setTimeout(again, AGAIN_MS));
      };
      setTimeout(again, AGAIN_MS);
    }, { once: true });
    this.changed();
  }
}
