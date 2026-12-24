import { ios } from '../web';
import { BaseMidiInput, isPiano } from './MidiInput';

export class WebMidiAdapter extends BaseMidiInput {
  private access?: MIDIAccess;

  async start(): Promise<void> {
    if (!navigator.requestMIDIAccess) {
      throw new Error(ios ? 'Przeglądarki na iPhonie i iPadzie nie obsługują MIDI. Do prawdziwego pianina użyj zainstalowanej aplikacji, a tutaj włącz „Instrument na ekranie”.' : 'Ta przeglądarka nie obsługuje MIDI. Otwórz aplikację w Chrome.');
    }
    try {
      this.access = await navigator.requestMIDIAccess();
    } catch {
      throw new Error('Brak dostępu do MIDI. Zezwól na MIDI w ustawieniach strony w Chrome i odśwież.');
    }
    this.access.onstatechange = () => this.refresh();
    this.refresh();
  }

  async send(bytes: number[]): Promise<void> {
    // Syntezator Windows zagrałby na PC i udawał, że pianino działa.
    const all = [...(this.access?.outputs.values() ?? [])]
      .filter((o) => o.state === 'connected' && !/wavetable|through/i.test(o.name ?? ''));
    const pianos = all.filter((o) => isPiano(o.name ?? ''));
    const targets = pianos.length ? pianos : all;
    if (!targets.length) throw new Error('Nie widzę pianina.');
    for (const o of targets) o.send(bytes);
  }

  private refresh(): void {
    const inputs = [...this.access!.inputs.values()]
      .filter((i) => i.state === 'connected' && !/through/i.test(i.name ?? ''));
    for (const input of inputs) {
      input.onmidimessage = (e) => {
        const d = e.data;
        if (d && d.length >= 3) this.handleMessage(d[0], d[1], d[2]);
      };
    }
    this.emitDevices(inputs.map((i) => i.name ?? 'MIDI'));
  }
}
