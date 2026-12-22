import { theme } from './theme';

const S = theme.sparks;

/** Stała pula iskier. Po zapełnieniu nowe zastępują najstarsze; w pętli nie powstają obiekty. */
export class Particles {
  color: string = S.color;
  private x = new Float32Array(S.pool);
  private y = new Float32Array(S.pool);
  private vx = new Float32Array(S.pool);
  private vy = new Float32Array(S.pool);
  private age = new Float32Array(S.pool);
  private life = new Float32Array(S.pool);
  private size = new Float32Array(S.pool);
  private next = 0;
  private time = 0;

  spawn(x: number, y: number, spread: number): void {
    const i = this.next;
    this.next = (i + 1) % S.pool;
    this.x[i] = x + (Math.random() - 0.5) * spread;
    this.y[i] = y - Math.random() * 3;
    this.vx[i] = (Math.random() - 0.5) * 2 * S.launchSide;
    // Kwadrat losowej: większość iskier startuje wolno, nieliczne wylatują wysoko.
    this.vy[i] = -between(S.launchUp, Math.random() ** 2);
    this.age[i] = 0;
    this.life[i] = between(S.lifeMs, Math.random()) / 1000;
    this.size[i] = between(S.sizePx, Math.random());
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    this.time += dt;
    const t = this.time;
    const k = (2 * Math.PI) / S.swirlSizePx;
    const drag = Math.exp(-S.drag * dt);
    for (let i = 0; i < S.pool; i++) {
      if (this.age[i] >= this.life[i]) continue;
      this.age[i] += dt;
      const x = this.x[i] * k;
      const y = this.y[i] * k;
      // Pole bez źródeł (pochodne wspólnego potencjału): sąsiednie iskry skręcają razem i tworzą obłoki.
      const fx = Math.cos(y + t * 0.5) * Math.sin(x * 0.6 - t * 0.3) + 0.5 * Math.cos(y * 2.1 - x * 0.7 + t * 0.8);
      const fy = -0.6 * Math.sin(y + t * 0.5) * Math.cos(x * 0.6 - t * 0.3) + 0.17 * Math.cos(y * 2.1 - x * 0.7 + t * 0.8);
      this.vx[i] = this.vx[i] * drag + fx * S.swirl * dt;
      this.vy[i] = this.vy[i] * drag + (fy * S.swirl - S.rise * S.drag) * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = this.color;
    for (let i = 0; i < S.pool; i++) {
      const left = 1 - this.age[i] / this.life[i];
      if (!(left > 0)) continue;
      ctx.globalAlpha = Math.min(1, left * 1.4) * 0.85;
      const s = this.size[i];
      ctx.fillRect(this.x[i] - s / 2, this.y[i] - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
}

function between([min, max]: [number, number], t: number): number {
  return min + (max - min) * t;
}
