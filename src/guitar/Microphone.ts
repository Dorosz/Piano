import { PitchListener, WINDOW, type Pluck, type Reading } from './PitchListener';
import { midiToFreq } from './strings';
import { pluckedString } from './synth';

export interface MicEvents {
  onReading?(reading: Reading, now: number): void;
  onPluck?(pluck: Pluck): void;
  /** Tekst dla użytkownika, gdy mikrofon nie działa; undefined, gdy już działa. */
  onState(problem?: string): void;
}

const EVERY_MS = 30;

/** Mikrofon działa tylko między `start` a `stop` i tylko gdy aplikacja jest na wierzchu. Niczego nie zapisuje. */
export class Microphone {
  private context?: AudioContext;
  private stream?: MediaStream;
  private frame = 0;
  private wanted = false;
  /** Rośnie przy każdym włączeniu i wyłączeniu: spóźniona zgoda nie włączy mikrofonu po wyjściu z ekranu. */
  private turn = 0;
  private mutedUntil = 0;

  constructor(private readonly events: MicEvents) {}

  start(): void {
    this.wanted = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.open();
  }

  stop(): void {
    this.wanted = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.close();
  }

  /** Gra wzorzec. Na ten czas nie słuchamy, żeby aplikacja nie słyszała samej siebie. */
  playNote(midi: number): void {
    const ctx = this.context;
    if (!ctx) return;
    const seconds = 1.8;
    const samples = pluckedString(midiToFreq(midi), ctx.sampleRate, seconds);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.start();
    this.mutedUntil = performance.now() + seconds * 1000 + 250;
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.close();
    else if (this.wanted) void this.open();
  };

  private async open(): Promise<void> {
    this.close();
    const turn = this.turn;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
      // Kontekst powstaje od razu, póki trwa dotknięcie: inaczej iOS zostawiłby go wstrzymanego.
      const context = new AudioContext();
      this.context = context;
      void context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        // Te filtry są zrobione pod mowę i niszczą dźwięk gitary.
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
      this.run(context, stream);
      console.log('PianoTrainer: mikrofon gotowy', context.sampleRate);
      this.events.onState();
    } catch (e) {
      if (turn !== this.turn) return;
      this.close();
      const name = e instanceof Error ? e.name : '';
      console.error('PianoTrainer: mikrofon błąd', name);
      this.events.onState(
        name === 'NotAllowedError' ? 'Aplikacja nie ma zgody na mikrofon. Włącz ją w ustawieniach telefonu, w uprawnieniach tej aplikacji.'
          : name === 'NotFoundError' ? 'Nie znajduję mikrofonu.'
            : 'Nie udało się włączyć mikrofonu. Zamknij inne aplikacje, które go używają, i spróbuj ponownie.');
    }
  }

  private run(context: AudioContext, stream: MediaStream): void {
    const analyser = context.createAnalyser();
    analyser.fftSize = WINDOW;
    const mute = context.createGain();
    mute.gain.value = 0;
    context.createMediaStreamSource(stream).connect(analyser);
    // Safari liczy tylko węzły połączone z wyjściem.
    analyser.connect(mute).connect(context.destination);
    const listener = new PitchListener(context.sampleRate);
    const samples = new Float32Array(WINDOW);
    let last = 0;
    const tick = (now: number): void => {
      this.frame = requestAnimationFrame(tick);
      if (now - last < EVERY_MS) return;
      last = now;
      if (now < this.mutedUntil) { listener.reset(); return; }
      analyser.getFloatTimeDomainData(samples);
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
    void this.context?.close();
    this.stream = undefined;
    this.context = undefined;
  }
}
