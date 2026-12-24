import { ios } from '../web';
import { Capacitor } from '@capacitor/core';

/** Okno wyboru pliku. Zwraca undefined, gdy użytkownik nic nie wybierze. */
export async function pickFile(): Promise<{ name: string; data: Uint8Array } | undefined> {
  if (Capacitor.isNativePlatform()) return (await import('../midi/NativeMidiAdapter')).pickNativeFile();
  const input = document.createElement('input');
  input.type = 'file';
  // iPhone nie zna tych rozszerzeń i wyszarzyłby pliki.
  if (!ios) input.accept = '.musicxml,.xml,.mxl,.zip';
  const file = await new Promise<File | undefined>((resolve) => {
    input.onchange = () => resolve(input.files?.[0]);
    input.oncancel = () => resolve(undefined);
    input.click();
  });
  return file && { name: file.name, data: new Uint8Array(await file.arrayBuffer()) };
}
