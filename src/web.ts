import { Capacitor } from '@capacitor/core';
import { desktop } from './desktop';
import { button, el } from './ui/dom';

/** Zwykła przeglądarka: nic nie jest zainstalowane, więc nie ma wtyczek telefonu ani okna Windows. */
export const web = !desktop && !Capacitor.isNativePlatform();
/** iPad przedstawia się jak Mac, ale ma ekran dotykowy. */
export const ios = web && (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

const TIP = 'pianotrainer.ekranPoczatkowy';

/** To, co w zainstalowanej aplikacji robi telefon: dźwięk, niegasnący ekran, „wstecz” i praca bez internetu. */
export function startWeb(goBack: () => boolean): void {
  if (!web) return;
  unlockSound();
  keepAwake();
  backButton(goBack);
  // Tylko zbudowana strona ma listę plików do zapamiętania.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e: unknown) => console.error('PianoTrainer: praca bez internetu', e));
  }
  if (ios && !(navigator as { standalone?: boolean }).standalone && !localStorage.getItem(TIP)) homeScreenTip();
}

/** Safari wstrzymuje dźwięk do dotknięcia ekranu, a także po rozmowie telefonicznej. */
function unlockSound(): void {
  const all = new Set<AudioContext>();
  const Original = window.AudioContext;
  window.AudioContext = class extends Original {
    constructor(options?: AudioContextOptions) { super(options); all.add(this); }
  };
  const wake = (): void => {
    for (const c of all) {
      if (c.state === 'closed') all.delete(c);
      else if (c.state !== 'running') void c.resume().catch(() => { /* spróbuje przy następnym dotknięciu */ });
    }
  };
  for (const event of ['touchend', 'click', 'keydown']) document.addEventListener(event, wake, { capture: true, passive: true });
}

/** Ekran nie gaśnie, bo podczas grania na instrumencie nikt go nie dotyka. */
function keepAwake(): void {
  const { wakeLock } = navigator as { wakeLock?: WakeLock };
  if (!wakeLock) return;
  let lock: WakeLockSentinel | undefined;
  const ask = (): void => {
    if (document.hidden || (lock && !lock.released)) return;
    wakeLock.request('screen').then((l) => { lock = l; }, () => { /* np. tryb oszczędzania baterii */ });
  };
  document.addEventListener('click', ask);
  document.addEventListener('visibilitychange', ask);
}

/** „Wstecz” i przesunięcie od krawędzi wracają do menu, zamiast zamykać stronę. */
function backButton(goBack: () => boolean): void {
  // Przeglądarki pomijają wpisy dodane, zanim ktoś dotknął strony.
  document.addEventListener('click', () => { if (history.state !== 'melodie') history.pushState('melodie', ''); }, { capture: true });
  window.addEventListener('popstate', () => { if (goBack()) history.pushState('melodie', ''); });
}

function homeScreenTip(): void {
  const box = el('dialog', 'panel web-tip', el('p', 'command', 'Dodaj do ekranu początkowego'),
    el('p', '', 'W Safari dotknij „Udostępnij” (kwadrat ze strzałką), a potem „Do ekranu początkowego”. Otwieraj aplikację tą ikoną.'),
    el('p', 'muted', 'Będzie na cały ekran i bez internetu. Zrób to, zanim dodasz utwory: Safari kasuje dane stron nieużywanych przez tydzień, a ikona ma własną listę utworów.'));
  box.append(button('Rozumiem', () => { localStorage.setItem(TIP, '1'); box.close(); box.remove(); }, 'primary'));
  document.body.append(box);
  box.showModal();
}
