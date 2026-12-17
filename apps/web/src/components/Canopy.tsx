import type { ReactNode } from "react";

// The forest band at the top of every app page: deep canopy green with misty tree lines, light
// falling from above, leaves drifting down and specks of light, ending in a soft hill of the page's
// own green. It is the same world as the landing page's floor, so moving between pages feels like
// walking deeper into one forest. Pure SVG and CSS: free while idle, still under reduced motion.

const LEAVES = [
  { x: 6, d: 0, t: 13, s: 1 },
  { x: 17, d: 5, t: 16, s: 0.8 },
  { x: 33, d: 9, t: 14, s: 1.1 },
  { x: 48, d: 3, t: 18, s: 0.7 },
  { x: 61, d: 2, t: 17, s: 0.9 },
  { x: 74, d: 7, t: 15, s: 1 },
  { x: 88, d: 12, t: 18, s: 0.85 },
  { x: 95, d: 4, t: 14, s: 0.75 },
];

/** A row of round and pointed crowns along a hill, as one SVG path, in a 1440 × 220 box. */
function ridge(seed: number, base: number, amp: number, tree: number) {
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const y = (x: number) => base + Math.sin((x / 1440) * 6 + seed) * amp;
  let d = `M0 220 L0 ${y(0).toFixed(1)}`;
  let x = 0;
  while (x < 1460) {
    const h = tree * (0.6 + rnd() * 0.7);
    const w = h * 0.45;
    const yy = y(x);
    if (rnd() < 0.45) d += ` L${(x - w).toFixed(1)} ${yy.toFixed(1)} L${x.toFixed(1)} ${(yy - h).toFixed(1)} L${(x + w).toFixed(1)} ${yy.toFixed(1)}`;
    else d += ` L${(x - w).toFixed(1)} ${yy.toFixed(1)} A${w.toFixed(1)} ${w.toFixed(1)} 0 0 1 ${(x + w).toFixed(1)} ${yy.toFixed(1)}`;
    x += Math.max(8, h * (0.5 + rnd() * 0.5));
  }
  return `${d} L1440 220 Z`;
}

const RIDGES = [ridge(3, 120, 10, 50), ridge(7, 150, 8, 56), ridge(11, 178, 6, 62)];
const HILL = "M0 220 L0 196 C 240 168, 480 206, 760 190 S 1220 168, 1440 188 L1440 220 Z";

export function Canopy() {
  return (
    <div className="canopy" aria-hidden>
      <div className="canopy-shafts" />
      <svg className="canopy-ridges" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d={RIDGES[0]} fill="#3f9a5c" opacity="0.35" />
        <path d={RIDGES[1]} fill="#2c8250" opacity="0.6" />
        <path d={RIDGES[2]} fill="#185a35" />
        <path d={HILL} className="canopy-hill" />
      </svg>
      {LEAVES.map((l, i) => (
        <svg
          key={i}
          className="canopy-leaf"
          viewBox="0 0 20 20"
          style={{ left: `${l.x}%`, animationDelay: `${-l.d}s`, animationDuration: `${l.t}s`, scale: String(l.s) }}
        >
          <path d="M2 10 C6 3 14 3 18 10 C14 17 6 17 2 10 Z" fill={i % 3 === 0 ? "#d6f09c" : i % 2 ? "#8ccb5e" : "#4fa352"} />
          <path d="M3 10 L17 10" stroke="#0e2a1b" strokeOpacity=".25" strokeWidth="0.8" />
        </svg>
      ))}
      {[9, 24, 41, 57, 70, 83, 93].map((x, i) => (
        <i key={x} className="canopy-mote" style={{ left: `${x}%`, top: `${120 + (i % 4) * 46}px`, animationDelay: `${-i * 1.3}s` }} />
      ))}
    </div>
  );
}

/**
 * The top of an app page, set inside the forest band. Its text is light on deep green; any card
 * inside keeps its own light surface. The band runs past the bottom so the next cards overlap it.
 */
export function PageHead({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`band-zone ${className}`}>
      <Canopy />
      {children}
    </div>
  );
}
