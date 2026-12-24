import { Capacitor } from '@capacitor/core';
import { button, el } from './ui/dom';
import { ios } from './web';

/** W telefonie otwiera okno udostępniania, w przeglądarce pobiera plik. */
export async function shareFile(title: string, extension: string, mime: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const name = `${title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim() || 'Utwor'}.${extension}`;
  if (Capacitor.isNativePlatform()) {
    await (await import('./midi/NativeMidiAdapter')).shareNativeFile(name, mime, data);
    return;
  }
  if (ios) {
    const file = new File([data], name, { type: mime });
    if (navigator.canShare?.({ files: [file] })) { await shareOnIos(file); return; }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: mime }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/** Pobieranie w aplikacji z ekranu początkowego otwiera podgląd bez powrotu, więc używamy okna udostępniania. */
async function shareOnIos(file: File): Promise<void> {
  const share = async (): Promise<boolean> => {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      // Zamknięcie okna to nie błąd, a brak zgody oznacza, że od dotknięcia minęło za dużo czasu.
      return !(e instanceof Error && e.name === 'NotAllowedError');
    }
  };
  if (await share()) return;
  await new Promise<void>((done) => {
    const box = el('dialog', 'panel web-tip', el('p', 'command', 'Plik jest gotowy'));
    box.append(el('div', 'row', button('Zapisz lub wyślij', () => { void share().then(() => box.close()); }, 'primary'), button('Zamknij', () => box.close())));
    box.onclose = () => { box.remove(); done(); };
    document.body.append(box);
    box.showModal();
  });
}
