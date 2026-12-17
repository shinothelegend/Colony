// Procedural trees that grow from the ground and sway. Each tree is a tree of limbs: a curving
// trunk, limbs that split two or three ways, and foliage clumps at the tips. Growth and sway are
// both functions of time, so the same structure draws every frame of the intro and the idle loop.

export type Rng = () => number;

/** Small fast seeded RNG (mulberry32), so a tree looks the same on every visit. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Palette = "deep" | "teal" | "leaf" | "fern" | "lime";
export const PALETTES: Record<Palette, [string, string, string]> = {
  deep: ["#0c3420", "#155030", "#1f6b43"],
  teal: ["#0f4a43", "#1b7466", "#2c9c86"],
  leaf: ["#2a7438", "#3e9b5a", "#5db565"],
  fern: ["#4a9f4c", "#7cc36e", "#9ed883"],
  lime: ["#86c85a", "#b3df78", "#d6f09c"],
};

type Clump = {
  at: number; // position along the limb, 0..1
  side: number; // offset across the limb, in units of r
  along: number; // offset along the limb direction, in units of r
  r: number;
  sprite: number;
  back: boolean;
  t0: number;
  spin: number;
  phase: number;
};

type Limb = {
  depth: number;
  rel: number; // angle relative to the parent, radians (0 = straight on)
  len: number;
  w0: number;
  w1: number;
  t0: number;
  t1: number;
  phase: number;
  at: number; // where on the parent it starts
  children: Limb[];
  clumps: Clump[];
};

export type TreeSpec = { seed: number; height: number; lean: number; speed?: number };

export type Sprites = { canvases: HTMLCanvasElement[]; byPalette: Record<Palette, number[]> };

/** Pre-renders clumps of leaves for each palette: a soft mass with individually lit leaves on top. */
export function makeSprites(): Sprites {
  const r = rng(7);
  const canvases: HTMLCanvasElement[] = [];
  const byPalette = {} as Record<Palette, number[]>;
  for (const name of Object.keys(PALETTES) as Palette[]) {
    byPalette[name] = [];
    const [dark, mid, light] = PALETTES[name];
    for (let v = 0; v < 3; v++) {
      const S = 192;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d")!;
      const C = S / 2;
      // Body: overlapping soft lobes so the outline is irregular. No dark rim, so neighbouring
      // clumps merge into one crown instead of reading as separate balls.
      for (let i = 0; i < 11; i++) {
        const a = r() * Math.PI * 2, d = r() * 30;
        const x = C + Math.cos(a) * d, y = C + Math.sin(a) * d * 0.85;
        const rad = 34 + r() * 26;
        const gr = g.createRadialGradient(x - rad * 0.25, y - rad * 0.3, rad * 0.05, x, y, rad);
        gr.addColorStop(0, mid);
        gr.addColorStop(0.6, dark);
        gr.addColorStop(0.85, dark + "cc");
        gr.addColorStop(1, dark + "00");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fill();
      }
      // Leaves: broad and overlapping, lit from the upper left, darker toward the lower right.
      const n = 170;
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.pow(r(), 0.65) * 74;
        const x = C + Math.cos(a) * d, y = C + Math.sin(a) * d * 0.86;
        const lit = (-(x - C) * 0.55 - (y - C) * 0.8) / 74 + (r() - 0.5) * 0.5;
        const len = 7 + r() * 7, wid = len * (0.5 + r() * 0.2);
        g.save();
        g.translate(x, y);
        g.rotate(r() * Math.PI * 2);
        g.fillStyle = lit > 0.45 ? light : lit > -0.15 ? mid : dark;
        g.globalAlpha = 0.85 + r() * 0.15;
        g.beginPath();
        g.moveTo(-len, 0);
        g.bezierCurveTo(-len * 0.4, -wid, len * 0.5, -wid * 0.9, len, 0);
        g.bezierCurveTo(len * 0.5, wid * 0.9, -len * 0.4, wid, -len, 0);
        g.fill();
        g.restore();
      }
      // A few sunlit specks.
      g.globalAlpha = 0.6;
      g.fillStyle = light;
      for (let i = 0; i < 18; i++) {
        const x = C - 40 + r() * 46, y = C - 46 + r() * 38;
        g.beginPath();
        g.ellipse(x, y, 2 + r() * 3, 1.5 + r() * 2, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      byPalette[name].push(canvases.length);
      canvases.push(c);
    }
  }
  return { canvases, byPalette };
}

export class Tree {
  root: Limb;
  height: number;
  total: number; // seconds until fully grown
  private sprites: Sprites;
  private r: Rng;

  constructor(spec: TreeSpec, sprites: Sprites) {
    this.sprites = sprites;
    this.height = spec.height;
    this.r = rng(spec.seed);
    const H = spec.height;
    const speed = spec.speed ?? 1;
    this.root = this.trunk(H, spec.lean, speed);
    this.total = 0;
    this.walk(this.root, (l) => {
      this.total = Math.max(this.total, l.t1, ...l.clumps.map((c) => c.t0 + 0.7));
    });
    this.colour();
  }

  private walk(l: Limb, f: (l: Limb) => void) {
    f(l);
    for (const c of l.children) this.walk(c, f);
  }

  private limb(depth: number, len: number, w0: number, w1: number, rel: number, t0: number, at: number, speed: number): Limb {
    const dur = (0.18 + len / this.height) * 1.25 / speed;
    return { depth, rel, len, w0, w1, t0, t1: t0 + dur, phase: this.r() * Math.PI * 2, at, children: [], clumps: [] };
  }

  /** A curving trunk of three segments, then the crown. */
  private trunk(H: number, lean: number, speed: number): Limb {
    const r = this.r;
    const W = H * 0.068;
    let t = 0;
    const segs = [0.15, 0.13, 0.11];
    let first: Limb | null = null, prev: Limb | null = null;
    let w = W;
    segs.forEach((f, i) => {
      const rel = i === 0 ? lean : (r() - 0.5) * 0.24 - lean * 0.6;
      const seg = this.limb(0, H * f, w, w * 0.8, rel, t, 1, speed);
      w *= 0.8;
      t = seg.t1 - 0.04;
      if (!first) first = seg;
      if (prev) prev.children.push(seg);
      prev = seg;
    });
    const top = prev as unknown as Limb;
    // A low side limb off the second segment, like the reference trees.
    const mid = (first as unknown as Limb).children[0];
    const side = Math.sign(lean || 1) * -1;
    mid.children.push(this.crown(1, H * 0.15, mid.w0 * 0.48, side * (0.95 + r() * 0.2), mid.t0 + 0.2, 0.55, speed));
    // The crown: three main limbs.
    const spread = [-0.52, 0.02, 0.5];
    for (const s of spread) {
      top.children.push(this.crown(1, H * (0.17 + r() * 0.04), top.w1 * 0.68, s + (r() - 0.5) * 0.2, top.t1 - 0.05, 1, speed));
    }
    return first as unknown as Limb;
  }

  private crown(depth: number, len: number, w: number, rel: number, t0: number, at: number, speed: number): Limb {
    const r = this.r;
    const l = this.limb(depth, len, w, w * 0.62, rel, t0, at, speed);
    const maxDepth = 5;
    if (depth >= maxDepth || len < this.height * 0.035) {
      this.tip(l);
      return l;
    }
    const k = depth < 2 ? 2 + (r() < 0.45 ? 1 : 0) : 2;
    for (let i = 0; i < k; i++) {
      const a = (i / (k - 1) - 0.5) * (0.85 + r() * 0.35) + (r() - 0.5) * 0.18;
      l.children.push(this.crown(depth + 1, len * (0.7 + r() * 0.1), l.w1, a, l.t1 - 0.05, 1, speed));
    }
    if (depth >= 2 && r() < 0.6) {
      const s = r() < 0.5 ? -1 : 1;
      l.children.push(this.crown(depth + 2, len * 0.45, l.w0 * 0.45, s * (0.8 + r() * 0.3), l.t0 + (l.t1 - l.t0) * 0.5, 0.5, speed));
    }
    if (depth >= 3) this.foliage(l, 0.55, 0.85);
    return l;
  }

  private tip(l: Limb) {
    const n = 2 + Math.floor(this.r() * 2);
    for (let i = 0; i < n; i++) this.foliage(l, 1, 1.15);
  }

  private foliage(l: Limb, at: number, size: number) {
    const r = this.r;
    l.clumps.push({
      at,
      side: (r() - 0.5) * 1.1,
      along: (r() - 0.3) * 0.6,
      r: this.height * (0.075 + r() * 0.04) * size,
      sprite: 0,
      back: r() < 0.38,
      t0: l.t1 - 0.12 + r() * 0.35,
      spin: (r() - 0.5) * 1.2,
      phase: r() * Math.PI * 2,
    });
  }

  /** Colours clumps by where they sit in the grown, still tree: sunlit on top, deep underneath. */
  private colour() {
    const pts: { c: Clump; y: number; x: number }[] = [];
    this.layout(1e9, 0, (_l, c, x, y) => c && pts.push({ c, x, y }));
    const ys = pts.map((p) => p.y);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const r = this.r;
    const pick = (name: Palette) => this.sprites.byPalette[name][Math.floor(r() * 3)];
    for (const p of pts) {
      const h = 1 - (p.y - lo) / Math.max(1, hi - lo); // 1 = top
      let name: Palette;
      if (p.c.back) name = r() < 0.35 ? "teal" : "deep";
      else if (h > 0.72) name = r() < 0.55 ? "lime" : "fern";
      else if (h > 0.4) name = r() < 0.2 ? "teal" : r() < 0.6 ? "fern" : "leaf";
      else name = r() < 0.5 ? "leaf" : "deep";
      p.c.sprite = pick(name);
    }
  }

  /**
   * Walks the tree at time `t` (seconds since growth began) with idle clock `clock`, calling `f`
   * for every limb segment and clump in its current pose. Coordinates are relative to the base.
   */
  layout(
    t: number,
    clock: number,
    f: (l: Limb, c: Clump | null, x: number, y: number, a: number, x2: number, y2: number, w0: number, w1: number, grow: number) => void,
    wind = 1,
  ) {
    const gust = Math.sin(clock * 0.37) * 0.5 + Math.sin(clock * 0.91 + 1.3) * 0.3;
    const visit = (l: Limb, x: number, y: number, a0: number) => {
      if (t < l.t0) return;
      const g = Math.min(1, (t - l.t0) / (l.t1 - l.t0));
      const grow = 1 - Math.pow(1 - g, 3);
      const sway = (0.006 * Math.pow(l.depth + 1, 1.15) * Math.sin(clock * 0.9 + l.phase) + gust * 0.004 * l.depth) * wind;
      const a = a0 + l.rel * (0.55 + 0.45 * grow) + sway;
      const L = l.len * grow;
      const dx = Math.sin(a), dy = -Math.cos(a);
      const x2 = x + dx * L, y2 = y + dy * L;
      const w1 = l.w0 + (l.w1 - l.w0) * grow;
      f(l, null, x, y, a, x2, y2, l.w0, w1, grow);
      for (const c of l.clumps) {
        if (t < c.t0) continue;
        const k = Math.min(1, (t - c.t0) / 0.7);
        // easeOutBack: the clump overshoots a little as it bursts open.
        const s = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
        const px = x + dx * L * c.at, py = y + dy * L * c.at;
        const nx = -dy, ny = dx;
        const cx = px + nx * c.side * c.r + dx * c.along * c.r;
        const cy = py + ny * c.side * c.r + dy * c.along * c.r + Math.sin(clock * 1.3 + c.phase) * 0.6 * wind;
        f(l, c, cx, cy, a + c.spin, 0, 0, c.r * Math.max(0, s), 0, k);
      }
      for (const ch of l.children) {
        const px = x + dx * L * ch.at, py = y + dy * L * ch.at;
        visit(ch, px, py, a);
      }
    };
    visit(this.root, 0, 0, 0);
  }

  /** Draws the tree with its base at (bx, by). Back foliage, then wood, then front foliage. */
  draw(g: CanvasRenderingContext2D, bx: number, by: number, scale: number, t: number, clock: number, wind = 1) {
    const sp = this.sprites.canvases;
    const wood: number[][] = [];
    const back: number[][] = [];
    const front: number[][] = [];
    this.layout(
      t,
      clock,
      (l, c, x, y, a, x2, y2, w0, w1) => {
        if (c) (c.back ? back : front).push([c.sprite, x, y, a, w0]);
        else wood.push([x, y, x2, y2, w0, w1, a, l.depth]);
      },
      wind,
    );
    g.save();
    g.translate(bx, by);
    g.scale(scale, scale);
    const clump = (q: number[]) => {
      const [s, x, y, a, r] = q;
      if (r < 0.5) return;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.drawImage(sp[s], -r * 1.25, -r * 1.25, r * 2.5, r * 2.5);
      g.restore();
    };
    back.forEach(clump);
    // Bark: a shaded body and a lit stripe on the side facing the light (upper left).
    for (const pass of [0, 1]) {
      g.fillStyle = pass ? "#5c6b33" : "#2a361c";
      for (const [x, y, x2, y2, w0, w1] of wood) {
        const dx = x2 - x, dy = y2 - y;
        const L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L, ny = dx / L;
        const k = pass ? 0.38 : 1;
        const o0 = pass ? -w0 * 0.22 : 0, o1 = pass ? -w1 * 0.22 : 0;
        g.beginPath();
        g.moveTo(x + nx * (w0 / 2 * k + o0), y + ny * (w0 / 2 * k + o0));
        g.lineTo(x2 + nx * (w1 / 2 * k + o1), y2 + ny * (w1 / 2 * k + o1));
        g.lineTo(x2 - nx * (w1 / 2 * k - o1), y2 - ny * (w1 / 2 * k - o1));
        g.lineTo(x - nx * (w0 / 2 * k - o0), y - ny * (w0 / 2 * k - o0));
        g.closePath();
        g.fill();
        if (!pass) {
          g.beginPath();
          g.arc(x2, y2, w1 / 2, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    front.forEach(clump);
    g.restore();
  }

  private cache: { c: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; res: number } | null = null;

  /**
   * Draws the grown tree from a bitmap made once, bending it as a whole: the base stays put and the
   * crown leans with the wind. A few hundred sprite draws a frame become one.
   */
  drawGrown(g: CanvasRenderingContext2D, bx: number, by: number, scale: number, clock: number, wind: number, res: number, ease: number) {
    if (!this.cache || this.cache.res !== res) this.cache = this.bake(res);
    const { c, x0, y0, w, h } = this.cache;
    const gust = Math.sin(clock * 0.37) * 0.5 + Math.sin(clock * 0.91 + 1.3) * 0.3;
    const bend = (0.016 * Math.sin(clock * 0.9) + 0.009 * gust) * wind * ease;
    g.save();
    g.translate(bx, by);
    g.scale(scale, scale);
    g.transform(1, 0, -bend, 1, 0, 0);
    g.drawImage(c, x0, y0, w, h);
    g.restore();
  }

  private bake(res: number) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    this.layout(1e9, 0, (_l, c, x, y, _a, x2, y2, w0) => {
      const r = c ? w0 * 1.8 : w0;
      for (const [px, py] of c ? [[x, y]] : [[x, y], [x2, y2]]) {
        x0 = Math.min(x0, px - r); x1 = Math.max(x1, px + r);
        y0 = Math.min(y0, py - r); y1 = Math.max(y1, py + r);
      }
    }, 0);
    const w = x1 - x0, h = y1 - y0;
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * res);
    c.height = Math.ceil(h * res);
    const g = c.getContext("2d")!;
    g.setTransform(res, 0, 0, res, 0, 0);
    this.draw(g, -x0, -y0, 1, 1e9, 0, 0);
    return { c, x0, y0, w, h, res };
  }
}
