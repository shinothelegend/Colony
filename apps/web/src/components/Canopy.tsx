// The forest edge behind the top of every app page: misty tree lines, a few leaves drifting down
// and specks of light. Pure SVG and CSS, so it costs nothing while the page is idle, and it stands
// still under reduced motion.

const LEAVES = [
  { x: 8, d: 0, t: 14, s: 1 },
  { x: 22, d: 5, t: 17, s: 0.8 },
  { x: 41, d: 9, t: 15, s: 1.1 },
  { x: 63, d: 2, t: 19, s: 0.9 },
  { x: 78, d: 7, t: 16, s: 1 },
  { x: 91, d: 12, t: 18, s: 0.85 },
];

/** A row of round and pointed crowns along a hill, as one SVG path, scaled to a 1440 × 200 box. */
function ridge(seed: number, base: number, amp: number, tree: number) {
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const y = (x: number) => base + Math.sin(x / 1440 * 6 + seed) * amp;
  let d = `M0 200 L0 ${y(0)}`;
  let x = 0;
  while (x < 1460) {
    const h = tree * (0.6 + rnd() * 0.7);
    const w = h * 0.45;
    if (rnd() < 0.45) d += ` L${x - w} ${y(x)} L${x} ${y(x) - h} L${x + w} ${y(x)}`;
    else d += ` L${x - w} ${y(x)} A${w} ${w} 0 0 1 ${x + w} ${y(x)}`;
    x += Math.max(8, h * (0.5 + rnd() * 0.5));
  }
  return `${d} L1440 200 Z`;
}

const RIDGES = [ridge(3, 120, 10, 46), ridge(7, 150, 8, 52), ridge(11, 178, 6, 58)];

export function Canopy() {
  return (
    <div className="canopy" aria-hidden>
      <svg className="canopy-ridges" viewBox="0 0 1440 200" preserveAspectRatio="none">
        <path d={RIDGES[0]} fill="#cfe7c3" />
        <path d={RIDGES[1]} fill="#b5dba7" />
        <path d={RIDGES[2]} fill="#9ccf8f" />
      </svg>
      {LEAVES.map((l, i) => (
        <svg
          key={i}
          className="canopy-leaf"
          viewBox="0 0 20 20"
          style={{ left: `${l.x}%`, animationDelay: `${-l.d}s`, animationDuration: `${l.t}s`, scale: String(l.s) }}
        >
          <path d="M2 10 C6 3 14 3 18 10 C14 17 6 17 2 10 Z" fill={i % 2 ? "#7cc36e" : "#3e9b5a"} />
          <path d="M3 10 L17 10" stroke="#e9f5e4" strokeOpacity=".6" strokeWidth="0.8" />
        </svg>
      ))}
      {[12, 30, 52, 70, 86].map((x, i) => (
        <i key={x} className="canopy-mote" style={{ left: `${x}%`, top: `${30 + (i % 3) * 22}px`, animationDelay: `${-i * 1.3}s` }} />
      ))}
    </div>
  );
}
