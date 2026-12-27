"""Draw noshi designs 4, 5 and 6 from scratch (A4 landscape, 300 dpi).

    python3 script/build_designs.py

Writes app/assets/images/noshi/noshi{4,5,6}.jpg and their thumbnails.
Needs rsvg-convert (librsvg) and magick (ImageMagick).

This is original artwork: every line is geometry computed here, nothing is
traced. It replaced scans of printed noshi paper.
"""
import math
import subprocess
import tempfile
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "app/assets/images/noshi"

W, H = 3508, 2480
CX, CY = W / 2, H / 2

GOLD, RED, INDIGO = "#b3903a", "#d4342b", "#1f2f5c"
SILVER, YELLOW, PLUM = "#a3abae", "#e3b51e", "#4b2740"
GREEN = "#2f7d4f"


# --- geometry ---------------------------------------------------------------
def bspline(ctrl, step=24):
    """Smooth curve near the control points, straight where they line up."""
    p = [ctrl[0]] * 2 + list(ctrl) + [ctrl[-1]] * 2
    out = []
    for i in range(len(p) - 3):
        a, b, c, d = p[i : i + 4]
        for k in range(step):
            t = k / step
            w = ((1 - t) ** 3 / 6, (3 * t**3 - 6 * t**2 + 4) / 6,
                 (-3 * t**3 + 3 * t**2 + 3 * t + 1) / 6, t**3 / 6)
            out.append(tuple(sum(q[j] * m for q, m in zip((a, b, c, d), w)) for j in (0, 1)))
    out.append(ctrl[-1])
    return [q for i, q in enumerate(out) if i == 0 or math.dist(q, out[i - 1]) > 1.5]


def mirror(pts):
    return [(2 * CX - x, y) for x, y in pts]


def offset(pts, d):
    """The curve moved sideways by d (a number, or a function of 0..1)."""
    out, n = [], len(pts) - 1
    for i, (x, y) in enumerate(pts):
        ax, ay = pts[max(i - 1, 0)]
        bx, by = pts[min(i + 1, n)]
        l = math.hypot(bx - ax, by - ay) or 1
        k = d(i / n) if callable(d) else d
        out.append((x - (by - ay) / l * k, y + (bx - ax) / l * k))
    return out


def path(pts, close=False):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + ("Z" if close else "")


def line(pts, colour, width, cap="butt", extra=""):
    return (f'<path d="{path(pts)}" fill="none" stroke="{colour}" stroke-width="{width}" '
            f'stroke-linecap="{cap}" stroke-linejoin="round" {extra}/>')


def shape(pts, fill, stroke="none", width=0):
    return (f'<path d="{path(pts, True)}" fill="{fill}" stroke="{stroke}" '
            f'stroke-width="{width}" stroke-linejoin="round"/>')


# --- cords ------------------------------------------------------------------
class Band:
    """A flat bundle of cords following one curve."""

    def __init__(self, pts, colour, cords, pitch, width, spread=None):
        self.pts, self.colour, self.width = pts, colour, width
        self.cords, self.pitch = cords, pitch
        self.spread = spread or (lambda t: 1)
        self.half = (cords - 1) / 2 * pitch + width / 2

    def outline(self, a, b, extra=5):
        side = lambda k: offset(self.pts, lambda t: k * (self.half + extra) * self.spread(t))[a : b + 1]
        return side(-1) + side(1)[::-1]

    def draw(self, a=0, b=None):
        b = len(self.pts) - 1 if b is None else b
        parts = [shape(self.outline(a, b), "#fff")]
        for k in range(self.cords):
            d = (k - (self.cords - 1) / 2) * self.pitch
            parts.append(line(offset(self.pts, lambda t: d * self.spread(t))[a : b + 1],
                              self.colour, self.width))
        return "".join(parts)


def crossings(bands):
    segs = [(bi, i, b.pts[i], b.pts[i + 1]) for bi, b in enumerate(bands)
            for i in range(len(b.pts) - 1)]
    found = []
    for m, (bi, i, p, q) in enumerate(segs):
        for bj, j, r, s in segs[m + 1 :]:
            if bi == bj and abs(i - j) < 3:
                continue
            if max(p[0], q[0]) < min(r[0], s[0]) or max(r[0], s[0]) < min(p[0], q[0]):
                continue
            d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
            if abs(d) < 1e-9:
                continue
            t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
            u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
            if 0 <= t < 1 and 0 <= u < 1:
                angle = math.asin(min(1, abs(d) / (math.dist(p, q) * math.dist(r, s))))
                found.append(((bi, i + t), (bj, j + u), angle))
    return found


def weave(bands):
    """Draw bands so every one goes over, under, over, under along its length."""
    xs = crossings(bands)
    over = {}  # crossing -> which of its two visits is on top
    visits = {b: sorted((pos[1], c, side) for c, x in enumerate(xs)
                        for side, pos in enumerate(x[:2]) if pos[0] == b)
              for b in range(len(bands))}
    changed = True
    while len(over) < len(xs):
        if not changed:
            raise ValueError("curve cannot alternate")
        changed = False
        if not over:
            over[visits[0][0][1]] = visits[0][0][2]
            changed = True
        for v in visits.values():
            for (_, c, s), (_, c2, s2) in list(zip(v, v[1:])) + list(zip(v[1:], v)):
                if c in over and c2 not in over:
                    over[c2] = s2 if over[c] != s else 1 - s2
                    changed = True
    for v in visits.values():
        tops = [over[c] == s for _, c, s in v]
        assert all(a != b for a, b in zip(tops, tops[1:])), "weave does not alternate"
    out = [b.draw() for b in bands]
    for c, x in enumerate(xs):
        (bt, pos), (bu, _) = x[over[c]], x[1 - over[c]]
        top, under = bands[bt], bands[bu]
        ang = max(x[2], 0.35)

        def around(band, other, at):
            reach = (other.half + 12) / math.sin(ang) + (band.half + 12) / math.tan(ang)
            a = b = int(at)
            while a > 0 and math.dist(band.pts[a], band.pts[int(at)]) < reach:
                a -= 1
            while b < len(band.pts) - 1 and math.dist(band.pts[b], band.pts[int(at)]) < reach:
                b += 1
            return a, b

        clip = path(under.outline(*around(under, top, x[1 - over[c]][1]), 7), True)
        out.append(f'<clipPath id="x{c}"><path d="{clip}"/></clipPath>'
                   f'<g clip-path="url(#x{c})">{top.draw(*around(top, under, pos))}</g>')
    return "".join(out)


# --- drawing helpers --------------------------------------------------------
def place(pts, x, y, angle=0, scale=1):
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    return [(x + scale * (u * c - v * s), y + scale * (u * s + v * c)) for u, v in pts]


def leaf(length, width, belly=0.45, n=28):
    """A pointed petal from (0,0) up to (0,-length)."""
    def half(t):
        k = math.log(0.5) / math.log(belly)
        return width / 2 * math.sin(math.pi * t**k) ** 0.8
    ts = [i / n for i in range(n + 1)]
    return [(-half(t), -t * length) for t in ts] + [(half(t), -t * length) for t in ts[::-1]]


def petal(x, y, length, width, angle, colour=SILVER, veins=7, belly=0.42, stroke=5):
    out = [shape(place(leaf(length, width, belly), x, y, angle), "#fff", colour, stroke)]
    k = math.log(0.5) / math.log(belly)
    for v in range(veins):
        f = (v - (veins - 1) / 2) / ((veins + 1) / 2)
        lo = 0.40 + 0.16 * abs(f)
        pts = []
        for i in range(15):
            t = lo + (0.965 - 0.05 * abs(f) - lo) * i / 14
            pts.append((f * width / 2 * math.sin(math.pi * t**k) ** 0.8, -t * length))
        out.append(line(place(pts, x, y, angle), colour, 3.4, "round"))
    return "".join(out)


def blossom(x, y, r, angle=0, petals="#fff", heart=RED, edge=GOLD):
    out = []
    for i in range(5):
        a = math.radians(angle + i * 72 - 90)
        out.append(f'<circle cx="{x + r * .56 * math.cos(a):.1f}" cy="{y + r * .56 * math.sin(a):.1f}" '
                   f'r="{r * .43:.1f}" fill="{petals}" stroke="{edge}" stroke-width="3.5"/>')
    out.append(f'<circle cx="{x}" cy="{y}" r="{r * .5:.1f}" fill="{petals}"/>')
    for i in range(10):
        a = math.radians(angle + i * 36 - 90)
        far = r * (0.62 if i % 2 == 0 else 0.42)
        ex, ey = x + far * math.cos(a), y + far * math.sin(a)
        out.append(line([(x, y), (ex, ey)], heart, 3))
        out.append(f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="4.2" fill="{heart}"/>')
    out.append(f'<circle cx="{x}" cy="{y}" r="{r * .13:.1f}" fill="{heart}"/>')
    return "".join(out)


def document(body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
            f'<rect width="{W}" height="{H}" fill="#fff"/>{body}</svg>')


# --- 4: celebration bow with a crane ornament -------------------------------
def crane(x, y, scale, angle):
    """A crane gliding to the left, wings raised."""
    out = []

    def add(pts, fill="#fff", stroke=GOLD, width=3.5):
        out.append(shape(place(pts, x, y, angle, scale), fill, stroke, width))

    def fan(ox, oy, start, end, count, longest, shortest, black):
        for i in range(count):
            t = i / (count - 1)
            a = start + (end - start) * t
            l = longest + (shortest - longest) * t
            f = place(leaf(l, 30, 0.62), ox, oy, a)
            add(f, "#20242c" if i < black else "#fff")
        # coverts: a shorter white layer over the feather roots
        for i in range(count - 2):
            t = i / (count - 3)
            a = start + (end - start) * (t * 0.9 + 0.05)
            add(place(leaf((longest + (shortest - longest) * t) * 0.55, 30, 0.6), ox, oy, a))

    # legs and tail trail behind
    for d in (0, 9):
        out.append(line(place([(60, 8 + d), (205, 26 + d)], x, y, angle, scale), GOLD, 4, "round"))
    for i, a in enumerate((78, 90, 102)):
        add(place(leaf(92, 26, 0.6), 48, 2, a), "#20242c" if i == 1 else "#fff")
    fan(12, -8, 62, 8, 8, 170, 120, 3)          # far wing
    # body, neck and head in one outline
    spine = bspline([(78, 8), (30, 4), (-30, 6), (-80, 12), (-120, -8), (-158, -12), (-176, -8)], 16)
    w = lambda t: 2 + 30 * math.exp(-((t - 0.22) / 0.2) ** 2) + 6 * math.exp(-((t - 0.95) / 0.07) ** 2) + 4 * (1 - t)
    add(offset(spine, lambda t: w(t)) + offset(spine, lambda t: -w(t))[::-1])
    add([(-172, -14), (-172, -2), (-222, 0)], GOLD, GOLD, 1)
    out.append(line(place([(-160, -19), (-174, -15)], x, y, angle, scale), RED, 8, "round"))
    fan(-6, -2, -58, 26, 9, 205, 118, 3)        # near wing
    return "".join(out)


def ornament(x, y, scale=1.0):
    """The folded 熨斗 at the top right: red and white paper round a gold strip."""
    top, bottom = 0, 860
    body = [(0, top), (170, 150), (108, 770), (0, bottom), (-108, 770), (-170, 150)]
    o = ['<clipPath id="body"><path d="%s"/></clipPath>' % path(body, True)]
    o.append(shape(body, INDIGO))
    o.append('<g clip-path="url(#body)">')
    # seigaiha waves along the foot
    r = 46
    for row in range(9):
        for col in range(-4, 5):
            wx, wy = col * 2 * r + (r if row % 2 else 0), 545 + row * r * 0.52
            for k, c in ((1, GOLD), (0.9, INDIGO), (0.68, GOLD), (0.58, INDIGO), (0.36, GOLD), (0.26, INDIGO)):
                o.append(f'<circle cx="{wx}" cy="{wy + r}" r="{r * k:.1f}" fill="{c}"/>')
    # rising sun behind the crane
    o.append(f'<circle cx="34" cy="395" r="104" fill="{RED}"/>')
    # gold mist bands
    for mx, my, ml in ((-150, 470, 190), (-20, 500, 200), (-175, 505, 95)):
        o.append(line([(mx, my), (mx + ml, my)], "#e9c869", 15, "round"))
    # folded paper at the head: three layers crossing right over left
    for dy, c in ((92, "#fff"), (72, GOLD), (62, "#fff"), (40, RED)):
        o.append(shape([(-200, -60), (200, -60), (200, 98 + dy), (0, 225 + dy), (-200, 98 + dy)], c))
    o.append(line([(0, 265), (200, 138)], GOLD, 5) + line([(0, 265), (-200, 138)], GOLD, 5))
    # the strip itself
    for i in range(5):
        o.append(shape([(-36 + i * 15, 118), (-24 + i * 15, 118), (-24 + i * 15, 222), (-36 + i * 15, 222)],
                       "#f0cf6a", GOLD, 2.5))
    o.append(shape([(-200, 98), (0, 225), (200, 98), (200, 130), (0, 257), (-200, 130)], RED))
    o.append(line([(-200, 98), (0, 225), (200, 98)], "#f0cf6a", 5))
    # folded foot
    for dy, c in ((0, "#fff"), (12, GOLD), (22, RED)):
        o.append(shape([(-200, 830 + dy), (0, 712 + dy), (200, 830 + dy), (200, 900), (-200, 900)], c))
    o.append("</g>")
    o.append(f'<path d="{path(body, True)}" fill="none" stroke="{GOLD}" stroke-width="8" stroke-linejoin="round"/>')
    o.append(blossom(-88, 640, 44, 12) + blossom(-34, 700, 30, 40) + blossom(84, 610, 27, 0))
    o.append(crane(4, 418, 0.93, 8))
    return f'<g transform="translate({x} {y}) scale({scale})">{"".join(o)}</g>'


def design4():
    n, pitch, w = 7, 15, 6.5
    straight = lambda x0, x1: [(x0, CY), (x1, CY)]
    loop = bspline([(CX + 5, CY + 8), (CX + 90, CY - 70), (CX + 205, CY - 230), (CX + 330, CY - 420),
                    (CX + 520, CY - 470), (CX + 600, CY - 330), (CX + 510, CY - 175),
                    (CX + 270, CY - 60), (CX + 110, CY + 5), (CX + 5, CY + 14)])
    tail = bspline([(CX - 5, CY), (CX - 90, CY + 52), (CX - 215, CY + 125), (CX - 375, CY + 200), (CX - 530, CY + 245)])
    ease = lambda t: t * t * (3 - 2 * t)
    pinch = lambda t: 0.55 + 0.45 * ease(min(1, min(t, 1 - t) / 0.3))
    flare = lambda t: 0.6 + 0.62 * t
    band = lambda p, c, s=None: Band(p, c, n, pitch, w, s).draw()
    out = [band(straight(130, CX), GOLD), band(straight(CX, W - 130), RED)]
    out += [band(tail, RED, flare), band(mirror(tail), GOLD, flare)]
    out += [band(mirror(loop), GOLD, pinch), band(loop, RED, pinch)]
    # the wrap: cords bulging slightly round the middle
    k = 6
    outer = 58
    edge = [(CX + s * (outer + 9 - 7 * abs(v)), CY + 74 * v) for s, vs in
            ((-1, [-1, -.5, 0, .5, 1]), (1, [1, .5, 0, -.5, -1])) for v in vs]
    out.append(shape(edge, "#fff"))
    for i in range(k):
        f = (i - (k - 1) / 2) / ((k - 1) / 2)
        pts = [(CX + f * (outer - 7 * v * v), CY + 72 * v) for v in [j / 10 for j in range(-10, 11)]]
        out.append(line(pts, GOLD if i < k / 2 else RED, 7.5))
    out.append(ornament(2510, 170, 0.9))
    return document("".join(out))


# --- 5: silver and yellow awaji knot ----------------------------------------
def design5():
    p = lambda x, y: (CX + x, CY + y)
    silver = bspline([(130, CY), (600, CY), (1000, CY), p(-440, 0), p(-270, 4), p(-125, 0), p(25, -90),
                      p(155, -205), p(350, -222), p(465, -50), p(410, 155), p(220, 213), p(50, 98),
                      p(-90, -57), p(-240, -215), p(-370, -400), p(-445, -580), p(-468, -690)])
    bands = [Band(silver, SILVER, 5, 16, 8.5), Band(mirror(silver), YELLOW, 5, 16, 8.5)]
    return document(weave(bands))


# --- 6: lotus, for Buddhist memorials ---------------------------------------
def lotus_leaf(x, y, rx, ry, tilt, colour=GREEN, seed=0):
    def rim(a):
        return 1 + 0.045 * math.sin(5 * a + seed) + 0.03 * math.sin(9 * a + 2 * seed)
    pts = [(rx * rim(a) * math.cos(a), ry * rim(a) * math.sin(a))
           for a in (math.tau * i / 180 for i in range(180))]
    hub = (-rx * 0.08, -ry * 0.12)
    out = [shape(place(pts, x, y, tilt), colour)]
    veins = 15
    for i in range(veins):
        a = math.tau * i / veins + 0.1
        ex, ey = rx * 0.9 * math.cos(a), ry * 0.9 * math.sin(a)
        at = lambda t, bend=0: (hub[0] + (ex - hub[0]) * t - bend * math.sin(a) * rx * t * t,
                                hub[1] + (ey - hub[1]) * t + bend * math.cos(a) * ry * t * t)
        out.append(line(place([at(0.1 + 0.52 * k / 8) for k in range(9)], x, y, tilt), "#fff", 6, "round"))
        for b in (-1, 1):
            fork = [at(0.62 + 0.33 * k / 8) for k in range(9)]
            fork = [(u - b * math.sin(a) * rx * 0.10 * (k / 8) ** 1.3, v + b * math.cos(a) * ry * 0.10 * (k / 8) ** 1.3)
                    for k, (u, v) in enumerate(fork)]
            out.append(line(place(fork, x, y, tilt), "#fff", 4, "round"))
    hx, hy = place([hub], x, y, tilt)[0]
    out.append(f'<ellipse cx="{hx:.1f}" cy="{hy:.1f}" rx="{rx * .05:.1f}" ry="{ry * .06:.1f}" fill="#fff" '
               f'transform="rotate({tilt} {hx:.1f} {hy:.1f})"/>')
    return "".join(out)


def stem(pts, colour, width=15):
    curve = bspline(pts)
    out = [line(curve, "#fff", width + 12), line(curve, colour, width, "round")]
    for i in range(14, len(curve) - 10, 17):   # little thorns
        side = 1 if (i // 17) % 2 else -1
        q = offset(curve, side * (width / 2 + 7))[i]
        out.append(line([curve[i], q], colour, 4, "round"))
    return "".join(out)


def ripple(x, y, rx, ry, rings, gap):
    out = []
    for k in range(rings):
        f = 1 + k * gap
        # broken rings read as moving water
        for a0, a1 in ((15 + 9 * k, 158 - 5 * k), (186 + 6 * k, 338 - 8 * k)):
            pts = [(x + rx * f * math.cos(math.radians(a)), y + ry * f * math.sin(math.radians(a)))
                   for a in range(a0, a1, 2)]
            out.append(line(pts, SILVER, 5, "round"))
    return "".join(out)


def lotus(x, y, s):
    o = []
    P = lambda dx, dy, l, w, a, **k: o.append(petal(x + dx * s, y + dy * s, l * s, w * s, a, **k))
    for a in (-36, 36, -17, 17, 0):
        P(a * 1.2, -20, 268 - abs(a) * 0.5, 112, a)
    for a in (-64, 64):
        P(a * 0.7, 0, 262, 112, a)
    # seed head
    o.append(f'<ellipse cx="{x}" cy="{y - 118 * s}" rx="{70 * s}" ry="{30 * s}" fill="{GREEN}"/>')
    for i, (u, v) in enumerate(((-40, 0), (-14, -10), (14, -10), (40, 0), (-20, 10), (20, 10))):
        o.append(f'<circle cx="{x + u * s}" cy="{y + (v - 118) * s}" r="{5 * s}" fill="#fff"/>')
    for a in (-88, 88):
        P(a * 0.35, 14, 258, 100, a)
    for a in (-46, 46):
        P(a * 0.9, 22, 208, 116, a)
    P(-38, 30, 186, 116, -26)
    P(38, 30, 186, 116, 26)
    P(0, 40, 170, 124, 0)
    for a in (-112, 112):
        P(a * 0.22, 16, 176, 84, a)
    return "".join(o)


def bud(x, y, s, tilt):
    o = []
    for dx, l, w, a in ((-20, 205, 92, -10), (20, 205, 92, 10), (0, 224, 98, 0), (-34, 150, 88, -17), (34, 150, 88, 17), (0, 138, 96, 0)):
        bx, by = place([(dx * s * 0.5, 0)], x, y, tilt)[0]
        o.append(petal(bx, by, l * s, w * s, a + tilt))
    return "".join(o)


def design6():
    p = lambda x, y: (CX + x, CY + y)
    silver = bspline([(130, CY), (700, CY), (1200, CY), p(-370, 0), p(-250, 6), p(-120, 38), p(0, 112),
                      p(120, 180), p(275, 145), p(330, -20), p(265, -185), p(125, -205), p(0, -118),
                      p(-130, -66), p(-275, -140), p(-390, -310), p(-445, -520), p(-455, -690)])
    knot = weave([Band(silver, SILVER, 7, 12, 5.5), Band(mirror(silver), PLUM, 7, 12, 5.5)])
    o = [ripple(2790, 2165, 330, 52, 4, 0.3), ripple(2330, 2290, 90, 15, 3, 0.55)]
    # everything sits right of the names, which are centred on the sheet
    o.append(stem([(3040, 2140), (3052, 1800), (3030, 1400), (3060, 1000), (3085, 860)], SILVER, 14))
    o.append(stem([(2905, 2170), (2925, 1980), (2900, 1800)], GREEN, 17))
    o.append(bud(3087, 868, 1.15, 7))
    o.append(knot)
    o.append(lotus_leaf(2910, 1730, 350, 235, -14, seed=1.1))
    o.append(stem([(2590, 2190), (2570, 2000), (2580, 1800)], SILVER, 15))
    o.append(lotus(2580, 1760, 1.12))
    # one fallen petal on the water
    o.append(petal(2390, 2277, 128, 58, -74, veins=5))
    return document("".join(o))


def export(number, svg):
    with tempfile.TemporaryDirectory() as tmp:
        source, png = Path(tmp) / "design.svg", Path(tmp) / "design.png"
        source.write_text(svg)
        subprocess.run(["rsvg-convert", "-w", str(W), source, "-o", png], check=True)
        subprocess.run(["magick", png, "-strip", "-density", "300", "-units", "PixelsPerInch",
                        "-quality", "90", OUT / f"noshi{number}.jpg"], check=True)
        subprocess.run(["magick", png, "-strip", "-resize", "480x", "-quality", "82",
                        OUT / f"thumbs/noshi{number}-thumb.jpg"], check=True)


if __name__ == "__main__":
    for number, draw in ((4, design4), (5, design5), (6, design6)):
        export(number, draw())
