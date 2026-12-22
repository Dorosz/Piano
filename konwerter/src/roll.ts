import type { Arrangement, Placed } from '../../src/notation/arrange';

const SLOT = 13;
const ROW = 9;
const KEYS = 46;
const TOP = 22;
const COLORS = { R: '#4fd1c5', L: '#7aa2f7', bar: '#4a5568', beat: '#232b38', black: '#141a23', white: '#1a212c', text: '#a0aec0', cursor: '#f6e05e' };
const NAMES = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];

/** Podgląd nut: czas w prawo, wysokość w górę. Kliknięcie nuty zwraca ją przez `onPick`. */
export class Roll {
  private readonly canvas = document.createElement('canvas');
  private readonly cursor = document.createElement('div');
  private low = 48;
  private high = 84;
  private notes: Placed[] = [];

  constructor(private readonly box: HTMLElement, onPick: (n: Placed) => void) {
    this.cursor.className = 'cursor';
    box.append(this.canvas, this.cursor);
    this.canvas.addEventListener('click', (e) => {
      const n = this.at(e);
      if (n) onPick(n);
    });
    this.canvas.addEventListener('mousemove', (e) => {
      const n = this.at(e);
      this.canvas.style.cursor = n ? 'pointer' : 'default';
      this.canvas.title = n ? `${NAMES[n.midi % 12]}${Math.floor(n.midi / 12) - 1} – kliknij, aby usunąć` : '';
    });
  }

  show(a: Arrangement): void {
    this.notes = a.notes;
    const midis = a.notes.map((n) => n.midi);
    this.low = Math.min(55, ...midis) - 2;
    this.high = Math.max(76, ...midis) + 2;
    const bar = a.meter * 4;
    const slots = Math.ceil(Math.max(bar, ...a.notes.map((n) => n.slot + n.length)) / bar) * bar;
    const width = KEYS + slots * SLOT + 1, height = TOP + (this.high - this.low + 1) * ROW;
    // Przeglądarka nie narysuje płótna szerszego niż ok. 32 000 pikseli.
    const ratio = Math.min(window.devicePixelRatio || 1, 32000 / width);
    this.canvas.width = Math.floor(width * ratio);
    this.canvas.height = Math.floor(height * ratio);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.cursor.style.height = `${height}px`;
    const g = this.canvas.getContext('2d')!;
    g.scale(ratio, ratio);
    g.font = '11px system-ui, sans-serif';
    g.textBaseline = 'middle';
    for (let m = this.low; m <= this.high; m++) {
      g.fillStyle = [1, 3, 6, 8, 10].includes(m % 12) ? COLORS.black : COLORS.white;
      g.fillRect(KEYS, this.y(m), width, ROW - 0.5);
      if (m % 12 === 0) { g.fillStyle = COLORS.text; g.fillText(`C${m / 12 - 1}`, 18, this.y(m) + ROW / 2); }
    }
    for (let s = 0; s <= slots; s += 4) {
      g.fillStyle = s % bar ? COLORS.beat : COLORS.bar;
      g.fillRect(KEYS + s * SLOT, s % bar ? TOP : 0, 1, height);
      if (s % bar === 0 && s < slots) { g.fillStyle = COLORS.text; g.fillText(String(s / bar + 1), KEYS + s * SLOT + 5, 11); }
    }
    for (const n of a.notes) {
      g.fillStyle = COLORS[n.hand];
      g.beginPath();
      g.roundRect(KEYS + n.slot * SLOT + 1, this.y(n.midi), n.length * SLOT - 2, ROW - 1, 3);
      g.fill();
    }
  }

  moveCursor(slot?: number): void {
    this.cursor.hidden = slot === undefined;
    if (slot === undefined) return;
    const x = KEYS + slot * SLOT;
    this.cursor.style.transform = `translateX(${x}px)`;
    const { scrollLeft, clientWidth } = this.box;
    if (x < scrollLeft || x > scrollLeft + clientWidth * 0.85) this.box.scrollLeft = x - clientWidth * 0.15;
  }

  /** Miejsce (w szesnastkach), od którego widać podgląd. */
  get visibleSlot(): number {
    return this.box.scrollLeft / SLOT;
  }

  private y(midi: number): number {
    return TOP + (this.high - midi) * ROW;
  }

  private at(e: MouseEvent): Placed | undefined {
    const slot = (e.offsetX - KEYS) / SLOT, midi = this.high - Math.floor((e.offsetY - TOP) / ROW);
    return this.notes.find((n) => n.midi === midi && slot >= n.slot && slot < n.slot + n.length);
  }
}
