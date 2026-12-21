import { el } from './dom';

const LINES = 10;

/** Diagnostyka: log MIDI i licznik klatek. */
export class DebugPanel {
  readonly root = el('div', 'debug');
  private fps = el('div', 'fps', '– FPS');
  private log = el('pre');
  private lines: string[] = [];
  private frames = 0;
  private since = performance.now();

  constructor() {
    this.root.append(this.fps, this.log);
    this.root.hidden = true;
    const tick = (now: number): void => {
      this.frames++;
      if (now - this.since >= 1000) {
        this.fps.textContent = `${Math.round((this.frames * 1000) / (now - this.since))} FPS`;
        this.frames = 0;
        this.since = now;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  setVisible(on: boolean): void { this.root.hidden = !on; }

  add(line: string): void {
    this.lines.push(line);
    if (this.lines.length > LINES) this.lines.shift();
    if (!this.root.hidden) this.log.textContent = this.lines.join('\n');
  }
}
