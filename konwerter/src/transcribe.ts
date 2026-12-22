import { noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
import weightsUrl from '@spotify/basic-pitch/model/group1-shard1of1.bin?inline';
import modelJson from '@spotify/basic-pitch/model/model.json';
import * as tf from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import plainUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?inline';
import simdUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?inline';

/** Dźwięk usłyszany w nagraniu. Czas w sekundach od początku wybranego fragmentu. */
export interface Heard { id: string; time: number; duration: number; midi: number; loudness: number }
export interface Activity { frames: number[][]; onsets: number[][] }

export const SAMPLE_RATE = 22050;
// Wymiary okna modelu Basic Pitch.
const HOP = 256;
const WINDOW = SAMPLE_RATE * 2 - HOP;
const OVERLAP_FRAMES = 30;
const STEP = WINDOW - OVERLAP_FRAMES * HOP;

let model: Promise<tf.GraphModel> | undefined;

function loadModel(): Promise<tf.GraphModel> {
  model ??= (async () => {
    // Procesor zamiast karty graficznej: działa tak samo szybko i tak samo dokładnie na każdym komputerze.
    // Wariant wielowątkowy nie uruchamia się z pliku na dysku, więc zastępuje go jednowątkowy.
    setWasmPaths({
      'tfjs-backend-wasm.wasm': plainUrl, 'tfjs-backend-wasm-simd.wasm': simdUrl, 'tfjs-backend-wasm-threaded-simd.wasm': simdUrl,
    });
    if (!await tf.setBackend('wasm')) await tf.setBackend('webgl');
    await tf.ready();
    const weightData = Uint8Array.from(atob(weightsUrl.slice(weightsUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
    const json = modelJson as unknown as tf.io.ModelJSON;
    return tf.loadGraphModel(tf.io.fromMemory({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest.flatMap((g) => g.weights),
      weightData,
    }));
  })();
  return model;
}

/** Uruchamia sieć Basic Pitch (Spotify, Apache-2.0) na nagraniu mono 22 050 Hz. */
export async function listen(samples: Float32Array, onProgress: (part: number) => void): Promise<Activity> {
  const net = await loadModel();
  const padded = new Float32Array(samples.length + (OVERLAP_FRAMES / 2) * HOP);
  padded.set(samples, (OVERLAP_FRAMES / 2) * HOP);
  const total = Math.floor((samples.length * Math.floor(SAMPLE_RATE / HOP)) / SAMPLE_RATE);
  const result: Activity = { frames: [], onsets: [] };
  const windows = Math.ceil(padded.length / STEP);
  for (let i = 0; i < windows && result.frames.length < total; i++) {
    onProgress(i / windows);
    const input = new Float32Array(WINDOW);
    input.set(padded.subarray(i * STEP, i * STEP + WINDOW));
    const outputs = tf.tidy(() => {
      const out = net.execute(tf.tensor3d(input, [1, WINDOW, 1]), ['Identity_1', 'Identity_2']) as tf.Tensor3D[];
      // Brzegi okien są niepewne, więc sąsiednie okna zachodzą na siebie i odcinamy zakładkę.
      return out.map((o) => o.squeeze<tf.Tensor2D>([0]).slice([OVERLAP_FRAMES / 2, 0], [o.shape[1] - OVERLAP_FRAMES, -1]));
    });
    result.frames.push(...await outputs[0].array());
    result.onsets.push(...await outputs[1].array());
    tf.dispose(outputs);
  }
  result.frames.length = result.onsets.length = Math.min(total, result.frames.length);
  onProgress(1);
  return result;
}

/** @param sensitivity 0 (tylko pewne nuty) – 1 (także ciche i niepewne) */
export function toNotes({ frames, onsets }: Activity, sensitivity: number): Heard[] {
  if (!frames.length) return [];
  const copy = (a: number[][]): number[][] => a.map((row) => row.slice());
  const events = outputToNotesPoly(copy(frames), copy(onsets), 0.75 - 0.5 * sensitivity, 0.4 - 0.2 * sensitivity, 8, true, null, null, false);
  const times = noteFramesToTime(events);
  const quietest = 0.5 - 0.3 * sensitivity;
  const notes = times
    .map((n, i) => ({
      id: `${n.pitchMidi}@${events[i].startFrame}`,
      time: n.startTimeSeconds, duration: n.durationSeconds, midi: n.pitchMidi, loudness: n.amplitude,
    }))
    .filter((n) => n.loudness >= quietest && n.midi >= 21 && n.midi <= 108)
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
  return notes.filter((n) => !notes.some((low) => isEcho(n, low)));
}

/** Alikwot niższej nuty: cichszy dźwięk oktawę lub więcej wyżej, zagrany w tej samej chwili. */
function isEcho(n: Heard, low: Heard): boolean {
  return [12, 19, 24, 28, 31].includes(n.midi - low.midi) && Math.abs(n.time - low.time) < 0.04
    && n.loudness < low.loudness * 0.65;
}
