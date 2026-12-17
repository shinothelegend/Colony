import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

// The page transition: when you follow a link inside Colony, three layers of forest rise from the
// bottom of the screen while a tree grows up in the middle of them. The new page is put in place
// behind the trees, then the forest sinks back down. Back and forward, outside links, new-tab
// clicks and reduced motion all skip it.

const COVER_MS = 680;
const REVEAL_MS = 760;

/** A canopy edge of round crowns along the top of a 1440 × 200 box, filled down to the bottom. */
function crowns(seed: number, base: number, size: number) {
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  let d = `M-20 200 L-20 ${base}`;
  let x = -20;
  while (x < 1480) {
    const w = size * (0.7 + rnd() * 0.8);
    const lift = size * (0.2 + rnd() * 0.7);
    d += ` Q${(x + w * 0.1).toFixed(0)} ${(base - lift * 1.4).toFixed(0)} ${(x + w * 0.5).toFixed(0)} ${(base - lift * 1.3).toFixed(0)}`;
    d += ` Q${(x + w * 0.9).toFixed(0)} ${(base - lift * 1.2).toFixed(0)} ${(x + w).toFixed(0)} ${base + (rnd() - 0.5) * 16}`;
    x += w;
  }
  return `${d} L1480 200 Z`;
}

const EDGES = [crowns(5, 150, 120), crowns(9, 160, 105), crowns(13, 170, 90)];

export function ForestWipe() {
  const nav = useNavigate();
  const [phase, setPhase] = useState<"idle" | "cover" | "reveal">("idle");
  const busy = useRef(false);
  // The router's navigate changes identity on every navigation; keep the latest in a ref so the
  // listener (and its timers) live for the whole session instead of being torn down mid-wipe.
  const navRef = useRef(nav);
  navRef.current = nav;

  useEffect(() => {
    const timers: number[] = [];
    const go = (to: string) => {
      busy.current = true;
      setPhase("cover");
      timers.push(
        window.setTimeout(() => {
          navRef.current(to);
          window.scrollTo(0, 0);
          setPhase("reveal");
          timers.push(
            window.setTimeout(() => {
              setPhase("idle");
              busy.current = false;
            }, REVEAL_MS),
          );
        }, COVER_MS),
      );
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      // Runs before React's handler, so the router link sees the default prevented and stays put.
      e.preventDefault();
      if (!busy.current) go(url.pathname + url.search + url.hash);
    };
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className={`wipe wipe-${phase}`} aria-hidden>
      {EDGES.map((d, i) => (
        <div key={i} className={`wipe-layer wl${i}`}>
          <svg viewBox="0 0 1440 200" preserveAspectRatio="none">
            <path d={d} />
          </svg>
          {i === 2 && (
            <svg className="wipe-tree" viewBox="0 0 240 300">
              <path className="wt-trunk" d="M120 300 C118 250 124 210 120 160 C117 125 112 110 104 92" />
              <path className="wt-trunk wt-b1" d="M120 196 C 140 180 156 168 170 150" />
              <path className="wt-trunk wt-b2" d="M119 170 C 100 156 86 148 70 132" />
              <defs>
                <filter id="wt-leafy" x="-20%" y="-20%" width="140%" height="140%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="2" seed="4" />
                  <feDisplacementMap in="SourceGraphic" scale="10" />
                </filter>
                <radialGradient id="wt-lit" cx="0.35" cy="0.3" r="0.75">
                  <stop offset="0" stopColor="#c4e88c" />
                  <stop offset="0.55" stopColor="#5fae55" />
                  <stop offset="1" stopColor="#1e5e2e" />
                </radialGradient>
                <radialGradient id="wt-deep" cx="0.35" cy="0.3" r="0.75">
                  <stop offset="0" stopColor="#4fa352" />
                  <stop offset="1" stopColor="#0e3622" />
                </radialGradient>
              </defs>
              <g className="wt-crown" filter="url(#wt-leafy)">
                <circle cx="70" cy="118" r="34" fill="url(#wt-deep)" />
                <circle cx="172" cy="132" r="36" fill="url(#wt-deep)" />
                <circle cx="104" cy="78" r="46" fill="url(#wt-lit)" />
                <circle cx="152" cy="94" r="38" fill="url(#wt-lit)" />
                <circle cx="62" cy="96" r="26" fill="url(#wt-lit)" />
                <circle cx="130" cy="48" r="32" fill="url(#wt-lit)" />
                <circle cx="186" cy="108" r="22" fill="url(#wt-lit)" />
              </g>
            </svg>
          )}
        </div>
      ))}
    </div>
  );
}
