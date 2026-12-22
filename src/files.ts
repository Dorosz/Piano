import { Capacitor } from '@capacitor/core';

/** W telefonie otwiera okno udostępniania, w przeglądarce pobiera plik. */
export async function shareFile(title: string, extension: string, mime: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const name = `${title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim() || 'Utwor'}.${extension}`;
  if (Capacitor.isNativePlatform()) {
    await (await import('./midi/NativeMidiAdapter')).shareNativeFile(name, mime, data);
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: mime }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
