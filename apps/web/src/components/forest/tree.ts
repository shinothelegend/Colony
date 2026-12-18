// Procedural trees that grow from the ground and sway. Each tree is a tree of limbs: a flared,
// curving trunk, limbs that fork outward and turn up toward the light, and leafy masses at the
// tips. Each mass is a little cauliflower of lobes, shaded as a lit volume (sunlit upper left,
// deep underside) and cast-shadowing the masses below it, so the crown reads as many open,
// rounded clumps with sky and branches showing between them rather than one flat blob.
// Growth and sway are functions of time, so one structure draws the intro and the idle loop.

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
/** Five-step ramps from the deepest shadow to the sunlit highlight. */
export const PALETTES: Record<Palette, [string, string, string, string, string]> = {
  deep: ["#082416", "#0e3622", "#164d30", "#21683f", "#3a8a52"],
  teal: ["#08302b", "#0d4840", "#156657", "#238875", "#45ab92"],
  leaf: ["#123f20", "#1e5e2e", "#2f7f3d", "#4fa352", "#80c76a"],
  fern: ["#1b5226", "#2d7536", "#4b984a", "#78bd61", "#b0dd88"],
  lime: ["#2c6a2a", "#4b8f3a", "#77b553", "#a7d670", "#dcf3a4"],
};

/** Mass sprites are S×S; the leafy mass spans ±HALF·S horizontally around the centre. */
const S = 320;
const HALF = 0.37;

type Clump = {
  at: number; // position along the limb, 0..1
  side: number; // offset across the limb, in units of r
  along: number; // offset along the limb direction, in units of r
  r: number; // half-width of the mass
  sprite: number;
  back: boolean;
  t0: number;
  phase: number;
  y?: number; // height in the still tree, for draw order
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
  bend: number; // how far the limb bows sideways, as a fraction of its length
  children: Limb[];
  clumps: Clump[];
};

export type TreeSpec = { seed: number; height: number; lean: number; speed?: number };

export type Sprites = { canvases: HTMLCanvasElement[]; shadows: HTMLCanvasElement[]; byPalette: Record<Palette, number[]> };

/**
 * Pre-renders leafy masses for each palette. A mass is a union of round lobes; every leaf is lit
 * by the normal of the lobe it sits on blended with the normal of the whole dome, so each lobe
 * bulges and the mass as a whole is lit from the upper left. Leaves poke past the outline.
 */
export function makeSprites(): Sprites {
  const r = rng(7);
  const canvases: HTMLCanvasElement[] = [];
  const shadows: HTMLCanvasElement[] = [];
  const byPalette = {} as Record<Palette, number[]>;
  const C = S / 2;
  const light = (() => {
    const v = [-0.5, -0.72, 0.55];
    const n = Math.hypot(v[0], v[1], v[2]);
    return v.map((x) => x / n);
  })();
  for (const name of Object.keys(PALETTES) as Palette[]) {
    byPalette[name] = [];
    const ramp = PALETTES[name];
    for (let v = 0; v < 3; v++) {
      // The outline: a dome of lobes, wider than tall, flatter underneath.
      const rx = S * HALF, ry = S * 0.27;
      const cy = C + S * 0.03;
      const lobes: { x: number; y: number; r: number }[] = [];
      const nl = 7 + Math.floor(r() * 4);
      for (let i = 0; i < nl; i++) {
        const a = -Math.PI + (i / (nl - 1)) * Math.PI + (r() - 0.5) * 0.35; // across the top arc
        const lr = S * (0.12 + r() * 0.06);
        lobes.push({ x: C + Math.cos(a) * (rx - lr * 0.95), y: cy + Math.sin(a) * (ry - lr * 0.9) * 0.95, r: lr });
      }
      for (let i = 0; i < 4; i++) lobes.push({ x: C + (r() - 0.5) * rx * 1.1, y: cy + (r() - 0.2) * ry * 0.5, r: S * (0.13 + r() * 0.05) });
      const lobeAt = (x: number, y: number) => {
        let best = -1, h = 0;
        lobes.forEach((l, i) => {
          const d = Math.hypot(x - l.x, y - l.y) / l.r;
          const k = 1 - d * d;
          if (k > h) { h = k; best = i; }
        });
        return best < 0 ? null : { l: lobes[best], h };
      };
      const shade = (x: number, y: number) => {
        const hit = lobeAt(x, y);
        if (!hit) return -1;
        const { l } = hit;
        const lx = (x - l.x) / l.r, ly = (y - l.y) / l.r;
        const lz = Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly));
        const dx = (x - C) / rx, dy = (y - cy) / ry;
        const dz = Math.sqrt(Math.max(0.05, 1 - dx * dx - dy * dy));
        const n = [lx * 0.55 + dx * 0.45, ly * 0.55 + dy * 0.45, lz * 0.55 + dz * 0.45];
        const nn = Math.hypot(n[0], n[1], n[2]) || 1;
        let s = (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / nn;
        s -= Math.max(0, dy) * 0.35; // the underside sits in its own shade
        return s;
      };

      const c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d")!;
      // Body: the deep colour fills the outline so gaps between leaves read as shadow, not sky.
      g.fillStyle = ramp[1];
      for (const l of lobes) {
        g.beginPath();
        g.arc(l.x, l.y, l.r * 0.93, 0, Math.PI * 2);
        g.fill();
      }
      // A soft darker core low in the mass.
      const core = g.createRadialGradient(C + rx * 0.2, cy + ry * 0.35, 0, C + rx * 0.2, cy + ry * 0.35, rx);
      core.addColorStop(0, ramp[0] + "cc");
      core.addColorStop(1, ramp[0] + "00");
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = core;
      g.fillRect(0, 0, S, S);
      g.globalCompositeOperation = "source-over";

      // Leaves, darkest first so the lit ones sit on top.
      const leaves: { x: number; y: number; s: number; a: number; len: number }[] = [];
      for (let i = 0; i < 1500; i++) {
        const x = C + (r() * 2 - 1) * rx * 1.08, y = cy + (r() * 2 - 1.15) * ry * 1.12;
        let s = shade(x, y);
        if (s < -0.9) {
          // Just outside the outline: keep a few, so leaves break the silhouette.
          const hit = lobes.some((l) => Math.hypot(x - l.x, y - l.y) < l.r * 1.12);
          if (!hit || r() < 0.5) continue;
          s = shade(x + (C - x) * 0.12, y + (cy - y) * 0.12);
          if (s < -0.9) continue;
        }
        leaves.push({ x, y, s: s + (r() - 0.5) * 0.28, a: (r() - 0.5) * 2.4 + (x < C ? -0.5 : 0.5), len: S * (0.018 + r() * 0.016) });
      }
      leaves.sort((a, b) => a.s - b.s);
      for (const lf of leaves) {
        const k = Math.max(0, Math.min(4, Math.floor((lf.s + 0.35) * 3.4)));
        g.fillStyle = ramp[k];
        g.save();
        g.translate(lf.x, lf.y);
        g.rotate(lf.a + Math.PI / 2);
        const L = lf.len, Wd = L * 0.55;
        g.beginPath();
        g.moveTo(0, -L);
        g.bezierCurveTo(Wd, -L * 0.45, Wd * 0.8, L * 0.5, 0, L);
        g.bezierCurveTo(-Wd * 0.8, L * 0.5, -Wd, -L * 0.45, 0, -L);
        g.fill();
        g.restore();
      }
      // Sun flecks on the lit shoulder.
      g.fillStyle = "#f2ffc8";
      for (let i = 0; i < 40; i++) {
        const x = C - rx * 0.9 + r() * rx * 1.1, y = cy - ry * 1.05 + r() * ry * 0.9;
        if (shade(x, y) < 0.62) continue;
        g.globalAlpha = 0.35 + r() * 0.4;
        g.beginPath();
        g.ellipse(x, y, 1.5 + r() * 2.5, 1 + r() * 1.6, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;

      // The shadow this mass throws on what is behind it: its outline, blurred.
      const sh = document.createElement("canvas");
      sh.width = sh.height = S;
      const sg = sh.getContext("2d")!;
      sg.filter = "blur(9px)";
      sg.fillStyle = "#03170c";
      for (const l of lobes) {
        sg.beginPath();
        sg.arc(l.x, l.y, l.r, 0, Math.PI * 2);
        sg.fill();
      }

      byPalette[name].push(canvases.length);
      canvases.push(c);
      shadows.push(sh);
    }
  }
  return { canvases, shadows, byPalette };
}

/** Bark: shadowed side, body and the lit side facing the sun. Olive, so it sits in the greens. */
const BARK = ["#1f2a14", "#3a4524", "#647038"];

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
    const speed = spec.speed ?? 1;
    this.root = this.trunk(spec.height, spec.lean, speed);
    this.total = 0;
    this.walk(this.root, (l) => {
      this.total = Math.max(this.total, l.t1, ...l.clumps.map((c) => c.t0 + 0.8));
    });
    this.colour();
  }

  private walk(l: Limb, f: (l: Limb) => void) {
    f(l);
    for (const c of l.children) this.walk(c, f);
  }

  private limb(depth: number, len: number, w0: number, w1: number, rel: number, t0: number, at: number, speed: number): Limb {
    const dur = (0.2 + len / this.height) * 1.2 / speed;
    const bend = depth === 0 ? 0 : (this.r() - 0.5) * 0.22;
    return { depth, rel, len, w0, w1, t0, t1: t0 + dur, phase: this.r() * Math.PI * 2, at, bend, children: [], clumps: [] };
  }

  /** A flared trunk of five gently curving segments, a low side limb, then three spreading limbs. */
  private trunk(H: number, lean: number, speed: number): Limb {
    const r = this.r;
    let w = H * 0.078;
    let t = 0;
    const segs = [0.1, 0.09, 0.08, 0.07, 0.06];
    const all: Limb[] = [];
    let abs = 0;
    segs.forEach((f, i) => {
      // An S-curve: lean out, then come back toward upright.
      const rel = i === 0 ? lean : i < 3 ? lean * 0.35 + (r() - 0.5) * 0.08 : -lean * 0.55 + (r() - 0.5) * 0.08;
      abs += rel;
      const seg = this.limb(0, H * f, w, w * 0.88, rel, t, 1, speed);
      w *= 0.88;
      t = seg.t1 - 0.06;
      if (all.length) all[all.length - 1].children.push(seg);
      all.push(seg);
    });
    const top = all[all.length - 1];
    const side = lean > 0 ? -1 : 1;
    // A low limb reaching out toward the page, like the reference trees.
    const mid = all[2];
    mid.children.push(this.crown(1, H * 0.2, mid.w1 * 0.5, side * (1.05 + r() * 0.15), mid.t1 - 0.1, 0.85, abs * 0.5 + side * 1.1, speed, 3));
    // The other side gets a shorter one higher up.
    all[3].children.push(this.crown(1, H * 0.15, all[3].w1 * 0.45, -side * (0.95 + r() * 0.2), all[3].t1 - 0.05, 0.9, abs * 0.8 - side, speed, 2));
    for (const s of [-0.72, -0.08, 0.66]) {
      const a = s + (r() - 0.5) * 0.18;
      top.children.push(this.crown(1, H * (0.2 + r() * 0.05), top.w1 * 0.72, a, top.t1 - 0.06, 1, abs + a, speed, 4));
    }
    return all[0];
  }

  /** A limb that forks; `abs` is its angle from vertical, used to bend children up toward the light. */
  private crown(depth: number, len: number, w: number, rel: number, t0: number, at: number, abs: number, speed: number, maxDepth: number): Limb {
    const r = this.r;
    const l = this.limb(depth, len, w, w * 0.74, rel, t0, at, speed);
    if (depth >= maxDepth || len < this.height * 0.045) {
      this.mass(l, 1, 1, false);
      if (r() < 0.55) this.mass(l, 0.55, 0.8, true);
      return l;
    }
    const k = depth === 1 && r() < 0.4 ? 3 : 2;
    for (let i = 0; i < k; i++) {
      let a = (i / (k - 1) - 0.5) * (0.95 + r() * 0.35) + (r() - 0.5) * 0.15;
      a -= (abs + a) * 0.22; // phototropism: lean back toward upright
      l.children.push(this.crown(depth + 1, len * (0.74 + r() * 0.1), l.w1 * (k === 3 ? 0.8 : 0.88), a, l.t1 - 0.06, 0.95 + r() * 0.05, abs + a, speed, maxDepth));
    }
    // Fill the crown: darker masses behind the branches, and smaller lit ones along the limbs.
    if (depth >= 2 && r() < 0.75) this.mass(l, 0.7, 0.95, true);
    if (depth >= 2 && r() < 0.6) this.mass(l, 0.55, 0.75, false);
    return l;
  }

  private mass(l: Limb, at: number, size: number, back: boolean) {
    const r = this.r;
    l.clumps.push({
      at,
      side: (r() - 0.5) * 0.5,
      along: back ? 0 : 0.15 + r() * 0.2,
      r: this.height * (0.11 + r() * 0.05) * size,
      sprite: 0,
      back,
      t0: l.t1 - 0.15 + r() * 0.3,
      phase: r() * Math.PI * 2,
    });
  }

  /** Colours masses by where they sit in the grown tree: sunlit on top, deep underneath. */
  private colour() {
    const pts: { c: Clump; y: number }[] = [];
    this.layout(1e9, 0, (_l, c, _x, y) => c && pts.push({ c, y }));
    const ys = pts.map((p) => p.y);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const r = this.r;
    const pick = (name: Palette) => this.sprites.byPalette[name][Math.floor(r() * 3)];
    for (const p of pts) {
      p.c.y = p.y;
      const h = 1 - (p.y - lo) / Math.max(1, hi - lo); // 1 = top
      let name: Palette;
      if (p.c.back) name = r() < 0.4 ? "teal" : "deep";
      else if (h > 0.7) name = r() < 0.55 ? "lime" : "fern";
      else if (h > 0.38) name = r() < 0.18 ? "teal" : r() < 0.55 ? "fern" : "leaf";
      else name = r() < 0.3 ? "teal" : r() < 0.6 ? "leaf" : "deep";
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
      const sway = (0.005 * Math.pow(l.depth + 1, 1.1) * Math.sin(clock * 0.9 + l.phase) + gust * 0.004 * l.depth) * wind;
      const a = a0 + l.rel * (0.5 + 0.5 * grow) + sway;
      const L = l.len * grow;
      const dx = Math.sin(a), dy = -Math.cos(a);
      const x2 = x + dx * L, y2 = y + dy * L;
      const w1 = l.w0 + (l.w1 - l.w0) * grow;
      f(l, null, x, y, a, x2, y2, l.w0, w1, grow);
      for (const c of l.clumps) {
        if (t < c.t0) continue;
        const k = Math.min(1, (t - c.t0) / 0.8);
        // easeOutBack: the mass overshoots a little as it bursts open.
        const s = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
        const px = x + dx * L * c.at, py = y + dy * L * c.at;
        const cx = px + c.side * c.r + dx * c.along * c.r;
        const cy = py + dy * c.along * c.r * 0.6 + Math.sin(clock * 1.3 + c.phase) * 0.6 * wind;
        f(l, c, cx, cy, 0, 0, 0, c.r * Math.max(0, s), 0, k);
      }
      for (const ch of l.children) {
        const px = x + dx * L * ch.at, py = y + dy * L * ch.at;
        visit(ch, px, py, a);
      }
    };
    visit(this.root, 0, 0, 0);
  }

  /** Draws the tree with its base at (bx, by): ground shadow, back masses, wood, front masses. */
  draw(g: CanvasRenderingContext2D, bx: number, by: number, scale: number, t: number, clock: number, wind = 1) {
    const { canvases: sp, shadows } = this.sprites;
    const wood: number[][] = [];
    const back: [Clump, number, number, number][] = [];
    const front: [Clump, number, number, number][] = [];
    this.layout(
      t,
      clock,
      (l, c, x, y, a, x2, y2, w0, w1) => {
        if (c) (c.back ? back : front).push([c, x, y, w0]);
        else wood.push([x, y, x2, y2, w0, w1, a, l.depth, l.bend]);
      },
      wind,
    );
    g.save();
    g.translate(bx, by);
    g.scale(scale, scale);

    // A soft pool of shade on the ground once the crown has filled in.
    const H = this.height;
    const fill = Math.min(1, front.length / 10);
    if (fill > 0) {
      const sg = g.createRadialGradient(0, 0, 0, 0, 0, H * 0.42);
      sg.addColorStop(0, `rgba(4,28,14,${0.3 * fill})`);
      sg.addColorStop(1, "rgba(4,28,14,0)");
      g.fillStyle = sg;
      g.save();
      g.scale(1, 0.16);
      g.beginPath();
      g.arc(0, 0, H * 0.42, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    const D = 1 / HALF; // sprite size per unit of half-width
    const mass = ([c, x, y, r]: [Clump, number, number, number], shadow: boolean) => {
      if (r < 0.5) return;
      const d = r * D;
      if (shadow) {
        g.globalAlpha = 0.45;
        g.drawImage(shadows[c.sprite], x - d / 2 + r * 0.1, y - d / 2 + r * 0.22, d, d);
        g.globalAlpha = 1;
      }
      g.drawImage(sp[c.sprite], x - d / 2, y - d / 2, d, d);
    };
    back.sort((a, b) => b[0].y! - a[0].y!).forEach((m) => mass(m, false));

    // The silhouette of all the wood, so the crown's shade can be kept to the bark. (This tree is drawn
    // straight onto the opaque scene while it grows, so a composite mode can't confine the shade.)
    const woodShape = new Path2D();
    // Roots: the trunk flares into the ground.
    const base = wood[0];
    if (base) {
      const w = base[4];
      const roots = new Path2D();
      roots.moveTo(-w * 1.25, 2);
      roots.quadraticCurveTo(-w * 0.55, -w * 0.1, -w * 0.5, -w * 1.4);
      roots.lineTo(w * 0.5, -w * 1.4);
      roots.quadraticCurveTo(w * 0.6, -w * 0.1, w * 1.35, 2);
      roots.closePath();
      g.fillStyle = BARK[1];
      g.fill(roots);
      woodShape.addPath(roots);
    }
    // Limbs: tapered and gently bowed, with a dark edge away from the sun, the body, and a lit
    // stripe toward it.
    const N = 6;
    for (const pass of [0, 1, 2]) {
      g.fillStyle = BARK[pass];
      const k = pass === 0 ? 1 : pass === 1 ? 0.72 : 0.26;
      const o = pass === 0 ? 0 : pass === 1 ? -0.12 : -0.27;
      for (const [x, y, x2, y2, w0, w1, , , bend] of wood) {
        const dx = x2 - x, dy = y2 - y;
        const L = Math.hypot(dx, dy) || 1;
        const px = -dy / L, py = dx / L;
        const cx = (x + x2) / 2 + px * bend * L, cy = (y + y2) / 2 + py * bend * L;
        const left: number[] = [], right: number[] = [];
        for (let i = 0; i <= N; i++) {
          const u = i / N, v = 1 - u;
          const qx = v * v * x + 2 * v * u * cx + u * u * x2;
          const qy = v * v * y + 2 * v * u * cy + u * u * y2;
          const tx = 2 * v * (cx - x) + 2 * u * (x2 - cx), ty = 2 * v * (cy - y) + 2 * u * (y2 - cy);
          const tl = Math.hypot(tx, ty) || 1;
          const nx = -ty / tl, ny = tx / tl;
          const w = w0 + (w1 - w0) * u;
          left.push(qx + nx * (w / 2 * k + w * o), qy + ny * (w / 2 * k + w * o));
          right.push(qx - nx * (w / 2 * k - w * o), qy - ny * (w / 2 * k - w * o));
        }
        const limb = new Path2D();
        limb.moveTo(left[0], left[1]);
        for (let i = 2; i < left.length; i += 2) limb.lineTo(left[i], left[i + 1]);
        for (let i = right.length - 2; i >= 0; i -= 2) limb.lineTo(right[i], right[i + 1]);
        limb.closePath();
        const tip = new Path2D();
        tip.arc((left[left.length - 2] + right[right.length - 2]) / 2, (left[left.length - 1] + right[right.length - 1]) / 2, (w1 / 2) * k, 0, Math.PI * 2);
        g.fill(limb);
        g.fill(tip);
        if (pass === 0) {
          woodShape.addPath(limb);
          woodShape.addPath(tip);
        }
      }
    }
    // The crown shades the top of the trunk.
    if (fill > 0 && wood.length > 4) {
      const [, , , ty] = wood[4];
      const sh = g.createLinearGradient(0, ty, 0, ty + H * 0.22);
      sh.addColorStop(0, `rgba(6,26,12,${0.55 * fill})`);
      sh.addColorStop(1, "rgba(6,26,12,0)");
      g.save();
      g.clip(woodShape, "nonzero");
      g.fillStyle = sh;
      g.fillRect(-H, ty - H * 0.4, H * 2, H * 0.62);
      g.restore();
    }
    // Front masses from the bottom up, so the upper canopy casts its shade on the lower.
    front.sort((a, b) => b[0].y! - a[0].y!).forEach((m) => mass(m, true));
    g.restore();
  }

  private cache: { c: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; res: number } | null = null;

  /**
   * Draws the grown tree from a bitmap made once, bending it as a whole: the base stays put and the
   * crown leans with the wind. Dozens of sprite draws a frame become one.
   */
  drawGrown(g: CanvasRenderingContext2D, bx: number, by: number, scale: number, clock: number, wind: number, res: number, ease: number) {
    if (!this.cache || this.cache.res !== res) this.cache = this.bake(res);
    const { c, x0, y0, w, h } = this.cache;
    const gust = Math.sin(clock * 0.37) * 0.5 + Math.sin(clock * 0.91 + 1.3) * 0.3;
    const bend = (0.014 * Math.sin(clock * 0.9) + 0.008 * gust) * wind * ease;
    g.save();
    g.translate(bx, by);
    g.scale(scale, scale);
    g.transform(1, 0, -bend, 1, 0, 0);
    g.drawImage(c, x0, y0, w, h);
    g.restore();
  }

  private bake(res: number) {
    let x0 = -this.height * 0.45, y0 = 0, x1 = this.height * 0.45, y1 = 8;
    this.layout(1e9, 0, (_l, c, x, y, _a, x2, y2, w0) => {
      const r = c ? w0 * 1.45 : w0;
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
