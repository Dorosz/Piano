/** Dłuższych nagrań program i tak nie zamieni wygodnie na nuty. */
const LIMIT_S = 15 * 60;

/** Przycisk, który nagrywa dźwięk grany w innej karcie przeglądarki, np. lekcję wideo. Nagranie zostaje w pamięci tej strony. */
export function captureButton(button: HTMLButtonElement, say: (text: string, error?: boolean) => void, open: (file: File) => void): void {
  const label = button.textContent!;
  let finish: (() => void) | undefined;
  button.addEventListener('click', () => {
    if (finish) finish();
    else void record().catch((e: unknown) => {
      // Zamknięcie okna wyboru to nie błąd.
      if (e instanceof Error && e.name === 'NotAllowedError') say('');
      else say(e instanceof Error ? e.message : String(e), true);
    });
  });

  async function record(): Promise<void> {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Ta przeglądarka nie umie nagrać dźwięku z karty. Otwórz ten plik w Chrome lub Edge na komputerze.');
    say('Wybierz kartę z nagraniem i zostaw włączone udostępnianie dźwięku karty.');
    // Obraz jest potrzebny tylko po to, żeby przeglądarka pokazała listę kart. Nie nagrywamy go.
    const options = { video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include' };
    const stream = await navigator.mediaDevices.getDisplayMedia(options);
    const end = (): void => stream.getTracks().forEach((t) => t.stop());
    const [sound] = stream.getAudioTracks();
    if (!sound) { end(); throw new Error('Przeglądarka nie udostępniła dźwięku. Spróbuj ponownie: wybierz kartę i włącz pod listą udostępnianie dźwięku.'); }
    const recorder = new MediaRecorder(new MediaStream([sound]), { audioBitsPerSecond: 192_000 });
    const parts: Blob[] = [];
    const began = performance.now();
    const timer = setInterval(() => {
      const s = Math.floor((performance.now() - began) / 1000);
      say(`Nagrywam: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Włącz odtwarzanie w tamtej karcie, a na końcu wróć tu i zakończ.`);
      if (s >= LIMIT_S) finish?.();
    }, 500);
    finish = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    // Pasek przeglądarki też ma przycisk kończący udostępnianie.
    sound.addEventListener('ended', () => finish?.());
    recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    recorder.onstop = () => {
      finish = undefined;
      clearInterval(timer);
      end();
      button.textContent = label;
      button.classList.remove('main');
      open(new File(parts, 'Nagranie.webm', { type: recorder.mimeType }));
    };
    recorder.start(1000);
    button.textContent = '■ Zakończ nagrywanie';
    button.classList.add('main');
  }
}
