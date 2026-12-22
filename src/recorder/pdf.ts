import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

// A4 przy 200 punktach na cal: ostry druk, a strona mieści się w limicie płótna na iPhonie.
const WIDTH = 1654;
const HEIGHT = 2339;

/** Nuty na kartkach A4. Rysuje je OSMD, a PDF zawiera obrazy stron, więc wygląda wszędzie tak samo. */
export async function toPdf(xml: string): Promise<Uint8Array<ArrayBuffer>> {
  const paper = document.createElement('div');
  paper.style.cssText = `position:fixed;top:0;left:-9999px;width:${WIDTH}px;background:#fff`;
  document.body.append(paper);
  const osmd = new OpenSheetMusicDisplay(paper, {
    backend: 'canvas', autoResize: false, pageFormat: 'A4_P', pageBackgroundColor: '#FFFFFF',
    drawTitle: true, drawComposer: true, drawSubtitle: false, drawPartNames: false, drawPartAbbreviations: false,
  });
  try {
    await osmd.load(xml);
    osmd.Zoom = 1.75;
    osmd.render();
    const pages: Uint8Array[] = [];
    for (const canvas of paper.querySelectorAll('canvas')) {
      const page = document.createElement('canvas');
      page.width = WIDTH;
      page.height = HEIGHT;
      const g = page.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, WIDTH, HEIGHT);
      g.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
      const blob = await new Promise<Blob | null>((resolve) => page.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error('Nie udało się przygotować strony do druku.');
      pages.push(new Uint8Array(await blob.arrayBuffer()));
      // iOS ma mało pamięci na płótna, więc zwalniamy je od razu.
      page.width = page.height = 0;
    }
    return buildPdf(pages);
  } finally {
    osmd.clear();
    paper.remove();
  }
}

/** Najprostszy PDF: jeden obraz JPEG na stronę. */
function buildPdf(pages: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (data: string | Uint8Array): void => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (dict: string, stream?: Uint8Array): void => {
    offsets.push(size);
    put(`${offsets.length} 0 obj\n${dict}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((jpeg, i) => {
    const id = 3 + i * 3;
    const draw = encoder.encode('q 595.28 0 0 841.89 0 0 cm /Im Do Q');
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${id + 1} 0 R /Resources << /XObject << /Im ${id + 2} 0 R >> >> >>`);
    object(`<< /Length ${draw.length} >>`, draw);
    object(`<< /Type /XObject /Subtype /Image /Width ${WIDTH} /Height ${HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const table = size;
  put(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
