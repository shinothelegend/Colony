// The landing forest, drawn on a 2D canvas: a sky, three misty tree lines, two big trees that grow
// from the ground, a meadow with swaying grass, drifting leaves, specks of light and optional rain.
// The canvas is the optical source for the glass controls (glass.ts) and is never shown directly
// unless WebGL is missing.

import { makeSprites, rng, Tree, type Sprites } from "./tree.ts";

type Leaf = { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; c: string; life: number };
type Mote = { x: number; y: number; ph: number; sp: number; r: number };
type Drop = { x: number; y: number; v: number; l: number };

export type Frame = {
  t: number; // seconds since the intro started
  clock: number; // idle clock in seconds
  scroll: number; // 0..1 through the hero
  px: number; // pointer parallax, -1..1
  py: number;
  rain: number; // 0..1
};

const GRASS = ["#2f7a3f", "#3e9b5a", "#58ad5c", "#7cc36e"];
const LEAF_COLOURS = ["#3e9b5a", "#7cc36e", "#b3df78", "#2c9c86", "#5db565"];

export class ForestScene {
  canvas: HTMLCanvasElement;
  W = 0;
  H = 0;
  dpr = 1;
  private g: CanvasRenderingContext2D;
  private sprites: Sprites;
  private ridges: HTMLCanvasElement[] = [];
  private trees: [Tree, Tree] | null = null;
  private treeBase: { x: number; y: number; s: number }[] = [];
  private blades: { x: number; h: number; c: number; ph: number; lean: number }[] = [];
  private bushes: { x: number; y: number; r: number; s: number; ph: number }[] = [];
  private leaves: Leaf[] = [];
  private motes: Mote[] = [];
  private drops: Drop[] = [];
  private glow: HTMLCanvasElement;
  private r = rng(42);
  private lastClock = 0;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.g = this.canvas.getContext("2d", { alpha: false })!;
    this.sprites = makeSprites();
    this.glow = document.createElement("canvas");
    this.glow.width = this.glow.height = 64;
    const gg = this.glow.getContext("2d")!;
    const gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(240,255,200,1)");
    gr.addColorStop(0.25, "rgba(214,240,156,0.55)");
    gr.addColorStop(1, "rgba(214,240,156,0)");
    gg.fillStyle = gr;
    gg.fillRect(0, 0, 64, 64);
  }

  /** Ground height at x, in CSS px. */
  ground(x: number) {
    const { W, H } = this;
    return H * 0.885 + Math.sin(x / W * 3.1 + 0.6) * H * 0.018 + Math.sin(x / W * 9.3) * H * 0.006;
  }

  resize(W: number, H: number, dpr: number) {
    // A hidden or collapsed stage has no size; keep the last layout until it has one again.
    if (W < 16 || H < 16) return;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    const narrow = W < 720;
    // Trees: the same seeds every time, sized to the screen.
    const th = narrow ? Math.min(H * 0.46, W * 0.8) : Math.min(H * 0.84, W * 0.38);
    this.trees = [new Tree({ seed: 11, height: th, lean: 0.06 }, this.sprites), new Tree({ seed: 29, height: th * 0.97, lean: -0.07, speed: 0.95 }, this.sprites)];
    const lx = narrow ? W * 0.04 : W * 0.075, rx = narrow ? W * 0.96 : W * 0.925;
    this.treeBase = [
      { x: lx, y: this.ground(lx) + 6, s: 1 },
      { x: rx, y: this.ground(rx) + 6, s: 1 },
    ];
    this.buildRidges();
    // Grass along the meadow's edge.
    const r = rng(5);
    this.blades = [];
    const n = Math.round(W / (narrow ? 5 : 4));
    for (let i = 0; i < n; i++) this.blades.push({ x: (i + r()) * (W / n) - 4, h: 7 + r() * 20, c: Math.floor(r() * GRASS.length), ph: r() * 6.28, lean: (r() - 0.5) * 0.5 });
    this.bushes = [];
    for (const b of this.treeBase) {
      for (let i = 0; i < 5; i++) {
        const x = b.x + (r() - 0.5) * th * 0.5;
        this.bushes.push({ x, y: this.ground(x) + 4, r: th * (0.03 + r() * 0.03), s: this.sprites.byPalette[r() < 0.5 ? "leaf" : "fern"][Math.floor(r() * 3)], ph: r() * 6 });
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = W * (0.3 + r() * 0.4);
      this.bushes.push({ x, y: this.ground(x) + 5, r: th * (0.02 + r() * 0.02), s: this.sprites.byPalette.fern[Math.floor(r() * 3)], ph: r() * 6 });
    }
    this.motes = Array.from({ length: narrow ? 16 : 30 }, () => ({ x: r() * W, y: H * (0.25 + r() * 0.6), ph: r() * 6.28, sp: 0.4 + r() * 0.8, r: 6 + r() * 10 }));
    this.leaves = [];
    this.drops = Array.from({ length: narrow ? 90 : 180 }, () => ({ x: r() * W * 1.2, y: r() * H, v: 900 + r() * 500, l: 12 + r() * 16 }));
  }

  /** Three tree lines in fading greens, each a silhouette of round and pointed crowns on a hill. */
  private buildRidges() {
    const { W, H, dpr } = this;
    const layers = [
      { y: 0.6, amp: 0.035, tree: 0.07, col: "#c9e6bc", seed: 1, pointy: 0.6 },
      { y: 0.68, amp: 0.03, tree: 0.085, col: "#a3d496", seed: 2, pointy: 0.45 },
      { y: 0.76, amp: 0.025, tree: 0.1, col: "#78bb72", seed: 3, pointy: 0.3 },
    ];
    this.ridges = layers.map((L) => {
      const c = document.createElement("canvas");
      const extra = 0.12;
      c.width = Math.round(W * (1 + extra) * dpr);
      c.height = Math.round(H * dpr);
      const g = c.getContext("2d")!;
      g.scale(dpr, dpr);
      const r = rng(L.seed * 97);
      const w = W * (1 + extra);
      const base = (x: number) => H * L.y + Math.sin(x / w * 5 + L.seed) * H * L.amp + Math.sin(x / w * 13 + L.seed * 2) * H * L.amp * 0.4;
      g.fillStyle = L.col;
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, base(x));
      g.lineTo(w, H);
      g.closePath();
      g.fill();
      let x = -20;
      while (x < w + 20) {
        const th = H * L.tree * (0.55 + r() * 0.7);
        const y = base(x) + 4;
        if (r() < L.pointy) {
          const tw = th * 0.34;
          g.beginPath();
          g.moveTo(x - tw, y);
          for (let k = 0; k < 3; k++) {
            const yy = y - th * (k + 1) / 3.2;
            g.lineTo(x - tw * (1 - k * 0.28), yy + th * 0.12);
            g.lineTo(x, yy - th * 0.1);
            g.lineTo(x + tw * (1 - k * 0.28), yy + th * 0.12);
          }
          g.lineTo(x + tw, y);
          g.closePath();
          g.fill();
          g.fillRect(x - tw, y - th * 0.12, tw * 2, th * 0.12 + 6);
        } else {
          const cr = th * 0.42;
          g.beginPath();
          g.arc(x, y - th + cr, cr, 0, Math.PI * 2);
          g.arc(x - cr * 0.6, y - th * 0.55 + cr * 0.4, cr * 0.75, 0, Math.PI * 2);
          g.arc(x + cr * 0.6, y - th * 0.55 + cr * 0.4, cr * 0.8, 0, Math.PI * 2);
          g.fill();
          // A skirt under the crowns, so neighbouring trees meet the hill without gaps.
          g.fillRect(x - cr * 1.25, y - th * 0.3, cr * 2.5, th * 0.3 + 6);
        }
        x += Math.max(6, th * (0.35 + r() * 0.45));
      }
      // Mist settles at the foot of each line.
      const m = g.createLinearGradient(0, base(w / 2) - H * 0.02, 0, H);
      m.addColorStop(0, "rgba(236,248,230,0)");
      m.addColorStop(0.35, "rgba(236,248,230,0.55)");
      m.addColorStop(1, "rgba(236,248,230,0.85)");
      g.fillStyle = m;
      g.fillRect(0, base(w / 2) - H * 0.02, w, H);
      return c;
    });
  }

  /** Seconds the trees need to finish growing. */
  get growTime() {
    return this.trees ? Math.max(this.trees[0].total, this.trees[1].total) : 0;
  }

  draw(f: Frame) {
    const { g, W, H, dpr } = this;
    if (!this.trees || W < 16 || H < 16) return;
    const dt = Math.min(0.05, Math.max(0, f.clock - this.lastClock));
    this.lastClock = f.clock;
    const p = f.scroll;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Sky: pale green, brighter where the light comes from. Rain greys it a little.
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#d4eccb");
    sky.addColorStop(0.45, "#eef8e8");
    sky.addColorStop(1, "#dff0d6");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    const sunX = W * 0.5 + f.px * 20, sunY = H * (0.22 + p * 0.1);
    const sun = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(W, H) * 0.55);
    sun.addColorStop(0, "rgba(246,255,214,0.95)");
    sun.addColorStop(0.35, "rgba(232,248,200,0.35)");
    sun.addColorStop(1, "rgba(232,248,200,0)");
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);

    // Slow light shafts.
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 5; i++) {
      const a = -0.35 + i * 0.17 + Math.sin(f.clock * 0.05 + i) * 0.04;
      const w = W * (0.025 + (i % 2) * 0.02);
      g.fillStyle = `rgba(214,240,156,${0.05 * (1 - f.rain * 0.8)})`;
      g.beginPath();
      g.moveTo(sunX, sunY - H * 0.3);
      g.lineTo(sunX + Math.sin(a) * H * 1.4 - w, sunY + Math.cos(a) * H * 1.4);
      g.lineTo(sunX + Math.sin(a) * H * 1.4 + w, sunY + Math.cos(a) * H * 1.4);
      g.closePath();
      g.fill();
    }
    g.restore();

    // Tree lines, with parallax from the pointer and the scroll.
    this.ridges.forEach((c, i) => {
      const depth = (i + 1) / 3;
      const ox = -W * 0.06 + f.px * 8 * depth - Math.sin(f.clock * 0.03) * 4 * depth;
      const oy = -p * H * 0.05 * depth + f.py * 4 * depth;
      g.drawImage(c, ox, oy, c.width / dpr, c.height / dpr);
    });

    // Specks of light, behind the big trees.
    this.drawMotes(f, true);

    // The two trees, stepping apart and closer as you scroll in.
    const grow = f.t;
    this.trees.forEach((tree, i) => {
      const b = this.treeBase[i];
      const side = i ? 1 : -1;
      const x = b.x + side * p * W * 0.07 + f.px * 14;
      const y = b.y + p * H * 0.04;
      const wind = 1 + f.rain * 1.6;
      // While a tree grows its limbs sway one by one, calming as it finishes; then it is drawn
      // from a bitmap and the whole tree bends, starting from still so there is no jump.
      const left = tree.total - grow;
      if (left > 0) tree.draw(g, x, y, 1 + p * 0.16, grow, f.clock + i * 3.1, wind * Math.min(1, left / 1.2));
      else tree.drawGrown(g, x, y, 1 + p * 0.16, f.clock + i * 3.1, wind, dpr * 1.2, Math.min(1, -left / 1.5));
    });

    // The meadow.
    const shift = f.px * 10;
    g.save();
    g.translate(shift, p * H * 0.03);
    // Ends in exactly the colour the page band below starts with, so the two meet without a seam.
    const mg = g.createLinearGradient(0, H * 0.86, 0, H * (1 - p * 0.03));
    mg.addColorStop(0, "#4f9e4f");
    mg.addColorStop(0.45, "#2f7a3f");
    mg.addColorStop(1, "#1d5a33");
    g.fillStyle = mg;
    g.beginPath();
    g.moveTo(-40, H + 40);
    for (let x = -40; x <= W + 40; x += 10) g.lineTo(x, this.ground(x));
    g.lineTo(W + 40, H + 40);
    g.closePath();
    g.fill();
    // Bushes at the tree roots, after the trees have started.
    const sp = this.sprites.canvases;
    for (const b of this.bushes) {
      const k = Math.min(1, Math.max(0, (grow - 0.4 - b.ph * 0.08) / 0.8));
      if (k <= 0) continue;
      const r = b.r * (1 - Math.pow(1 - k, 3));
      g.save();
      g.translate(b.x, b.y);
      g.rotate(Math.sin(f.clock * 0.8 + b.ph) * 0.03);
      g.drawImage(sp[b.s], -r * 1.3, -r * 1.6, r * 2.6, r * 2.2);
      g.restore();
    }
    // Grass, bucketed by colour, bending in the wind.
    const wind = 1 + f.rain * 1.5;
    const gk = Math.min(1, grow / 1.2);
    GRASS.forEach((col, ci) => {
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.lineCap = "round";
      g.beginPath();
      for (const b of this.blades) {
        if (b.c !== ci) continue;
        const y = this.ground(b.x) + 3;
        const h = b.h * gk;
        const bend = (Math.sin(f.clock * 1.6 + b.x * 0.02 + b.ph * 0.3) * 0.25 + b.lean) * wind;
        g.moveTo(b.x, y);
        g.quadraticCurveTo(b.x + bend * h * 0.3, y - h * 0.6, b.x + bend * h, y - h);
      }
      g.stroke();
    });
    g.restore();

    this.drawLeaves(f, dt);
    this.drawMotes(f, false);
    if (f.rain > 0.01) this.drawRain(f, dt);
  }

  private drawMotes(f: Frame, back: boolean) {
    const { g } = this;
    g.save();
    g.globalCompositeOperation = "lighter";
    this.motes.forEach((m, i) => {
      if ((i % 3 === 0) !== back) return;
      const x = m.x + Math.sin(f.clock * 0.2 * m.sp + m.ph) * 40;
      const y = m.y + Math.cos(f.clock * 0.15 * m.sp + m.ph * 1.3) * 26 - f.scroll * 60;
      const tw = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(f.clock * m.sp + m.ph)), 2);
      g.globalAlpha = tw * (1 - f.rain * 0.7) * Math.min(1, f.t / 2);
      const r = m.r * (back ? 0.7 : 1);
      g.drawImage(this.glow, x - r, y - r, r * 2, r * 2);
    });
    g.restore();
  }

  private drawLeaves(f: Frame, dt: number) {
    const { g, W, H } = this;
    // New leaves drop from the crowns once the trees have grown.
    if (f.t > this.growTime && this.leaves.length < (W < 720 ? 8 : 16) && this.r() < dt * 2.2) {
      const b = this.treeBase[this.r() < 0.5 ? 0 : 1];
      const th = this.trees![0].height;
      this.leaves.push({
        x: b.x + (this.r() - 0.5) * th * 0.6,
        y: b.y - th * (0.55 + this.r() * 0.3),
        vx: 10 + this.r() * 20,
        vy: 26 + this.r() * 22,
        a: this.r() * 6,
        va: (this.r() - 0.5) * 3,
        s: 5 + this.r() * 4,
        c: LEAF_COLOURS[Math.floor(this.r() * LEAF_COLOURS.length)],
        life: 0,
      });
    }
    for (const l of this.leaves) {
      l.life += dt;
      const sw = Math.sin(l.life * 2.1 + l.a) * 30;
      l.x += (l.vx * (1 + f.rain) + sw) * dt;
      l.y += l.vy * (1 + f.rain) * dt;
      l.a += l.va * dt;
      g.save();
      g.globalAlpha = Math.min(1, l.life * 2);
      g.translate(l.x, l.y);
      g.rotate(l.a);
      g.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(l.life * 3 + l.a)));
      g.fillStyle = l.c;
      g.beginPath();
      g.moveTo(-l.s, 0);
      g.quadraticCurveTo(0, -l.s * 0.55, l.s, 0);
      g.quadraticCurveTo(0, l.s * 0.55, -l.s, 0);
      g.fill();
      g.restore();
    }
    this.leaves = this.leaves.filter((l) => l.y < this.ground(l.x) + 2 && l.x < W + 40 && l.y < H);
  }

  private drawRain(f: Frame, dt: number) {
    const { g, W, H } = this;
    g.save();
    g.fillStyle = `rgba(30,70,50,${0.12 * f.rain})`;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = `rgba(236,248,230,${0.5 * f.rain})`;
    g.lineWidth = 1.2;
    g.beginPath();
    const slant = 0.18;
    for (const d of this.drops) {
      d.y += d.v * dt;
      d.x -= d.v * slant * dt;
      if (d.y > H) {
        d.y = -d.l - this.r() * 80;
        d.x = this.r() * W * 1.2;
      }
      g.moveTo(d.x, d.y);
      g.lineTo(d.x + d.l * slant, d.y - d.l);
    }
    g.stroke();
    g.restore();
  }
}
