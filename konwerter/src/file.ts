/** Zapisuje MusicXML w folderze Pobrane i zwraca nazwę pliku. */
export function saveFile(title: string, xml: string): string {
  const name = `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Utwor'}.musicxml`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return name;
}

/** Upuszczenie pliku w dowolnym miejscu okna, gdy widoczna jest zakładka `tab`. */
export function dropFiles(tab: HTMLElement, box: HTMLElement, open: (file: File) => void): void {
  window.addEventListener('dragover', (e) => { e.preventDefault(); if (!tab.hidden) box.classList.add('over'); });
  window.addEventListener('dragleave', () => box.classList.remove('over'));
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('over');
    const file = e.dataTransfer?.files[0];
    if (file && !tab.hidden) open(file);
  });
}
