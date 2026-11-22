"""Redraw every piece of logo lettering from Gelasio (SIL Open Font Licence 1.1) instead of Georgia (Microsoft).

Each old letter / text run is measured where it sits today and the Gelasio version is fitted into the same box:
same height, same centre for the S and R, same width for SKILLROUTE and the motto. The crest shape, colours,
rules and the S/R spacing approved earlier are untouched.

  uv run --no-project --with fonttools==4.60.1 python tools/redraw_logo_letters.py

Font: tools/fonts/Gelasio[wght].ttf + tools/fonts/OFL.txt (Copyright 2022 The Gelasio Project Authors).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "tools" / "fonts" / "Gelasio[wght].ttf"
WORDMARK, MOTTO = "SKILLROUTE", "Diagnose · Practise · Master"
# file -> what each long text path is, in document order
FILES = {
    "static/index.html": ["S", "R"],
    "static/favicon.svg": ["S", "R"],
    "static/brand/skillroute-crest.svg": ["S", "R"],
    "static/brand/skillroute-crest-dark.svg": ["S", "R"],
    "static/brand/skillroute-lockup.svg": ["S", "R", WORDMARK, MOTTO],
    "static/brand/skillroute-lockup-dark.svg": ["S", "R", WORDMARK, MOTTO],
}
TEXT_PATH = re.compile(r'(<path\b[^>]*?\sd=")([^"]{300,})(")')


def instance(wght: int) -> TTFont:
    return instantiateVariableFont(TTFont(FONT), {"wght": wght})


BOLD, REGULAR = instance(700), instance(400)


def bbox_of_d(d: str):
    pen = BoundsPen(None)
    parse_path(d, pen)
    return pen.bounds                                   # SVG coordinates (y down)


def run_path(font: TTFont, text: str, tracking: float, transform) -> tuple[str, tuple]:
    """Draw text (font units, y up) through transform; return the SVG path and its bounds."""
    gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    svg, bounds = SVGPathPen(gs, ntos=lambda v: f"{v:.3f}".rstrip("0").rstrip(".")), BoundsPen(gs)
    x = 0.0
    for ch in text:
        name = cmap[ord(ch)]
        a, b, c, d_, e, f = transform
        t = (a, b, c, d_, a * x + e, d_ * 0 + f)
        gs[name].draw(TransformPen(svg, t))
        gs[name].draw(TransformPen(bounds, t))
        x += hmtx[name][0] + tracking
    return svg.getCommands(), bounds.bounds


def fit(font: TTFont, text: str, target) -> str:
    """Gelasio text fitted to target (x0, y0, x1, y1): same height; same width for runs, same centre for one letter."""
    tx0, ty0, tx1, ty1 = target
    _, (x0, y0, x1, y1) = run_path(font, text, 0.0, (1, 0, 0, -1, 0, 0))
    s = (ty1 - ty0) / (y1 - y0)
    tracking = 0.0
    if len(text) > 1:                                    # keep the run's full width: solve the letter spacing
        tracking = ((tx1 - tx0) / s - (x1 - x0)) / (len(text) - 1)
        _, (x0, y0, x1, y1) = run_path(font, text, tracking, (1, 0, 0, -1, 0, 0))
    dx = (tx0 + tx1) / 2 - s * (x0 + x1) / 2              # centre horizontally (equals left-align for runs)
    dy = ty0 - s * y0                                     # top of the new ink on the top of the old ink
    d, (nx0, ny0, nx1, ny1) = run_path(font, text, tracking, (s, 0, 0, -s, dx, dy))   # font y points up, SVG y points down
    return d, (round(nx0, 2), round(ny0, 2), round(nx1, 2), round(ny1, 2))


def main() -> None:
    for rel, pieces in FILES.items():
        path = ROOT / rel
        src = path.read_text(encoding="utf-8")
        found = [(m.group(1), m.group(2)) for m in TEXT_PATH.finditer(src)]
        if len(found) != len(pieces):
            sys.exit(f"{rel}: expected {len(pieces)} text paths, found {len(found)}")
        out, i = [], 0
        olds = [bbox_of_d(m[1]) for m in found]
        targets = list(olds)
        if pieces[:2] == ["S", "R"]:
            # keep the approved monogram balance: same S/R overlap and same centre of the pair in the shield;
            # each letter keeps Gelasio's own proportions
            (s0, _, s1, _), (r0, _, r1, _) = olds[0], olds[1]
            sw, rw = (fit(BOLD, ch, olds[k])[1] for k, ch in ((0, "S"), (1, "R")))
            sw, rw = sw[2] - sw[0], rw[2] - rw[0]
            overlap, centre = s1 - r0, (s0 + r1) / 2
            left = centre - (sw + rw - overlap) / 2
            ns0, nr0 = left, left + sw - overlap
            targets[0] = (ns0, olds[0][1], ns0 + sw, olds[0][3])
            targets[1] = (nr0, olds[1][1], nr0 + rw, olds[1][3])

        def swap(m):
            nonlocal i
            piece = pieces[i]
            old = targets[i]
            new_d, new_box = fit(REGULAR if piece == MOTTO else BOLD, piece, old)
            print(f"  {rel:42} {piece[:12]:12} old {tuple(round(v, 2) for v in old)}  new {new_box}")
            i += 1
            return m.group(1) + new_d + m.group(3)
        path.write_text(TEXT_PATH.sub(swap, src), encoding="utf-8")
        out.append(rel)
    print("done")


if __name__ == "__main__":
    main()
