// The landing hero: two trees grow from the bottom of the screen and frame the word Colony. As you
// scroll, the word sinks into the meadow and the trees step apart, then the page continues below.
// The forest is a 2D canvas (forest/scene.ts); the visible canvas is WebGL, which draws that forest
// and bends it through the glass buttons (forest/glass.ts). Without WebGL the forest canvas is
// shown directly and the buttons get a plain translucent fill.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Glass, type GlassRect } from "./forest/glass.ts";
import { ForestScene } from "./forest/scene.ts";

export function ForestHero({ members }: { members: number | null }) {
  const wrap = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const word = useRef<HTMLHeadingElement>(null);
  const glassEls = useRef<(HTMLElement | null)[]>([]);
  const [rain, setRain] = useState(false);
  const rainRef = useRef(false);
  const [noGl, setNoGl] = useState(false);
  rainRef.current = rain;

  useEffect(() => {
    const st = stage.current, cv = glCanvas.current, w = wrap.current;
    if (!st || !cv || !w) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new ForestScene();
    // Dev only: lets the screenshot QA read the scene canvas, which never reaches the DOM.
    if (import.meta.env.DEV) (window as unknown as { __forest?: ForestScene }).__forest = scene;
    const glass = Glass.create(cv);
    if (!glass) {
      setNoGl(true);
      cv.style.display = "none";
      scene.canvas.className = "forest-canvas";
      scene.canvas.setAttribute("aria-hidden", "true");
      st.prepend(scene.canvas);
    }

    let W = 0, H = 0;
    const size = () => {
      if (st.clientWidth < 16 || st.clientHeight < 16) return;
      W = st.clientWidth;
      H = st.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, W < 720 ? 2 : 1.5);
      scene.resize(W, H, dpr);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    };
    size();

    // Pointer parallax and the press point on a glass button.
    let tx = 0, ty = 0, px = 0, py = 0, press = 0, pressTarget = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const cleanups: (() => void)[] = [];
    glassEls.current.forEach((el, i) => {
      if (!el || !glass) return;
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        glass.contact[0] = (e.clientX - r.left) / r.width;
        glass.contact[1] = 1 - (e.clientY - r.top) / r.height;
        glass.contact[2] = i + 1;
      };
      const down = () => (pressTarget = 1);
      const up = () => (pressTarget = 0);
      const leave = () => {
        pressTarget = 0;
        glass.contact[2] = 0;
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointerleave", leave);
      el.addEventListener("pointercancel", leave);
      el.addEventListener("lostpointercapture", leave);
      cleanups.push(() => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointerleave", leave);
        el.removeEventListener("pointercancel", leave);
        el.removeEventListener("lostpointercapture", leave);
      });
    });

    const start = performance.now();
    let raf = 0, visible = true, rainMix = 0;
    const progress = () => {
      const r = w.getBoundingClientRect();
      return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)));
    };
    const frame = (now: number) => {
      const clock = (now - start) / 1000;
      const p = reduced ? 0 : progress();
      px += (tx - px) * 0.05;
      py += (ty - py) * 0.05;
      press += (pressTarget - press) * 0.2;
      rainMix += ((rainRef.current ? 1 : 0) - rainMix) * 0.03;
      // The word sinks toward the meadow and settles; the call to action fades first.
      if (word.current) {
        const e = p * p * (3 - 2 * p);
        word.current.style.transform = `translate3d(0, ${(e * H * 0.36).toFixed(1)}px, 0) scale(${(1 - e * 0.22).toFixed(4)})`;
      }
      const op = Math.max(0, 1 - p * 2.6);
      st.querySelectorAll<HTMLElement>(".fades").forEach((el) => {
        el.style.opacity = String(op);
        el.style.visibility = op < 0.02 ? "hidden" : "";
      });
      scene.draw({ t: reduced ? 1e3 : clock, clock: reduced ? 0 : clock, scroll: p, px: reduced ? 0 : px, py: reduced ? 0 : py, rain: rainMix });
      if (glass) {
        const o = cv.getBoundingClientRect();
        const rects: GlassRect[] = glassEls.current.map((el) => {
          if (!el || op < 0.02) return { x: 0, y: 0, w: 0, h: 0 };
          const r = el.getBoundingClientRect();
          return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
        });
        glass.contact[3] = press;
        glass.render(scene.canvas, W, H, rects, clock, rainMix, [op, op, op, op]);
      }
      if (!reduced && visible) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const io = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = e.isIntersecting;
      if (visible && !was && !reduced) raf = requestAnimationFrame(frame);
    });
    io.observe(w);
    // With reduced motion nothing loops: redraw only when the page scrolls or resizes.
    const once = () => {
      if (reduced) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    };
    window.addEventListener("scroll", once, { passive: true });
    const ro = new ResizeObserver(() => {
      size();
      once();
    });
    ro.observe(st);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", once);
      cleanups.forEach((f) => f());
      glass?.dispose();
      scene.canvas.remove();
    };
  }, []);

  return (
    <section className={`forest${noGl ? " no-gl" : ""}`} ref={wrap} aria-label="Colony">
      <div className="forest-stage" ref={stage}>
        <canvas className="forest-canvas" ref={glCanvas} aria-hidden />
        <div className="forest-center">
          <h1 className="wordmark" ref={word}>
            {"Colony".split("").map((c, i) => (
              <span key={i} className="wm-letter" style={{ animationDelay: `${1.05 + i * 0.07}s` }}>
                {c}
              </span>
            ))}
          </h1>
          <div className="forest-fade fades">
            <p className="forest-tag">
              A bank that grows one member at a time. Every account lives inside a single Stellar contract, and you sign in
              with a passkey.
            </p>
            <div className="forest-ctas">
              <Link to="/join" className="glass-btn" ref={(el) => void (glassEls.current[0] = el)}>
                Open an account
              </Link>
              <Link to="/hive" className="glass-btn" ref={(el) => void (glassEls.current[1] = el)}>
                Explore the hive
              </Link>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="glass-btn glass-smoke weather fades"
          aria-pressed={rain}
          onClick={() => setRain((r) => !r)}
          ref={(el) => void (glassEls.current[2] = el)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {rain ? (
              <>
                <path d="M7 15a4 4 0 0 1 .6-7.9A5.5 5.5 0 0 1 18 8.5a3.5 3.5 0 0 1-.5 6.5" />
                <path d="M9 17l-1 3M13 17l-1 3M17 17l-1 3" />
              </>
            ) : (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
              </>
            )}
          </svg>
          {rain ? "Rain" : "Clear"}
        </button>
        {members != null && (
          <div className="forest-count fades">
            <span className="pulse-dot" /> {members.toLocaleString("en-US")} members on testnet
          </div>
        )}
        <div className="scroll-cue fades" aria-hidden>
          <span />
        </div>
      </div>
    </section>
  );
}
