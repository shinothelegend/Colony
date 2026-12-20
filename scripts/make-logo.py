# Generates docs/images/logo.svg: a tree whose canopy is hive cells (members); one amber cell is you.
import math
def hexpts(cx, cy, r):
    return " ".join(f"{cx + r*math.cos(math.radians(60*i-30)):.1f},{cy + r*math.sin(math.radians(60*i-30)):.1f}" for i in range(6))
def canopy(cx, cy, rows, r, colors, amber=None, gap=3.5):
    w, h, out = math.sqrt(3)*r, 1.5*r, []
    top = cy - (len(rows)-1)*h/2
    for i, n in enumerate(rows):
        t = i/(len(rows)-1)
        for j in range(n):
            x, y = cx + (j-(n-1)/2)*w, top + i*h
            fill = "#F2A93B" if amber == (i, j) else colors[min(len(colors)-1, int(t*len(colors)))]
            out.append(f'<polygon points="{hexpts(x, y, r-gap)}" fill="{fill}"/>')
    return "\n".join(out)
G = ["#B9E08A", "#8CCB6B", "#5FAE54", "#3F8F47", "#2C7340"]
S = ["#7FBF70", "#4F9E55", "#2F7B45"]
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Colony">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E5B3E"/><stop offset="1" stop-color="#0D2E1F"/></linearGradient>
<radialGradient id="glow" cx="50%" cy="38%" r="55%"><stop offset="0" stop-color="#C9F0A0" stop-opacity=".38"/><stop offset="1" stop-color="#C9F0A0" stop-opacity="0"/></radialGradient>
<linearGradient id="trunk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8A5A34"/><stop offset="1" stop-color="#5E3A20"/></linearGradient>
</defs>
<rect width="512" height="512" rx="112" fill="url(#bg)"/>
<rect width="512" height="512" rx="112" fill="url(#glow)"/>
<!-- side trees -->
<g opacity=".92">
<path d="M84 410 L84 364 L94 364 L94 410 Z" fill="#5E3A20"/>
{canopy(89, 338, [2,3,2], 19, S, gap=2.4)}
<path d="M418 410 L418 364 L428 364 L428 410 Z" fill="#5E3A20"/>
{canopy(423, 338, [2,3,2], 19, S, gap=2.4)}
</g>
<!-- main tree -->
<path d="M240 330 L240 424 Q240 436 226 440 L286 440 Q272 436 272 424 L272 330 Z" fill="url(#trunk)"/>
<path d="M256 392 L226 366 M256 380 L290 352" stroke="#5E3A20" stroke-width="9" stroke-linecap="round" fill="none"/>
{canopy(256, 188, [3,4,5,4,3], 35, G, amber=(2,3))}
<!-- ground -->
<path d="M72 440 Q256 424 440 440 L440 452 Q256 466 72 452 Z" fill="#3F8F47"/>
<path d="M72 446 Q256 432 440 446" stroke="#8CCB6B" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
</svg>'''
open("docs/images/logo.svg", "w", encoding="utf-8").write(svg)
