#!/usr/bin/env python3
"""Build client/src/assets/exact_ground.webp: Maks's exact first map with
only the baked-in objects removed.

The physical first map's ground is the exact editor picture itself
(cell = exact tile rXX_cYY), so the dirt track, road, grass, sand and
slabs join pixel-for-pixel as in the original. Walls, hedgehogs,
turrets (+HP bars), the monolithic hatch and the bonus are real
object tiles/entities in the editor, so they are clone-stamped out of
the ground picture here: each object box (measured extents + margin,
objects are ~125px wide, wider than a 112px cell) is filled from a
clean patch of the same ground elsewhere in the same picture,
feathered at the edges. A couple of ground features an object box
overlaps (road edge by the stones at x8, slab edge by hedgehog 4,7)
are restored from the original afterwards. Everything else -- track
route, road, crater, pebbles, spawn hatch, wooden right edge -- is
untouched original pixels.
Run: python3 tools/make_exact_ground.py
"""
from PIL import Image
import numpy as np
from pathlib import Path

SRC = Path.home() / 'workspace/map_editor_assets/map_exact_assembled.png'
img = Image.open(SRC).convert('RGB')
orig = np.asarray(img).astype(np.float32)
out = orig.copy()
H, W = orig.shape[:2]

# (x0, y0, x1, y1, sx, sy): object box, clone source top-left in the
# ORIGINAL picture (never the cleaned one). Grass/sand sources are
# clean patches of the same picture; slab sources keep slab alignment.
BOXES = [
    (225, 68, 395, 245, 15, 68),        # turret top-left + HP bar -> slabs
    (485, 5, 605, 125, 600, 0),       # hedgehog (4,0)
    (1010, 105, 1175, 245, 1250, 80),   # hedgehog (9,1)
    (1785, 105, 1948, 245, 1450, 80),   # hedgehog (16,1)
    (455, 320, 600, 570, 295, 320),     # monolithic hatch + stone (4,4) -> sand
    (905, 442, 1062, 582, 1450, 80),    # stone (8,4)
    (1130, 442, 1420, 567, 1250, 80),   # stone (10,4) + hedgehog (11,4)
    (990, 615, 1170, 665, 1400, 80),    # turret (9,6) HP bar
    (990, 655, 1150, 810, 1400, 130),   # turret (9,6) body
    (1140, 700, 1180, 745, 1400, 80),   # turret barrel tip over pebbles
    (455, 770, 610, 900, 1450, 80),     # hedgehog (4,7)
    (585, 885, 745, 1130, 361, 885),    # brick (5,8)+(5,9) -> slab field
    (455, 1115, 612, 1250, 1050, 1080), # stone (4,10)
    (905, 880, 1062, 1135, 1450, 80),   # stone (8,8)+(8,9)
    (1680, 880, 1840, 1138, 1450, 80),  # stone (15,8)+(15,9)
    (1430, 995, 1700, 1135, 1430, 771), # hedgehog (13,9) + stone (14,9) -> slabs
    (1315, 1100, 1480, 1255, 1700, 420),# hedgehog (12,10)
    (1785, 765, 1948, 905, 1450, 80),   # hedgehog (16,7)
    (2030, 995, 2190, 1120, 1700, 420), # stone (18,9)
    (2160, 995, 2300, 1130, 1700, 420), # hedgehog (19,9)
    (2035, 1110, 2185, 1242, 1700, 420),# bonus (18,10)
    (0, 1115, 65, 1235, 250, 1335),     # stone (0,10) partial at west edge
    (0, 1230, 70, 1330, 250, 1335),     # hedgehog (0,11) partial at west edge
    (455, 1335, 630, 1465, 1050, 1335), # hedgehog (4,12)
    # Trash remnants Maks pointed at: cut-off slab/brick bits along the
    # top edge and two thin black marks left of the pebbles at (10,6).
    # Coordinates are pre-shift (shifted picture = x-34, y-2).
    (1280, 0, 1470, 32, 1280, 90),      # slab bits top edge c11-12
    (1470, 0, 1620, 32, 1470, 90),      # slab bits top edge c13
    (1620, 0, 1930, 32, 1620, 90),      # slab bits top edge c14-16
    (2044, 0, 2145, 26, 1700, 90),      # brick bits top edge c18
    (1126, 664, 1174, 728, 1600, 420),  # black mark left of pebbles
    (1126, 746, 1174, 814, 1550, 470),  # black mark left of pebbles
]

# Ground features to put back after cloning (original pixels, feathered):
# road east edge beside stones x8, slab west edge beside hedgehog (4,7).
RESTORES = [
    (800, 430, 940, 1130),
    (590, 760, 730, 900),
]

FEATHER = 8

def feather_alpha(w, h, at_left_edge=False, at_top_edge=False):
    """1 inside the box, smoothstep to 0 at the borders over FEATHER px."""
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    dx = np.minimum(xs, w - 1 - xs)
    if at_left_edge:
        dx = w - 1 - xs  # no feather against the picture edge
    dy = np.minimum(ys, h - 1 - ys)
    if at_top_edge:
        dy = h - 1 - ys  # no feather against the picture edge
    d = np.minimum(dx[None, :], dy[:, None])
    t = np.clip(d / FEATHER, 0, 1)
    return (t * t * (3 - 2 * t))[..., None]

for (x0, y0, x1, y1, sx, sy) in BOXES:
    w, h = x1 - x0, y1 - y0
    assert 0 <= sx and sx + w <= W and 0 <= sy and sy + h <= H, (x0, y0, sx, sy)
    patch = orig[sy:sy + h, sx:sx + w]
    a = feather_alpha(w, h, at_left_edge=(x0 == 0), at_top_edge=(y0 == 0))
    if (x0, y0) == (455, 320):
        # hatch+stone sit on the sand patch edge: keep the original
        # grass/sand boundary, replace only non-grass (sand + objects)
        region = orig[y0:y1, x0:x1]
        grassness = np.clip((region[:, :, 1] - region[:, :, 0] - 8) / 30, 0, 1)
        keep = grassness[..., None]
        # soften the boundary a few px
        for _ in range(3):
            keep = (keep + np.roll(keep, 1, 0) + np.roll(keep, -1, 0)
                    + np.roll(keep, 1, 1) + np.roll(keep, -1, 1)) / 5
        a = a * (1 - keep)
    out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - a) + patch * a

for (x0, y0, x1, y1) in RESTORES:
    w, h = x1 - x0, y1 - y0
    a = feather_alpha(w, h)
    out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - a) + orig[y0:y1, x0:x1] * a

# Align the picture to the editor grid. In Maks's original every
# feature (road band centre, track lane pair, hedgehog/stone/bonus
# left edges, hatch and turret centres) sits +34px right and +2px
# down from the 112px constructor grid, so object tiles centred in
# their cells looked shifted left of the original by a third of a
# cell. Shift the cleaned ground left/up by that amount: the track
# and road ribbons then run down the middle of their cells, the
# spawn hatch centres on its cell, and a stone/hedgehog/brick tile
# in its cell stands exactly where the original object stands.
# The right wooden frame is restored at the map edge (grass seam
# feathered), the bottom rows clone the last picture row.
DX, DY = 34, 2
shifted = np.zeros_like(out)
shifted[:H - DY, :W - DX] = out[DY:, DX:]
shifted[:, 2298:] = orig[:, 2298:]
for i, x in enumerate(range(2286, 2298)):
    t = (i + 1) / 13
    shifted[:, x] = shifted[:, x] * (1 - t) + orig[:, x] * t
shifted[H - DY:, :] = shifted[H - DY - 1:H - DY, :]
out = shifted

result = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
out_path = Path(__file__).resolve().parent.parent / 'client/src/assets/exact_ground.webp'
result.save(out_path, quality=95, method=6)
print('wrote', out_path, result.size)
result.resize((result.width * 3 // 4, result.height * 3 // 4)).save('/tmp/exact_ground_view.png')
# zoom: bottom-right track corner + bonus/stone, as Maks photographed it
zoom = result.crop((1450, 880, 2352, 1568))
zoom = zoom.resize((zoom.width * 2, zoom.height * 2), Image.NEAREST)
zoom.save('/tmp/exact_ground_zoom.png')
print('views saved')
