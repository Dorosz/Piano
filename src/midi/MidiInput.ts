import { Capacitor } from '@capacitor/core';
import { desktop } from '../desktop';
import { PIANO_CHANNEL } from '../piano/sounds';

export interface MidiInput {
  start(): Promise<void>;
  onNoteOn(cb: (midi: number, velocity: number) => void): void;
  onNoteOff(cb: (midi: number) => void): void;
  /** Prawy pedał: 0 puszczony, 127 wciśnięty; FP-30X przysyła też wartości pośrednie. */
  onPedal(cb: (value: number) => void): void;
  onDevicesChanged(cb: (names: string[]) => void): void;
  send(bytes: number[]): Promise<void>;
  /** Tylko w telefonie i w Windows. */
  showBluetoothPairing?(): Promise<void>;
}

/** Wspólna część adapterów: lista odbiorców i rozpoznanie note on / note off. */
export abstract class BaseMidiInput implements MidiInput {
  private noteOn: ((midi: number, velocity: number) => void)[] = [];
  private noteOff: ((midi: number) => void)[] = [];
  private pedal: ((value: number) => void)[] = [];
  private devices: ((names: string[]) => void)[] = [];

  abstract start(): Promise<void>;
  abstract send(bytes: number[]): Promise<void>;

  onNoteOn(cb: (midi: number, velocity: number) => void): void { this.noteOn.push(cb); }
  onNoteOff(cb: (midi: number) => void): void { this.noteOff.push(cb); }
  onPedal(cb: (value: number) => void): void { this.pedal.push(cb); }
  onDevicesChanged(cb: (names: string[]) => void): void { this.devices.push(cb); }

  protected emitDevices(names: string[]): void {
    for (const cb of this.devices) cb(names);
  }

  protected handleMessage(status: number, data1: number, data2: number): void {
    const kind = status & 0xf0;
    if (kind === 0x90 && data2 > 0) {
      for (const cb of this.noteOn) cb(data1, data2);
    } else if (kind === 0x80 || kind === 0x90) {
      // Note on z siłą 0 oznacza note off.
      for (const cb of this.noteOff) cb(data1);
    } else if (kind === 0xb0 && data1 === 64) {
      for (const cb of this.pedal) cb(data2);
    }
  }
}

export const isPiano = (name: string): boolean => /FP-?\d|roland/i.test(name);

export async function createMidiInput(): Promise<MidiInput> {
  if (new URLSearchParams(location.search).has('mock')) {
    return new (await import('./MockAdapter')).MockAdapter();
  }
  if (Capacitor.isNativePlatform()) {
    return new (await import('./NativeMidiAdapter')).NativeMidiAdapter();
  }
  if (desktop) return new (await import('./DesktopMidiAdapter')).DesktopMidiAdapter();
  return new (await import('./WebMidiAdapter')).WebMidiAdapter();
}

/** Gra na pianinie akord C-dur i puszcza go po sekundzie. */
export async function playTestChord(midi: MidiInput): Promise<void> {
  const chord = [60, 64, 67];
  for (const n of chord) await midi.send([0x90 | PIANO_CHANNEL, n, 80]);
  await new Promise((r) => setTimeout(r, 1000));
  for (const n of chord) await midi.send([0x80 | PIANO_CHANNEL, n, 0]);
}
