import { BaseMidiInput } from './MidiInput';

// Dwa rzędy klawiatury komputera: dolny to C3–C4, górny to C4–E5.
const LOWER = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM', 'Comma'];
const UPPER = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
  'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'];

const KEYS = new Map<string, number>([
  ...LOWER.map((code, i) => [code, 48 + i] as const),
  ...UPPER.map((code, i) => [code, 60 + i] as const),
]);

export class MockAdapter extends BaseMidiInput {
  async start(): Promise<void> {
    window.addEventListener('keydown', (e) => {
      const midi = KEYS.get(e.code);
      if (midi === undefined || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      this.handleMessage(0x90, midi, 80);
    });
    window.addEventListener('keyup', (e) => {
      const midi = KEYS.get(e.code);
      if (midi !== undefined) this.handleMessage(0x80, midi, 0);
    });
    this.emitDevices(['Klawiatura komputera (test)']);
  }

  async send(bytes: number[]): Promise<void> {
    console.log('MIDI out', bytes);
  }
}
