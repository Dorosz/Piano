import { Capacitor } from '@capacitor/core';
import { emulator } from '../emulator/emulator';
import { playTestChord, type MidiInput } from '../midi/MidiInput';
import { pianoSound, SOUNDS, type SoundId } from '../piano/sounds';
import { Keyboard, fitCanvas } from '../views/keyboard';
import { button, el, errorText } from './dom';

export interface PianoStatus { names: string[]; error?: string; pressed: Set<number> }

/** Pole „Pianino” w ustawieniach: stan połączenia, Bluetooth, Test MIDI, brzmienie i podgląd klawiszy. `line` to krótki stan na ekran startowy. */
export function pianoPanel(midi: MidiInput, status: PianoStatus, setSound: (id: SoundId) => Promise<void>): { root: HTMLElement; line: HTMLElement; refresh(): void } {
  const text = el('p', 'status');
  const line = el('span', 'status');
  const message = el('p', 'hint');
  const canvas = el('canvas', 'mini-keys');
  const buttons = el('div', 'row');

  const run = (action: () => Promise<void>): void => {
    message.textContent = '';
    action().catch((e: unknown) => { message.textContent = errorText(e); });
  };
  if (Capacitor.isNativePlatform() && midi.showBluetoothPairing) {
    buttons.append(button('Połącz przez Bluetooth', () => run(() => midi.showBluetoothPairing!())));
  }
  const sound = el('select');
  sound.setAttribute('aria-label', 'Brzmienie pianina');
  sound.append(...SOUNDS.map((s) => { const o = el('option', '', s.name); o.value = s.id; return o; }));
  sound.onchange = () => run(async () => {
    await setSound(sound.value as SoundId);
    // Od razu słychać, co wybrano.
    if (status.names.length) await playTestChord(midi);
    else await emulator.preview();
  });
  buttons.append(button('Test MIDI', () => run(() => playTestChord(midi))));

  const none = new Set<number>();
  const refresh = (): void => {
    text.textContent = status.error
      ?? (status.names.length ? `Połączono: ${status.names.join(', ')}` : emulator.on ? 'Grasz na ekranie, bez pianina.' : 'Nie widzę pianina. Podłącz je i włącz.');
    const connected = !status.error && status.names.length > 0;
    text.classList.toggle('ok', connected);
    line.textContent = connected ? text.textContent : emulator.on ? 'Grasz na ekranie' : 'Połącz pianino';
    line.classList.toggle('ok', connected);
    sound.value = pianoSound.id;
    if (!canvas.isConnected) return;
    const { ctx, w, h } = fitCanvas(canvas);
    new Keyboard(ctx, 21, 108, w, 0, h)
      .draw({ lit: status.pressed, pressed: none, expected: none, wrong: new Map(), timeMs: 0 });
  };
  emulator.subscribe(() => refresh());
  return { root: el('section', 'panel', el('h2', '', 'Pianino'), text, canvas, buttons, el('h2', '', 'Brzmienie'), el('div', 'row', sound), message), line, refresh };
}
