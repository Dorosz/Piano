/** Dźwięk szarpniętej struny (algorytm Karplusa–Stronga): wzorzec do strojenia i materiał do testów. */
export function pluckedString(freq: number, sampleRate: number, seconds: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const period = sampleRate / freq - 0.5;
  const whole = Math.floor(period), part = period - whole;
  // Wygładzony szum brzmi jak szarpnięcie palcem, a nie kostką.
  let soft = 0;
  for (let i = 0; i <= whole; i++) {
    soft += 0.35 * (Math.random() * 2 - 1 - soft);
    out[i] = soft;
  }
  // Bez składowej stałej: pętla by jej nie wytłumiła, a prawdziwa struna jej nie ma.
  const mean = out.subarray(0, whole + 1).reduce((a, b) => a + b, 0) / (whole + 1);
  for (let i = 0; i <= whole; i++) out[i] -= mean;
  for (let i = whole + 2; i < out.length; i++) {
    const at = (k: number): number => out[k] * (1 - part) + out[k - 1] * part;
    out[i] = 0.4985 * (at(i - whole) + at(i - whole - 1));
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.min(out.length, sampleRate * 0.05);
  for (let i = 0; i < out.length; i++) out[i] *= (0.8 / peak) * Math.min(1, (out.length - i) / fade);
  return out;
}

/** Języczek kalimby: prawie czysty ton z krótkim, nieharmonicznym brzękiem na początku. */
export function kalimbaTone(freq: number, sampleRate: number, seconds: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const slow = 2.2 + freq / 500;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate, w = 2 * Math.PI * freq * t;
    const tone = Math.sin(w) + 0.06 * Math.sin(2 * w) + 0.22 * Math.sin(5.6 * w) * Math.exp(-t * 28);
    out[i] = 0.55 * tone * Math.exp(-t * slow) * Math.min(1, t * 700) * Math.min(1, (seconds - t) * 25);
  }
  return out;
}
