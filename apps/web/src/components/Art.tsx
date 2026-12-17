// Colony's object set, following docs/ART-3D.md: glossy green enamel with a lime accent and a pale
// mint rim light, rounded bevels, a tiny face only where one fits. Drawn as SVG so every object is
// crisp at any size and needs no image files.
import { useId } from "react";

type P = { size?: number; className?: string; title?: string };

function Svg({ size = 120, className, title, children }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

/** Shared enamel gradients: body (lit upper left), lime accent, and the specular streak. */
function Enamel({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}b`} x1="0.15" y1="0.05" x2="0.85" y2="0.95">
        <stop offset="0" stopColor="#7cc36e" />
        <stop offset="0.45" stopColor="#3e9b5a" />
        <stop offset="1" stopColor="#155030" />
      </linearGradient>
      <linearGradient id={`${id}d`} x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0" stopColor="#3e9b5a" />
        <stop offset="1" stopColor="#0c3420" />
      </linearGradient>
      <linearGradient id={`${id}l`} x1="0.2" y1="0" x2="0.8" y2="1">
        <stop offset="0" stopColor="#ecf9c8" />
        <stop offset="0.5" stopColor="#b3df78" />
        <stop offset="1" stopColor="#6fae45" />
      </linearGradient>
      <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4fc0a4" />
        <stop offset="1" stopColor="#0f4a43" />
      </linearGradient>
      <radialGradient id={`${id}s`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

const rim = { fill: "none", stroke: "#eaf7e2", strokeOpacity: 0.55, strokeWidth: 1.6 } as const;
const face = "#0c3420";

/** A seed splitting open with two leaves. The member mark: a new account sprouting. */
export function Sprout(p: P) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg {...p}>
      <Enamel id={id} />
      <path d="M60 70 C58 56 58 46 60 36" stroke={`url(#${id}d)`} strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M59 46 C44 30 26 34 22 40 C30 52 48 54 59 46 Z" fill={`url(#${id}b)`} />
      <path d="M61 40 C74 20 94 22 99 28 C92 44 72 48 61 40 Z" fill={`url(#${id}l)`} />
      <path d="M28 40 C38 38 48 41 56 45" {...rim} strokeOpacity={0.4} />
      <path d="M66 37 C76 30 87 28 95 29" {...rim} strokeOpacity={0.5} />
      <ellipse cx="60" cy="84" rx="30" ry="24" fill={`url(#${id}b)`} />
      <path d="M33 80 C36 66 50 60 60 60 C70 60 84 66 87 80" {...rim} />
      <ellipse cx="47" cy="72" rx="9" ry="4.5" fill={`url(#${id}s)`} transform="rotate(-24 47 72)" />
      <circle cx="51" cy="86" r="2.6" fill={face} />
      <circle cx="69" cy="86" r="2.6" fill={face} />
      <path d="M55 93 Q60 97 65 93" stroke={face} strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** A key whose bow is a leaf: passkeys. */
export function LeafKey(p: P) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg {...p}>
      <Enamel id={id} />
      <rect x="54" y="52" width="12" height="52" rx="6" fill={`url(#${id}d)`} />
      <rect x="64" y="80" width="16" height="9" rx="4.5" fill={`url(#${id}d)`} />
      <rect x="64" y="93" width="11" height="8" rx="4" fill={`url(#${id}d)`} />
      <path d="M60 14 C84 22 92 44 60 66 C28 44 36 22 60 14 Z" fill={`url(#${id}b)`} />
      <path d="M60 20 L60 60 M60 34 L70 27 M60 44 L72 37 M60 34 L50 27 M60 44 L48 37" stroke="#d6f09c" strokeOpacity="0.8" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M42 36 C44 26 52 19 60 17" {...rim} />
      <ellipse cx="47" cy="30" rx="7" ry="3.6" fill={`url(#${id}s)`} transform="rotate(-50 47 30)" />
      <circle cx="60" cy="58" r="5" fill="#0c3420" opacity="0.35" />
    </Svg>
  );
}

/** A stack of coins with a sapling growing out of the top: no fees, money that grows. */
export function CoinSapling(p: P) {
  const id = useId().replace(/:/g, "");
  const coin = (y: number, k: number) => (
    <g key={y}>
      <ellipse cx="60" cy={y + 6} rx="32" ry="10" fill={`url(#${id}d)`} />
      <rect x="28" y={y - 2} width="64" height="8" fill={`url(#${id}d)`} />
      <ellipse cx="60" cy={y - 2} rx="32" ry="10" fill={k ? `url(#${id}l)` : `url(#${id}b)`} />
      <ellipse cx="60" cy={y - 2} rx="22" ry="6" fill="none" stroke="#eaf7e2" strokeOpacity="0.45" strokeWidth="1.5" />
    </g>
  );
  return (
    <Svg {...p}>
      <Enamel id={id} />
      {coin(98, 0)}
      {coin(86, 0)}
      {coin(74, 1)}
      <path d="M60 70 C60 58 61 50 62 42" stroke={`url(#${id}d)`} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M61 52 C48 40 34 44 31 50 C38 60 53 60 61 52 Z" fill={`url(#${id}b)`} />
      <path d="M62 45 C72 28 89 28 93 34 C87 47 71 51 62 45 Z" fill={`url(#${id}l)`} />
      <path d="M36 50 C44 47 52 49 58 52" {...rim} strokeOpacity={0.45} />
      <ellipse cx="46" cy="68" rx="8" ry="2.6" fill={`url(#${id}s)`} />
    </Svg>
  );
}

/** A folded envelope of leaf with a clasp: budget envelopes. */
export function LeafEnvelope(p: P) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg {...p}>
      <Enamel id={id} />
      <rect x="16" y="34" width="88" height="62" rx="14" fill={`url(#${id}b)`} />
      <path d="M18 92 L52 64 Q60 58 68 64 L102 92" fill={`url(#${id}d)`} opacity="0.55" />
      <path d="M17 40 Q18 34 26 34 L94 34 Q102 34 103 40 L66 68 Q60 72 54 68 Z" fill={`url(#${id}l)`} />
      <path d="M60 36 L60 66 M60 46 L72 40 M60 54 L76 46 M60 46 L48 40 M60 54 L44 46" stroke="#3e9b5a" strokeOpacity="0.6" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M22 44 L22 86" {...rim} />
      <circle cx="60" cy="70" r="7" fill={`url(#${id}t)`} />
      <ellipse cx="30" cy="48" rx="6" ry="2.8" fill={`url(#${id}s)`} transform="rotate(-70 30 48)" />
    </Svg>
  );
}

/** A watering can pouring a steady stream of drops: salaries paid by the second. */
export function StreamCan(p: P) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg {...p}>
      <Enamel id={id} />
      <path d="M78 52 L104 34 L108 40 L84 62 Z" fill={`url(#${id}d)`} />
      <ellipse cx="106" cy="37" rx="5" ry="7" fill={`url(#${id}l)`} transform="rotate(-35 106 37)" />
      <path d="M30 40 Q24 40 22 48 L18 66 Q17 72 23 72" stroke={`url(#${id}d)`} strokeWidth="7" fill="none" strokeLinecap="round" />
      <rect x="28" y="40" width="54" height="50" rx="16" fill={`url(#${id}b)`} />
      <rect x="28" y="40" width="54" height="12" rx="6" fill={`url(#${id}l)`} />
      <path d="M34 58 L34 82" {...rim} />
      <ellipse cx="42" cy="62" rx="5" ry="10" fill={`url(#${id}s)`} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} className="can-drop" style={{ animationDelay: `${i * 0.35}s` }} cx={108 - i * 1.5} cy={50 + i * 14} r={3.2 - i * 0.3} fill={`url(#${id}t)`} />
      ))}
    </Svg>
  );
}

/** An acorn with a small face: empty states, "nothing planted yet". */
export function Acorn(p: P) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg {...p}>
      <Enamel id={id} />
      <path d="M60 20 C62 14 66 12 70 13" stroke={`url(#${id}d)`} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M32 56 C32 86 46 104 60 106 C74 104 88 86 88 56 Z" fill={`url(#${id}l)`} />
      <path d="M26 54 C26 34 42 24 60 24 C78 24 94 34 94 54 C94 60 26 60 26 54 Z" fill={`url(#${id}d)`} />
      <path d="M34 44 C40 34 50 30 60 30" {...rim} />
      <ellipse cx="44" cy="72" rx="5" ry="10" fill={`url(#${id}s)`} />
      <circle cx="52" cy="76" r="2.6" fill={face} />
      <circle cx="68" cy="76" r="2.6" fill={face} />
      <path d="M56 84 Q60 87 64 84" stroke={face} strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </Svg>
  );
}
