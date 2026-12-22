/** Brzmienia pianina: próbki w telefonie i odpowiedniki w FP-30X. */
export type SoundId = 'grand' | 'mellow' | 'bright' | 'upright' | 'ragtime' | 'electric' | 'fm' | 'harpsichord';

interface Sound {
  id: SoundId;
  name: string;
  /** Bank MSB, bank LSB i numer programu (od 1) z tabeli „Tone List” w „FP-30X MIDI Implementation”. */
  roland: [msb: number, lsb: number, program: number];
  /** Folder z próbkami w `public/sounds`. */
  samples: string;
  /** Głośność wyrównana do fortepianu. */
  level?: number;
  /** Rozstrojenie drugiej struny w centach, jak w starym pianinie z saloonu. */
  detune?: number;
  filters?: { type: BiquadFilterType; frequency: number; gain?: number; Q?: number }[];
}

export const SOUNDS: Sound[] = [
  { id: 'grand', name: 'Fortepian koncertowy', roland: [0, 68, 1], samples: 'grand' },
  { id: 'mellow', name: 'Fortepian miękki', roland: [4, 64, 1], samples: 'grand', filters: [{ type: 'lowpass', frequency: 1500, Q: 0.4 }] },
  { id: 'bright', name: 'Fortepian jasny', roland: [8, 66, 2], samples: 'bright', filters: [{ type: 'highshelf', frequency: 2500, gain: 5 }] },
  // Wolnych próbek pianina nie ma, więc fortepian traci bas i dostaje „drewniany” środek.
  { id: 'upright', name: 'Pianino', roland: [16, 64, 1], samples: 'grand', filters: [
    { type: 'lowshelf', frequency: 200, gain: -7 }, { type: 'peaking', frequency: 850, gain: 6, Q: 1 }, { type: 'highshelf', frequency: 4000, gain: -8 }] },
  { id: 'ragtime', name: 'Pianino ragtime', roland: [0, 64, 4], samples: 'bright', detune: 14 },
  { id: 'electric', name: 'Pianino elektryczne', roland: [8, 71, 5], samples: 'electric', level: 0.4 },
  { id: 'fm', name: 'Elektryczne z lat 80.', roland: [0, 68, 6], samples: 'fm', level: 0.6 },
  { id: 'harpsichord', name: 'Klawesyn', roland: [0, 67, 7], samples: 'harpsichord', level: 0.7 },
];
const find = (id: SoundId): Sound => SOUNDS.find((s) => s.id === id) ?? SOUNDS[0];

/** FP-30X gra wybranym brzmieniem tylko na kanale 4; na pozostałych słychać zapasowe brzmienia GM2. */
export const PIANO_CHANNEL = 3;

/** Komunikaty, które przełączają brzmienie w pianinie. */
export function rolandTone(id: SoundId): number[][] {
  const [msb, lsb, program] = find(id).roland;
  return [[0xb0 | PIANO_CHANNEL, 0, msb], [0xb0 | PIANO_CHANNEL, 32, lsb], [0xc0 | PIANO_CHANNEL, program - 1]];
}

interface Sample { midi: number; buffer: AudioBuffer; start: number }
const loaded = new Map<string, Sample[]>();
const loading = new Map<string, Promise<void>>();

async function load(folder: string): Promise<void> {
  // Taki kontekst dekoduje bez dotknięcia ekranu.
  const context = new OfflineAudioContext(1, 1, 44100);
  const step = folder === 'grand' ? 3 : 4, notes: number[] = [];
  for (let m = 21; m <= 108; m += step) notes.push(m);
  loaded.set(folder, await Promise.all(notes.map(async (midi) => {
    const buffer = await context.decodeAudioData(await (await fetch(`sounds/${folder}/${midi}.mp3`)).arrayBuffer());
    // MP3 zaczyna się krótką ciszą, której nie każda przeglądarka się pozbywa.
    const data = buffer.getChannelData(0), first = data.findIndex((v) => Math.abs(v) > 0.003);
    return { midi, buffer, start: Math.max(0, first / buffer.sampleRate - 0.001) };
  })));
}

/** Brzmienie wybranej osoby. Ustawia je `main.ts`. */
export const pianoSound = {
  id: 'grand' as SoundId,
  get level(): number { return find(this.id).level ?? 1; },
  /** Wczytuje próbki. Bez nich gra prosty ton, więc błąd niczego nie blokuje. */
  ready(): Promise<void> {
    const { samples } = find(this.id);
    let wait = loading.get(samples);
    if (!wait) {
      wait = load(samples).catch((e: unknown) => { loading.delete(samples); console.error('PianoTrainer: brzmienie', e); });
      loading.set(samples, wait);
    }
    return wait;
  },
  /** @returns źródła dźwięku gotowe do startu; undefined, gdy próbki się jeszcze wczytują */
  sources(context: BaseAudioContext, midi: number): { node: AudioBufferSourceNode; start: number }[] | undefined {
    const { samples, detune } = find(this.id);
    const all = loaded.get(samples);
    if (!all) return undefined;
    const best = all.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    return (detune ? [-detune / 2, detune / 2] : [0]).map((cents) => {
      const node = context.createBufferSource();
      node.buffer = best.buffer;
      node.playbackRate.value = 2 ** ((midi - best.midi + cents / 100) / 12);
      return { node, start: best.start };
    });
  },
  /** Barwa: filtry przed wyjściem. @returns wejście, do którego podłącza się dźwięki */
  filter(context: BaseAudioContext, to: AudioNode): AudioNode {
    return [...(find(this.id).filters ?? [])].reverse().reduce<AudioNode>((next, f) => {
      const node = context.createBiquadFilter();
      node.type = f.type;
      node.frequency.value = f.frequency;
      if (f.gain !== undefined) node.gain.value = f.gain;
      if (f.Q !== undefined) node.Q.value = f.Q;
      node.connect(next);
      return node;
    }, to);
  },
};
