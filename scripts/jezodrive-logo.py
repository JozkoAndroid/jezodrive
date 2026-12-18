#!/usr/bin/env python3
"""JezoDrive logo: writes the SVG files into customize/logo/.

    python3 scripts/jezodrive-logo.py [OUT_DIR]

Needs: pip install shapely fonttools brotli uharfbuzz

Every drawing is built from the same two parts:
  - the drive: one stroked outline (lid + body) and the line between them,
  - the jumping figure: one closed path + a round head, placed three times.
Units: the drive's outer edge is 100 wide and 80 tall. All colours are
currentColor, so the files follow the text colour (light and dark mode).
"""
import math
import os
import sys

from shapely import affinity
from shapely.geometry import Point, Polygon, LineString
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.path.join(ROOT, 'customize/fonts/BricolageGrotesque-latin.woff2')


def fmt(v):
    s = ('%.2f' % v).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


# ------------------------------------------------------------------ drive
DRIVE = dict(lid=(20.5, 79.5), junction=32.0, h=80.0, line_y=39.0,
             radii=(4.0, 4.0, 2.5, 7.5, 7.5, 2.5), dots=((21.5, 59.0), (40.0, 59.0)), dot_r=4.6)


def corner_arcs(pts, radii):
    """Closed polygon with arc-rounded corners -> SVG path data + sampled points."""
    n = len(pts)
    segs = []
    for i in range(n):
        p, a, b = pts[i], pts[i - 1], pts[(i + 1) % n]
        ux, uy = a[0] - p[0], a[1] - p[1]; lu = math.hypot(ux, uy); ux, uy = ux / lu, uy / lu
        vx, vy = b[0] - p[0], b[1] - p[1]; lv = math.hypot(vx, vy); vx, vy = vx / lv, vy / lv
        ang = math.acos(max(-1.0, min(1.0, ux * vx + uy * vy)))
        r = radii[i]
        d = r / math.tan(ang / 2)
        p1 = (p[0] + ux * d, p[1] + uy * d)
        p2 = (p[0] + vx * d, p[1] + vy * d)
        sweep = 1 if (ux * vy - uy * vx) < 0 else 0
        # arc centre, for sampling
        bx, by = ux + vx, uy + vy; lb = math.hypot(bx, by)
        c = (p[0] + bx / lb * r / math.sin(ang / 2), p[1] + by / lb * r / math.sin(ang / 2))
        segs.append((p1, p2, r, sweep, c))
    d = ['M%s %s' % (fmt(segs[0][1][0]), fmt(segs[0][1][1]))]
    sample = []
    for i in list(range(1, n)) + [0]:
        p1, p2, r, sw, c = segs[i]
        d.append('L%s %s' % (fmt(p1[0]), fmt(p1[1])))
        d.append('A%s %s 0 0 %d %s %s' % (fmt(r), fmt(r), sw, fmt(p2[0]), fmt(p2[1])))
        a1 = math.atan2(p1[1] - c[1], p1[0] - c[0]); a2 = math.atan2(p2[1] - c[1], p2[0] - c[0])
        da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
        for k in range(13):
            a = a1 + da * k / 12
            sample.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a)))
    d.append('Z')
    return ''.join(d), sample


def drive(t, dots=True, g=DRIVE):
    """Returns (svg elements, shapely geometry of the ink)."""
    x0, x1 = g['lid']; j = g['junction']; h = g['h']
    outer = Polygon([(x0, 0), (x1, 0), (100, j), (100, h), (0, h), (0, j)])
    centre = outer.buffer(-t / 2, join_style=2)
    cpts = list(centre.exterior.coords)[:-1]
    # order the centreline vertices like `outer` (start top-left, clockwise on screen)
    start = min(range(len(cpts)), key=lambda i: cpts[i][0] + cpts[i][1] * 3)
    cpts = cpts[start:] + cpts[:start]
    if cpts[1][1] > cpts[-1][1]:
        cpts = [cpts[0]] + cpts[1:][::-1]
    d, sample = corner_arcs(cpts, g['radii'])
    ly = g['line_y']
    line = 'M%s %sH%s' % (fmt(t / 2), fmt(ly), fmt(100 - t / 2))
    els = ('<g fill="none" stroke="currentColor" stroke-width="%s" stroke-linejoin="round" '
           'stroke-linecap="round"><path d="%s"/><path d="%s"/></g>' % (fmt(t), d, line))
    ink = [LineString(sample + [sample[0]]).buffer(t / 2),
           LineString([(t / 2, ly), (100 - t / 2, ly)]).buffer(t / 2)]
    if dots:
        r = g['dot_r']
        els += ''.join('<circle cx="%s" cy="%s" r="%s"/>' % (fmt(cx), fmt(cy), fmt(r))
                       for cx, cy in g['dots'])
        ink += [Point(c).buffer(r) for c in g['dots']]
    return els, unary_union(ink), outer


# ---------------------------------------------------------------- figure
# Upright figure, base tip at (0,0), y grows down. Segments:
# ('M', p) | ('C', c1, c2, p) | ('A', r, sweep, p)  (half-circle tips)
FIG = [
    ('M', (0, 0)),
    ('C', (-4.5, -8), (-9.5, -22), (-9.1, -37.5)),       # back, up to the raised arm
    ('C', (-8.7, -50), (-6.0, -60), (-5.4, -67.7)),
    ('A', 2.0, 1, (-1.4, -67.7)),                         # raised hand
    ('C', (-1.5, -60), (-1.2, -52), (1.7, -48.7)),       # inside of the raised arm
    ('C', (4.0, -46), (10, -45.5), (13.8, -48.7)),       # shoulders, under the head
    ('C', (20, -52.5), (28, -58.5), (36.4, -63.8)),      # top of the other arm
    ('A', 2.2, 1, (38.75, -60.08)),                       # other hand
    ('C', (33, -57), (27, -52), (22, -46.1)),            # under the arm
    ('C', (14, -33), (5, -10), (0, 0)),                  # front, down to the tip
]
HEAD = ((6.5, -55.6), 6.3)


def fig_matrix(x, y, rot, scale, mirror):
    r = math.radians(rot)
    ca, sa = math.cos(r), math.sin(r)
    sx = -scale if mirror else scale
    # point -> mirror/scale -> rotate (positive = clockwise on screen) -> move
    return (ca * sx, sa * sx, -sa * scale, ca * scale, x, y)


def apply(m, p):
    a, b, c, d, e, f = m
    return (a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f)


def arc_centre(p0, p1, r, sweep):
    mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]; L = math.hypot(dx, dy)
    hh = math.sqrt(max(0.0, r * r - (L / 2) ** 2))
    nx, ny = -dy / L, dx / L
    s = 1 if sweep == 0 else -1
    return (mx + s * nx * hh, my + s * ny * hh)


def figure(m, mirror, grow=0.0):
    """(path data, head (cx, cy, r), shapely polygon) for one placed figure."""
    k = math.sqrt(abs(m[0] * m[3] - m[1] * m[2]))
    d = []; pts = []; cur = None
    for seg in FIG:
        if seg[0] == 'M':
            cur = seg[1]; q = apply(m, cur); pts.append(q)
            d.append('M%s %s' % (fmt(q[0]), fmt(q[1])))
        elif seg[0] == 'C':
            c1, c2, p3 = seg[1:]
            for i in range(1, 25):
                s = i / 24; u = 1 - s
                pts.append(apply(m, (u ** 3 * cur[0] + 3 * u * u * s * c1[0] + 3 * u * s * s * c2[0] + s ** 3 * p3[0],
                                     u ** 3 * cur[1] + 3 * u * u * s * c1[1] + 3 * u * s * s * c2[1] + s ** 3 * p3[1])))
            d.append('C' + ' '.join('%s %s' % (fmt(q[0]), fmt(q[1])) for q in (apply(m, c1), apply(m, c2), apply(m, p3))))
            cur = p3
        else:
            r, sweep, p3 = seg[1], seg[2], seg[3]
            c = arc_centre(cur, p3, r, sweep)
            a1 = math.atan2(cur[1] - c[1], cur[0] - c[0]); a2 = math.atan2(p3[1] - c[1], p3[0] - c[0])
            da = a2 - a1
            if sweep == 1 and da < 0: da += 2 * math.pi
            if sweep == 0 and da > 0: da -= 2 * math.pi
            for i in range(1, 13):
                a = a1 + da * i / 12
                pts.append(apply(m, (c[0] + r * math.cos(a), c[1] + r * math.sin(a))))
            q = apply(m, p3)
            sw = (1 - sweep) if mirror else sweep
            d.append('A%s %s 0 0 %d %s %s' % (fmt(r * k), fmt(r * k), sw, fmt(q[0]), fmt(q[1])))
            cur = p3
    d.append('Z')
    poly = Polygon(pts).buffer(0)
    hc = apply(m, HEAD[0]); hr = HEAD[1] * k
    if grow:
        # thicker limbs for small sizes, but keep the gap around the head
        hr += grow * 0.5
        poly = poly.buffer(grow, join_style=1).difference(Point(hc).buffer(hr + 2.2 + grow * 0.3, 64))
    return ''.join(d), (hc[0], hc[1], hr), poly


def poly_path(g, tol=0.04):
    """Shapely (multi)polygon -> SVG path data (use fill-rule evenodd)."""
    g = g.simplify(tol)
    geoms = getattr(g, 'geoms', [g])
    out = []
    for p in geoms:
        for ring in [p.exterior] + list(p.interiors):
            c = list(ring.coords)[:-1]
            out.append('M' + 'L'.join('%s %s' % (fmt(x), fmt(y)) for x, y in c) + 'Z')
    return ''.join(out)


# Placements: ((tip x, tip y), rotation, scale, mirrored)
FULL = [((45.7, -2.4), 0, 1.0, False),
        ((-3.0, 31.0), -38, 1.0, True),
        ((101.2, 26.6), 47, 1.0, False)]


def compose(variant='filled', t=8.0, ts=None, dots=True, figs=FULL, grow=0.0, gap=3.0,
            drive_geo=DRIVE, pad=1.0, square=False):
    """Returns (svg, info). variant: 'filled' or 'outline'."""
    dels, dink, outer = drive(t, dots, drive_geo)
    parts = []; inks = [dink]
    keep_out = outer.buffer(gap)
    report = []
    for (x, y), rot, k, mir in figs:
        m = fig_matrix(x, y, rot, k, mir)
        d, (hx, hy, hr), poly = figure(m, mir, grow)
        head = Point(hx, hy).buffer(hr, 64)
        report.append(round(poly.distance(outer), 2))
        if variant == 'filled' and not grow and not poly.intersects(keep_out):
            parts.append('<path d="%s"/><circle cx="%s" cy="%s" r="%s"/>' % (d, fmt(hx), fmt(hy), fmt(hr)))
            inks += [poly, head]
            continue
        body = poly.difference(keep_out)
        if variant == 'outline':
            body = body.difference(body.buffer(-ts, join_style=1))
            head = head.difference(head.buffer(-ts, 64))
        parts.append('<path fill-rule="evenodd" d="%s"/>' % poly_path(unary_union([body, head])))
        inks += [body, head]
    ink = unary_union(inks)
    x0, y0, x1, y1 = ink.bounds
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad
    if square:
        w, h = x1 - x0, y1 - y0; s = max(w, h)
        x0 -= (s - w) / 2; y0 -= (s - h) / 2; x1, y1 = x0 + s, y0 + s
    vb = (x0, y0, x1 - x0, y1 - y0)
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s" fill="currentColor">%s%s</svg>'
           % (' '.join(fmt(v) for v in vb), dels, ''.join(parts)))
    return svg, dict(viewBox=vb, gaps=report, ink=ink)


# -------------------------------------------------------------- wordmark
def text_path(text, size):
    """Bricolage Grotesque ExtraBold (the font's default instance), kerned. -> (path d, width, cap)."""
    import uharfbuzz as hb
    from fontTools.ttLib import TTFont
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    data = open(FONT, 'rb').read()
    font = TTFont(FONT)
    upem = font['head'].unitsPerEm
    import io
    buf_ttf = io.BytesIO(); font.flavor = None; font.save(buf_ttf)
    hbfont = hb.Font(hb.Face(buf_ttf.getvalue()))
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    hb.shape(hbfont, buf, {'kern': True, 'liga': True})
    gs = font.getGlyphSet(); order = font.getGlyphOrder()
    s = size / upem
    x = 0; d = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        pen = SVGPathPen(gs, ntos=fmt)
        gs[name].draw(TransformPen(pen, (s, 0, 0, -s, (x + pos.x_offset) * s, -pos.y_offset * s)))
        d.append(pen.getCommands())
        x += pos.x_advance
    return ''.join(d), x * s, font['OS/2'].sCapHeight * s


def wordmark(variant='outline', t=8.0, ts=None, gap_units=26.0):
    svg, info = compose(variant, t=t, ts=ts)
    x0, y0, w, h = info['viewBox']
    inner = svg[svg.index('>') + 1:-len('</svg>')]
    cap = 80.0                       # cap height = drive height, like the reference
    d, width, capu = text_path('JezoDrive', cap * 1000 / 660)
    tx = x0 + w + gap_units
    base = 80.0                       # baseline on the drive's bottom edge
    ink_x1 = tx + width
    vb = (x0, y0, ink_x1 - x0 + 1, h)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s" fill="currentColor">%s'
            '<path transform="translate(%s %s)" d="%s"/></svg>'
            % (' '.join(fmt(v) for v in vb), inner, fmt(tx), fmt(base), d))


# --------------------------------------------------------------- favicon
FAV_DRIVE = dict(DRIVE, radii=(4.0, 4.0, 2.0, 7.0, 7.0, 2.0), line_y=40.0)
FAV_FIGS = [((46.5, -4.0), 0, 1.0, False),
            ((4.0, 19.0), -8, 1.0, True),
            ((96.5, 16.0), 16, 1.0, False)]
FAV16_FIGS = [((46.0, -5.0), 0, 1.05, False)]


INK, INK_DARK, ALERT = '#1b1810', '#edebe5', '#e5383b'


def inner(svg):
    """Children and viewBox of one of our <svg> strings."""
    vb = svg.split('viewBox="')[1].split('"')[0]
    return vb, svg[svg.index('>') + 1:svg.rindex('</svg>')]


def tab_icon(full, small, alert=False):
    """The browser-tab icon: full drawing, the 16 px drawing below 24 px,
    ink colour that follows the browser's light/dark setting, optional alert dot."""
    (vbf, f), (vbs, sm) = inner(full), inner(small)
    mask = dot = ''
    wrap = '%s'
    if alert:
        mask = ('<mask id="m"><rect width="100" height="100" fill="#fff"/>'
                '<circle cx="81" cy="81" r="25"/></mask>')
        dot = '<circle cx="81" cy="81" r="18" fill="%s"/>' % ALERT
        wrap = '<g mask="url(#m)">%s</g>'
    style = ('<style>:root{color:%s}.s{display:none}'
             '@media (prefers-color-scheme:dark){:root{color:%s}}'
             '@media (max-width:24px){.f{display:none}.s{display:inline}}</style>' % (INK, INK_DARK))
    body = ('<svg class="f" viewBox="%s" fill="currentColor">%s</svg>'
            '<svg class="s" viewBox="%s" fill="currentColor">%s</svg>' % (vbf, f, vbs, sm))
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">%s%s%s%s</svg>'
            % (style, mask, wrap % body, dot))


def patch(path, svg, cls):
    """Put `svg` between the jd-wordmark markers of a JS file."""
    a, b = '<!--jd-wordmark-->', '<!--/jd-wordmark-->'
    with open(path) as f:
        text = f.read()
    if a not in text:
        return False
    tag = svg.replace('<svg ', '<svg class="%s" role="img" aria-label="JezoDrive" ' % cls, 1)
    text = text[:text.index(a) + len(a)] + tag + text[text.index(b):]
    with open(path, 'w') as f:
        f.write(text)
    return True


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'customize/logo')
    os.makedirs(out, exist_ok=True)
    fav = compose('filled', t=12.0, dots=False, figs=FAV_FIGS, grow=1.4,
                  drive_geo=FAV_DRIVE, square=True, pad=0.5)[0]
    fav16 = compose('filled', t=15.0, dots=False, figs=FAV16_FIGS, grow=2.6,
                    drive_geo=FAV_DRIVE, square=True, pad=0.5)[0]
    files = {
        'icon-filled.svg': compose('filled')[0],
        'icon-outline.svg': compose('outline', ts=6.0)[0],
        'wordmark.svg': wordmark('filled'),
        'wordmark-outline.svg': wordmark('outline', ts=6.0),
        'favicon.svg': fav,
        'favicon-16.svg': fav16,
        'favicon-tab.svg': tab_icon(fav, fav16),
        'favicon-tab-alert.svg': tab_icon(fav, fav16, alert=True),
    }
    for name, svg in files.items():
        with open(os.path.join(out, name), 'w') as f:
            f.write(svg + '\n')
    print('gaps (drive to figures):', compose('filled')[1]['gaps'])
    print('wrote', ', '.join(files))
    if len(sys.argv) <= 1:
        # CryptPad shows this grey logo as an <img> (creation screen, user menu,
        # empty slide preview, 404 page); an <img> cannot use currentColor.
        with open(os.path.join(ROOT, 'customize/CryptPad_logo_grey.svg'), 'w') as f:
            f.write(files['wordmark.svg'].replace('currentColor', '#949494') + '\n')
        print('updated customize/CryptPad_logo_grey.svg')
        # The colour logos (About box, page footers, support messages, home): the
        # drawing in ink that follows the browser's light/dark setting.
        # width and height give the <img> an intrinsic size, which flex layouts need
        vb = inner(files['icon-filled.svg'])[0].split()
        icon = files['icon-filled.svg'].replace(
            '<svg ', '<svg width="%s" height="%s" ' % (vb[2], vb[3]), 1)
        cut = icon.index('>') + 1
        style = ('<style>:root{color:%s}'
                 '@media (prefers-color-scheme:dark){:root{color:%s}}</style>' % (INK, INK_DARK))
        for name in ('CryptPad_logo.svg', 'CryptPad_logo_hero.svg'):  # hero: home page
            with open(os.path.join(ROOT, 'customize', name), 'w') as f:
                f.write(icon[:cut] + style + icon[cut:] + '\n')
            print('updated customize/' + name)
        for js, cls in (('customize/loading.js', 'cp-loading-cryptofist'),
                        ('customize/pre-loading.js', 'placeholder-logo')):
            if patch(os.path.join(ROOT, js), files['wordmark.svg'], cls):
                print('updated', js)


if __name__ == '__main__':
    main()
