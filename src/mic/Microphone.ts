import { emulator, setAudioSession } from '../emulator/emulator';
import { PitchListener, WINDOW, type Pluck, type Reading } from './PitchListener';
import { desktop } from '../desktop';
import { web } from '../web';
import { Boost } from './boost';

export interface MicEvents {
  onReading?(reading: Reading, now: number): void;
  onPluck?(pluck: Pluck): void;
  /** Surowe próbki dla ekranów, które rozpoznają dźwięki po swojemu. */
  onSamples?(samples: Float32Array, sampleRate: number, now: number): void;
  /** Tekst dla użytkownika, gdy mikrofon nie działa; undefined, gdy już działa. */
  onState(problem?: string): void;
}

const EVERY_MS = 30;
/** Po tylu ms samych zer mówimy, że telefon nie podaje dźwięku. */
const SILENT_MS = 3000;
const SILENT = desktop ? 'Mikrofon milczy. Sprawdź w ustawieniach dźwięku Windows, czy wybrany jest właściwy mikrofon i czy nie jest wyciszony.'
  : 'Mikrofon milczy. Sprawdź, czy telefon nie ma wyłączonego dostępu do mikrofonu, i zamknij inne aplikacje, które go używają.';

/**
 * Mikrofon działa tylko między `start` a `stop` i tylko gdy aplikacja jest na wierzchu. Niczego nie zapisuje.
 * Gdy włączony jest instrument na ekranie, słucha jego zamiast mikrofonu i nie prosi o zgodę.
 */
export class Microphone {
  private context?: AudioContext;
  /** Kontekst mikrofonu, zanim przejmie go `run`. */
  private opening?: AudioContext;
  private stream?: MediaStream;
  private frame = 0;
  private wanted = false;
  /** Rośnie przy każdym włączeniu i wyłączeniu: spóźniona zgoda nie włączy mikrofonu po wyjściu z ekranu. */
  private turn = 0;
  private mutedUntil = 0;
  private playing?: AudioBufferSourceNode;
  private unplug: () => void = () => {};
  private unsubscribe: () => void = () => {};

  constructor(private readonly events: MicEvents, private readonly maxFreq?: number) {}

  start(): void {
    this.wanted = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe();
    this.unsubscribe = emulator.subscribe(() => { if (!document.hidden) void this.open(); });
    void this.open();
  }

  stop(): void {
    this.wanted = false;
    this.unsubscribe();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.close();
  }

  /** Gra wzorzec. Na ten czas nie słuchamy, żeby aplikacja nie słyszała samej siebie. */
  play(render: (sampleRate: number) => Float32Array<ArrayBuffer>): void {
    const ctx = this.context;
    if (!ctx) return;
    this.silence();
    const samples = render(ctx.sampleRate);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.start();
    this.playing = node;
    this.mutedUntil = performance.now() + (samples.length / ctx.sampleRate) * 1000 + 250;
  }

  /** Przerywa wzorzec i od razu znowu słucha. */
  silence(): void {
    this.playing?.stop();
    this.playing = undefined;
    this.mutedUntil = 0;
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.close();
    else if (this.wanted) void this.open();
  };

  private async open(): Promise<void> {
    this.close();
    const turn = this.turn;
    if (emulator.on) {
      const { context, node } = emulator.source();
      this.context = context;
      // Ekrany spodziewają się odpowiedzi dopiero po powrocie ze `start`.
      await Promise.resolve();
      if (turn !== this.turn) return;
      this.run(context, node, false);
      this.events.onState();
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
      setAudioSession('auto');
      // Kontekst powstaje od razu, póki trwa dotknięcie: inaczej iOS zostawiłby go wstrzymanego.
      const context = new AudioContext();
      this.context = this.opening = context;
      void context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        // Te filtry są zrobione pod mowę i niszczą dźwięk instrumentów.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (turn !== this.turn) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      this.stream = stream;
      await context.resume();
      if (turn !== this.turn) return;
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (turn !== this.turn) return;
        this.close();
        this.events.onState('Mikrofon się wyłączył. Wróć do menu i wejdź tu ponownie.');
      });
      this.opening = undefined;
      this.run(context, context.createMediaStreamSource(stream), true);
      console.log('PianoTrainer: mikrofon gotowy', context.sampleRate);
      this.events.onState();
    } catch (e) {
      if (turn !== this.turn) return;
      this.close();
      const name = e instanceof Error ? e.name : '';
      console.error('PianoTrainer: mikrofon błąd', name);
      this.events.onState(
        name === 'NotAllowedError' ? desktop ? 'Windows blokuje mikrofon. Otwórz Ustawienia, Prywatność i zabezpieczenia, Mikrofon i zezwól aplikacjom klasycznym.'
          : web ? 'Strona nie ma zgody na mikrofon. Dotknij ikony przy adresie strony i zezwól na mikrofon. Na iPhonie możesz też sprawdzić Ustawienia, Aplikacje, Safari, Mikrofon.'
          : 'Aplikacja nie ma zgody na mikrofon. Włącz ją w ustawieniach telefonu, w uprawnieniach tej aplikacji.'
          : name === 'NotSupportedError' && !window.isSecureContext ? 'Przeglądarka blokuje mikrofon na tej stronie. Otwórz ją pod adresem zaczynającym się od https.'
          : name === 'NotFoundError' ? 'Nie znajduję mikrofonu.'
            : 'Nie udało się włączyć mikrofonu. Zamknij inne aplikacje, które go używają, i spróbuj ponownie.');
    }
  }

  private run(context: AudioContext, source: AudioNode, ownContext: boolean): void {
    const analyser = context.createAnalyser();
    analyser.fftSize = WINDOW;
    const mute = context.createGain();
    mute.gain.value = 0;
    // Progi rozpoznawania są stałe, a telefony słyszą z bardzo różną siłą, więc cichy mikrofon wzmacniamy.
    const gain = context.createGain(), raw = context.createAnalyser(), boost = new Boost();
    raw.fftSize = 2048;
    source.connect(raw);
    source.connect(gain).connect(analyser);
    // Safari liczy tylko węzły połączone z wyjściem.
    analyser.connect(mute).connect(context.destination);
    raw.connect(mute);
    this.unplug = () => {
      source.disconnect(raw);
      source.disconnect(gain);
      mute.disconnect();
      if (ownContext) void context.close();
    };
    const listener = new PitchListener(context.sampleRate, this.maxFreq);
    const samples = new Float32Array(WINDOW);
    const quiet = new Float32Array(raw.fftSize);
    const opened = performance.now();
    let last = 0, warned = false;
    const tick = (now: number): void => {
      this.frame = requestAnimationFrame(tick);
      if (now - last < EVERY_MS) return;
      last = now;
      if (ownContext) {
        raw.getFloatTimeDomainData(quiet);
        gain.gain.value = boost.process(quiet);
        if (!boost.heard && !warned && now - opened > SILENT_MS) {
          warned = true;
          console.error('PianoTrainer: mikrofon podaje samą ciszę');
          this.events.onState(SILENT);
        } else if (boost.heard && warned) {
          warned = false;
          this.events.onState();
        }
      }
      if (now < this.mutedUntil) { listener.reset(); return; }
      analyser.getFloatTimeDomainData(samples);
      this.events.onSamples?.(samples, context.sampleRate, now);
      const { reading, pluck } = listener.process(samples, now);
      this.events.onReading?.(reading, now);
      if (pluck) this.events.onPluck?.(pluck);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private close(): void {
    this.turn++;
    cancelAnimationFrame(this.frame);
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.playing?.stop();
    this.unplug();
    this.unplug = () => {};
    void this.opening?.close();
    this.opening = undefined;
    this.stream = undefined;
    this.context = undefined;
    this.playing = undefined;
  }
}
