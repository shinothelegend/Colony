// Every member as a hexagonal cell, laid out in a spiral from member #1 at the centre, drawn on a
// canvas. The static comb is cached on an offscreen canvas; live events draw pulses and payment
// arcs on top.
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { useLive, type Ev } from "../lib/api.ts";

export type Cell = { id: number; seeded: boolean; joined: number; last: number };
export type HiveHandle = { focus: (id: number) => void };

const SQ3 = Math.sqrt(3);
const DIRS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

/** Axial coordinates of the first n cells of a hex spiral. */
function spiral(n: number): [number, number][] {
  const out: [number, number][] = [[0, 0]];
  for (let k = 1; out.length < n; k++) {
    let q = -k, r = k; // start at direction 4 * k
    for (let side = 0; side < 6 && out.length < n; side++) {
      for (let s = 0; s < k && out.length < n; s++) {
        out.push([q, r]);
        q += DIRS[side][0];
        r += DIRS[side][1];
      }
    }
  }
  return out;
}

// All greens: seeded members are moss at low opacity, organic members bright fern, and money
// moving right now is teal.
const COLORS = {
  seeded: [31, 107, 67],
  organic: [124, 195, 110],
  hot: [44, 156, 134],
};

type Pulse = { idx: number; t0: number; color: number[] };
type Arc = { a: number; b: number; t0: number };

export function Hive({
  cells,
  onHover,
  onPick,
  selected,
  interactive = true,
  dim = false,
  handle,
}: {
  cells: Cell[];
  onHover?: (c: Cell | null, x: number, y: number) => void;
  onPick?: (c: Cell) => void;
  selected?: number | null;
  interactive?: boolean;
  dim?: boolean;
  handle?: Ref<HiveHandle>;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement | null>(null);
  const geo = useRef({ size: 4, cx: 0, cy: 0, w: 0, h: 0, dpr: 1 });
  const coords = useRef<[number, number][]>([]);
  const index = useRef(new Map<number, number>()); // member id -> cell index
  const byAxial = useRef(new Map<string, number>());
  const pulses = useRef<Pulse[]>([]);
  const arcs = useRef<Arc[]>([]);
  const born = useRef(new Map<number, number>()); // idx -> time it appeared (pop-in)
  const hoverIdx = useRef<number | null>(null);
  const reduced = useRef(false);
  const [, force] = useState(0);
  const cellsRef = useRef(cells);
  cellsRef.current = cells;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const hexPath = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => {
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + (SQ3 / 2) * s, y - s / 2);
    ctx.lineTo(x + (SQ3 / 2) * s, y + s / 2);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - (SQ3 / 2) * s, y + s / 2);
    ctx.lineTo(x - (SQ3 / 2) * s, y - s / 2);
    ctx.closePath();
  };

  const center = (i: number) => {
    const g = geo.current;
    const [q, r] = coords.current[i];
    return [g.cx + g.size * SQ3 * (q + r / 2), g.cy + g.size * 1.5 * r] as const;
  };

  /** Lays out and paints the static comb. */
  const rebuild = useCallback(() => {
    const el = wrap.current;
    if (!el) return;
    const list = cellsRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = el.clientWidth;
    const h = el.clientHeight;
    const n = Math.max(list.length, 1);
    coords.current = spiral(n);
    const rings = Math.max(1, Math.ceil((-3 + Math.sqrt(9 + 12 * (n - 1))) / 6));
    const size = Math.max(2.2, Math.min(18, Math.min(w / ((2 * rings + 1.2) * SQ3), h / ((2 * rings + 1.2) * 1.5))));
    geo.current = { size, cx: w / 2, cy: h / 2, w, h, dpr };
    index.current = new Map(list.map((c, i) => [c.id, i]));
    byAxial.current = new Map(coords.current.map(([q, r], i) => [`${q},${r}`, i]));

    const off = layer.current ?? document.createElement("canvas");
    layer.current = off;
    off.width = Math.round(w * dpr);
    off.height = Math.round(h * dpr);
    const ctx = off.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const now = Date.now() / 1000;
    const inner = size * (size > 5 ? 0.86 : 0.8);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const [x, y] = center(i);
      // Recently active cells are warmer; the rest settle to their base tone.
      const age = Math.max(0, now - c.last);
      const fresh = Math.max(0, 1 - age / (6 * 3600));
      const base = c.seeded ? COLORS.seeded : COLORS.organic;
      // A little deterministic grain per cell so the comb reads as hand-built, not a flat fill.
      const grain = (((c.id * 2654435761) >>> 0) % 1000) / 1000;
      const alpha = c.seeded ? 0.2 + 0.22 * grain + 0.35 * fresh : 0.8 + 0.2 * fresh;
      ctx.beginPath();
      hexPath(ctx, x, y, inner);
      ctx.fillStyle = `rgba(${base[0]},${base[1]},${base[2]},${dim ? alpha * 0.55 : alpha})`;
      ctx.fill();
    }
  }, [dim]);

  // Rebuild when the member set or the size changes.
  useEffect(() => {
    rebuild();
  }, [cells.length, rebuild]);
  useEffect(() => {
    const ro = new ResizeObserver(() => rebuild());
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [rebuild]);

  // Mark cells that arrived after the first paint so they pop in.
  const seen = useRef(0);
  useEffect(() => {
    const now = performance.now();
    if (seen.current > 0) for (let i = seen.current; i < cells.length; i++) born.current.set(i, now);
    seen.current = cells.length;
  }, [cells.length]);

  useLive((e: Ev) => {
    const now = performance.now();
    const at = (id: string | null) => (id === null ? undefined : index.current.get(Number(id)));
    if (e.name === "transferred" || e.name === "envelope_spent") {
      const a = at(e.m1), b = at(e.m2);
      if (a !== undefined && b !== undefined) arcs.current.push({ a, b, t0: now });
      if (b !== undefined) pulses.current.push({ idx: b, t0: now + 700, color: COLORS.hot });
      if (a !== undefined) pulses.current.push({ idx: a, t0: now, color: COLORS.organic });
    } else if (e.name === "deposited" || e.name === "external_credited" || e.name === "stream_ticked") {
      const id = e.name === "stream_ticked" ? String((e.data as { to?: unknown }).to ?? "") : e.m1;
      const a = at(id);
      if (a !== undefined) pulses.current.push({ idx: a, t0: now, color: COLORS.hot });
    }
    if (arcs.current.length > 60) arcs.current.splice(0, arcs.current.length - 60);
    if (pulses.current.length > 200) pulses.current.splice(0, pulses.current.length - 200);
  });

  useImperativeHandle(handle, () => ({
    focus: (id: number) => {
      const i = index.current.get(id);
      if (i !== undefined) pulses.current.push({ idx: i, t0: performance.now(), color: COLORS.hot });
    },
  }));

  // Animation loop.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const cv = canvas.current;
      const g = geo.current;
      const ctx = cv?.getContext("2d");
      if (!cv || !ctx || !layer.current) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const W = Math.round(g.w * g.dpr), H = Math.round(g.h * g.dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const now = performance.now();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(layer.current, 0, 0);
      ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
      const s = g.size;

      // Idle: a patch of sunlight drifts slowly over the comb, lighting only the cells.
      if (!reduced.current) {
        const k = now / 1000;
        const lx = g.w * (0.5 + 0.38 * Math.sin(k * 0.11)), ly = g.h * (0.5 + 0.34 * Math.cos(k * 0.083));
        const lr = Math.max(g.w, g.h) * 0.42;
        const sun = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
        sun.addColorStop(0, "rgba(214,240,156,0.55)");
        sun.addColorStop(1, "rgba(214,240,156,0)");
        ctx.save();
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, g.w, g.h);
        ctx.restore();
      }

      // Pop-in for new members.
      for (const [i, t0] of born.current) {
        const t = (now - t0) / 900;
        if (t >= 1) {
          born.current.delete(i);
          continue;
        }
        const [x, y] = center(i);
        const k = reduced.current ? 1 : 1 + 1.6 * (1 - t) * (1 - t);
        ctx.beginPath();
        hexPath(ctx, x, y, s * 0.9 * k);
        ctx.fillStyle = `rgba(44,156,134,${0.9 * (1 - t)})`;
        ctx.fill();
      }

      // Payment arcs: a dot travels from payer to payee.
      arcs.current = arcs.current.filter((a) => now - a.t0 < 1400);
      for (const a of arcs.current) {
        if (a.a >= coords.current.length || a.b >= coords.current.length) continue;
        const t = Math.min(1, (now - a.t0) / 900);
        const [x1, y1] = center(a.a), [x2, y2] = center(a.b);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.3;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(mx, my, x2, y2);
        const fade = now - a.t0 > 900 ? 1 - (now - a.t0 - 900) / 500 : 1;
        ctx.strokeStyle = `rgba(14,42,27,${0.25 * fade})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (t < 1) {
          const u = 1 - t;
          const px = u * u * x1 + 2 * u * t * mx + t * t * x2;
          const py = u * u * y1 + 2 * u * t * my + t * t * y2;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(2.5, s * 0.55), 0, Math.PI * 2);
          ctx.fillStyle = "#2C9C86";
          ctx.fill();
        }
      }

      // Pulses: rings that expand from a cell.
      pulses.current = pulses.current.filter((p) => now - p.t0 < 1600);
      for (const p of pulses.current) {
        if (now < p.t0 || p.idx >= coords.current.length) continue;
        const t = (now - p.t0) / 1600;
        const [x, y] = center(p.idx);
        ctx.beginPath();
        hexPath(ctx, x, y, s * 0.9);
        ctx.fillStyle = `rgba(${p.color[0]},${p.color[1]},${p.color[2]},${1 - t})`;
        ctx.fill();
        if (!reduced.current) {
          ctx.beginPath();
          hexPath(ctx, x, y, s * (1 + 3 * t));
          ctx.strokeStyle = `rgba(${p.color[0]},${p.color[1]},${p.color[2]},${0.6 * (1 - t)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      // Hover and selection outlines.
      for (const [idx, col] of [[hoverIdx.current, "rgba(14,42,27,0.85)"], [selected != null ? index.current.get(selected) ?? null : null, "#0E2A1B"]] as const) {
        if (idx == null || idx >= coords.current.length) continue;
        const [x, y] = center(idx);
        ctx.beginPath();
        hexPath(ctx, x, y, Math.max(s * 1.05, 4.5));
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [selected]);

  const pickAt = (ev: React.MouseEvent): number | null => {
    const g = geo.current;
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = ev.clientX - rect.left - g.cx, y = ev.clientY - rect.top - g.cy;
    // Pixel -> fractional axial -> cube rounding.
    const qf = ((SQ3 / 3) * x - y / 3) / g.size;
    const rf = ((2 / 3) * y) / g.size;
    const sf = -qf - rf;
    let q = Math.round(qf), r = Math.round(rf);
    const s = Math.round(sf);
    const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    const i = byAxial.current.get(`${q},${r}`);
    return i !== undefined && i < cellsRef.current.length ? i : null;
  };

  return (
    <div ref={wrap} style={{ position: "absolute", inset: 0 }}>
      <canvas
        ref={canvas}
        aria-label={`Hive of ${cells.length} Colony members`}
        role="img"
        style={{ width: "100%", height: "100%", display: "block", cursor: interactive ? "crosshair" : "default" }}
        onPointerMove={(e) => {
          if (!interactive) return;
          const i = pickAt(e);
          hoverIdx.current = i;
          onHover?.(i === null ? null : cellsRef.current[i], e.clientX, e.clientY);
          force((n) => n + 0);
        }}
        onPointerLeave={() => {
          hoverIdx.current = null;
          onHover?.(null, 0, 0);
        }}
        onClick={(e) => {
          if (!interactive) return;
          const i = pickAt(e);
          if (i !== null) onPick?.(cellsRef.current[i]);
        }}
      />
    </div>
  );
}

export function toCells(raw: [number, number, number, number][]): Cell[] {
  return raw.map(([id, seeded, joined, last]) => ({ id, seeded: seeded === 1, joined, last }));
}
