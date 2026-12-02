# -*- coding: utf-8 -*-
"""Contorno simplificado de Australia (coordenadas lon/lat aproximadas) → _src/_map-australia.svg
   con marcadores de ciudad.  python _map_svg.py
"""
import io, os, math

ROOT = os.path.dirname(os.path.abspath(__file__))
COAST = [  # sentido horario desde Cape York
    (142.5, -10.7), (143.4, -12.6), (143.8, -14.5), (145.3, -15.6), (145.4, -16.9), (146.3, -18.6), (146.8, -19.3),
    (148.2, -20.3), (149.2, -21.1), (150.0, -22.3), (150.8, -23.4), (151.9, -24.4), (153.0, -25.3), (153.1, -26.5),
    (153.4, -27.5), (153.6, -28.6), (153.2, -30.2), (152.9, -31.4), (152.2, -32.7), (151.2, -33.9), (150.7, -35.0),
    (150.1, -36.4), (149.9, -37.6), (148.5, -37.8), (147.0, -38.6), (146.3, -38.9), (145.4, -38.3), (144.9, -37.8),
    (144.5, -38.3), (143.5, -38.8), (142.2, -38.4), (141.0, -38.1), (140.4, -37.8), (139.8, -36.9), (139.5, -35.6),
    (138.5, -35.6), (138.6, -34.9), (137.9, -34.0), (137.8, -33.2), (137.5, -33.9), (136.8, -34.4), (135.9, -34.9),
    (135.4, -34.2), (134.6, -33.2), (134.1, -32.8), (133.0, -32.1), (132.0, -32.0), (130.0, -31.6), (128.0, -31.9),
    (126.0, -32.3), (124.0, -33.9), (122.0, -33.9), (120.0, -34.0), (118.5, -34.8), (117.9, -35.0), (116.5, -35.0),
    (115.1, -34.4), (115.0, -33.5), (115.7, -32.6), (115.9, -32.0), (115.7, -31.2), (115.1, -30.0), (114.6, -28.8),
    (114.0, -27.6), (113.4, -26.0), (113.5, -24.9), (113.7, -24.0), (114.1, -21.9), (115.0, -21.6), (116.7, -20.7),
    (118.6, -20.3), (120.0, -19.6), (121.8, -18.0), (122.3, -17.2), (123.5, -17.0), (124.0, -16.3), (125.0, -15.4),
    (126.0, -14.2), (126.9, -13.8), (128.0, -14.6), (129.0, -14.9), (129.6, -14.0), (130.3, -12.6), (130.8, -12.4),
    (131.5, -11.8), (132.5, -11.4), (133.5, -11.7), (135.0, -12.0), (136.0, -12.2), (136.7, -12.9), (136.6, -13.8),
    (135.8, -14.9), (136.8, -15.9), (138.0, -16.9), (139.0, -17.5), (140.0, -17.7), (140.9, -17.5), (141.5, -15.0),
    (141.7, -13.5), (141.9, -12.7), (142.2, -11.5),
]
TAS = [(144.6, -40.9), (146.3, -41.1), (147.9, -40.8), (148.3, -42.3), (147.7, -43.2), (147.0, -43.5), (146.0, -43.5),
       (145.3, -42.4), (144.7, -41.5)]
CITIES = [('Adelaide', 138.6, -34.9), ('Sydney', 151.2, -33.9), ('Brisbane', 153.0, -27.5), ('Perth', 115.9, -32.0)]

# New Zealand (simplified, clockwise). North Island from Cape Reinga, South Island from Cape Farewell.
NZ_NORTH = [
    (172.68, -34.42), (173.05, -34.40), (173.40, -34.80), (174.10, -35.15), (174.35, -35.50), (174.55, -35.85),
    (174.75, -36.35), (174.80, -36.65), (174.95, -36.88), (175.35, -37.15), (175.40, -36.80), (175.50, -36.47),
    (175.85, -36.80), (175.95, -37.20), (175.95, -37.40), (176.17, -37.65), (176.90, -37.90), (177.70, -37.90),
    (178.55, -37.69), (178.30, -38.30), (178.00, -38.67), (177.90, -39.15), (177.40, -39.05), (176.92, -39.49),
    (177.10, -39.65), (176.75, -40.10), (176.62, -40.50), (176.23, -40.90), (175.70, -41.35), (175.29, -41.61),
    (175.00, -41.40), (174.78, -41.35), (174.60, -41.25), (174.95, -40.90), (175.20, -40.45), (175.00, -39.95),
    (174.48, -39.76), (173.76, -39.27), (174.07, -39.06), (174.60, -38.60), (174.78, -38.07), (174.85, -37.80),
    (174.55, -37.05), (174.40, -36.82), (174.20, -36.40), (173.70, -35.90), (173.37, -35.53), (173.10, -35.15),
    (172.85, -34.75),
]
NZ_SOUTH = [
    (172.65, -40.50), (172.95, -40.52), (172.85, -40.85), (173.05, -41.00), (173.28, -41.27), (173.75, -40.95),
    (174.05, -40.75), (174.35, -41.15), (174.25, -41.75), (173.70, -42.42), (173.20, -42.90), (172.75, -43.25),
    (173.10, -43.80), (172.70, -43.85), (172.25, -43.95), (171.55, -44.25), (171.25, -44.40), (170.97, -45.10),
    (170.75, -45.85), (170.20, -46.15), (169.65, -46.60), (168.85, -46.65), (168.35, -46.60), (167.75, -46.30),
    (166.95, -46.15), (166.45, -45.75), (166.70, -45.25), (167.30, -44.70), (168.10, -44.05), (168.95, -43.70),
    (169.80, -43.25), (170.55, -42.95), (171.20, -42.45), (171.45, -41.75), (171.95, -41.30), (172.10, -40.85),
]
NZ_STEWART = [(167.45, -46.75), (167.95, -46.70), (168.25, -46.95), (168.00, -47.25), (167.55, -47.15)]
AUCKLAND = ('Auckland', 174.76, -36.85)

KX = math.cos(math.radians(27))


def proj(lon, lat):
    return ((lon - 112.0) * KX * 10, (-lat - 10.0) * 10)


KX_NZ = math.cos(math.radians(41))


def proj_nz(lon, lat):
    return ((lon - 166.0) * KX_NZ * 28, (-lat - 34.0) * 28)


def path(pts, pr=proj):
    return 'M' + ' '.join('%.1f %.1f' % pr(*p) for p in pts) + 'Z'


def city(i, n, lon, lat, pr=proj, r_ring=14, r_dot=6, side='r'):
    """City marker + a label (hidden by default; .map-focus shows the focused city's label)."""
    x, y = pr(lon, lat)
    tx, anchor = (x + 14, 'start') if side == 'r' else (x - 14, 'end')
    return ('<g class="city c-%s" style="--i:%d"><circle class="ring" cx="%.1f" cy="%.1f" r="%d"/><circle class="dot" cx="%.1f" cy="%.1f" r="%d"/>'
            '<text class="lbl" x="%.1f" y="%.1f" text-anchor="%s">%s</text></g>') % (n.lower(), i, x, y, r_ring, x, y, r_dot, tx, y + 5, anchor, n)


LABEL_SIDE = {'Adelaide': 'l', 'Sydney': 'l', 'Brisbane': 'l', 'Perth': 'r', 'Auckland': 'l'}


def write(name, svg):
    io.open(os.path.join(ROOT, '_src', name), 'w', encoding='utf-8', newline='\n').write('\n'.join(svg))


# 1 · Australia (home, contact, the four Australian city pages and Across Australia)
w, h = proj(154.5, -44.5)
out = ['<svg class="aus" viewBox="-8 -6 %.0f %.0f" role="img" aria-labelledby="aus-t"><title id="aus-t">Map of Australia with our service cities</title>' % (w + 16, h + 12)]
out.append('<path class="land" d="%s"/>' % path(COAST))
out.append('<path class="land" d="%s"/>' % path(TAS))
for i, (n, lon, lat) in enumerate(CITIES):
    out.append(city(i, n, lon, lat, side=LABEL_SIDE[n]))
out.append('</svg>')
write('_map-australia.svg', out)

# 2 · Australia + New Zealand (service-areas hub): same projection, extended east to fit New Zealand
w2, h2 = proj(179.2, -47.6)
out = ['<svg class="aus anz" viewBox="-8 -6 %.0f %.0f" role="img" aria-labelledby="anz-t"><title id="anz-t">Map of Australia and New Zealand with our service areas: Adelaide, Sydney, Brisbane, Perth and Auckland</title>' % (w2 + 16, h2 + 12)]
for pts in (COAST, TAS, NZ_NORTH, NZ_SOUTH, NZ_STEWART):
    out.append('<path class="land" d="%s"/>' % path(pts))
for i, (n, lon, lat) in enumerate(CITIES + [AUCKLAND]):
    out.append(city(i, n, lon, lat, side=LABEL_SIDE[n]))
out.append('</svg>')
write('_map-anz.svg', out)

# 3 · New Zealand only (Auckland page)
w3, h3 = proj_nz(179.0, -47.6)
out = ['<svg class="aus nz" viewBox="-10 -10 %.0f %.0f" role="img" aria-labelledby="nz-t"><title id="nz-t">Map of New Zealand with Auckland marked</title>' % (w3 + 20, h3 + 20)]
for pts in (NZ_NORTH, NZ_SOUTH, NZ_STEWART):
    out.append('<path class="land" d="%s"/>' % path(pts, proj_nz))
out.append(city(0, *AUCKLAND, pr=proj_nz, side='l'))
out.append('</svg>')
write('_map-nz.svg', out)
print('ok', {n: tuple(round(v) for v in proj(lo, la)) for n, lo, la in CITIES}, 'size', round(w), round(h), 'anz', round(w2), round(h2), 'nz', round(w3), round(h3))
