#!/usr/bin/env python3
"""Build client/src/assets/autotiles_atlas.png from Maks's exact first-map
picture (~/workspace/map_editor_assets/map_exact_assembled.png), and patch
the trench/road palette cells of tiles_atlas.png with the same artwork.

Why: the brush track must look exactly like the track in the picture.
The previous atlas synthesised lanes from the tiles112 trench tile
(strip-tiled dirt, blurred seamless grass), so a hand-drawn track was
visibly thicker/darker than the original next to it. Now every variant
is Maks's original pixels:

- straights are literal crops centred on the original ribbon
  (bottom horizontal track, horizontal road arm);
- the road T-junction and road end are literal crops too;
- other orientations are rotations/mirrors of those exact cells;
- variants the picture does not contain (track T/cross/ends, road
  corners/cross) are composed from the same exact strips: the lane/band
  alpha profile is measured on the exact crop, the dirt/asphalt texture
  is the exact crop itself (polar-warped around corners), over an exact
  grass cell. No new style is drawn.

Measured on the picture: track lanes are centred 23.5px either side of
the ribbon centre (centres 32.5/79.5 in a 112 tile), road band is
104px wide centred in the tile. One geometry for every variant, so
neighbours meet lane-to-lane with no step. Phase 1 is a mask-preserving
mirror/transpose of the finished tile, so edge profiles still match.

Atlas layout: index = family*32 + phase*16 + mask (trench=0, road=1;
mask bits N=1,E=2,S=4,W=8), 8 per row, 112px tiles.
Run: python3 tools/make_autotiles.py
"""
from PIL import Image
from pathlib import Path
import numpy as np

HOME = Path.home()
EXACT = HOME / 'workspace/map_editor_assets/map_exact_assembled.png'
SRC = HOME / 'workspace/map_editor_assets/tiles112'
ASSETS = Path(__file__).resolve().parent.parent / 'client/src/assets'
S = 112
C = S / 2  # 56

exact = Image.open(EXACT).convert('RGB')

def crop(x, y):
    return exact.crop((x, y, x + S, y + S))

# Literal exact cells, centred on the ribbon (centres measured above).
trench_h = crop(760, 1234)    # bottom horizontal track, centre y=1290
road_h = crop(1100, 333)      # horizontal road arm, centre y=389
road_t = crop(820, 333)       # junction: arms N+E+S, centre (876,389)
road_end = crop(1482, 333)    # arm from W, end face at x=1562 (+80)
grass_cell = crop(14 * S, S)  # clean exact grass cell r01_c14

def edge_blend(img, feather=16):
    """Wrap-blend only near the edges so the grass cell tiles without a
    hard seam, keeping the exact texture crisp in the middle."""
    a = np.asarray(img).astype(np.float32)
    rolled = np.roll(np.roll(a, S // 2, axis=0), S // 2, axis=1)
    xs = np.arange(S, dtype=np.float32)
    d = np.minimum(xs, S - 1 - xs)
    t = np.clip(d / feather, 0, 1)
    w1 = t * t * (3 - 2 * t)
    w = np.minimum(w1[None, :], w1[:, None])[..., None]
    return Image.fromarray(np.clip(a * w + rolled * (1 - w), 0, 255).astype(np.uint8))

grass = edge_blend(grass_cell)

# --- alpha profiles measured on the exact crops ---
def dirt_profile(img):
    a = np.asarray(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dirt = np.clip(((r - b) - 25) / 60, 0, 1) * np.clip((r - 80) / 60, 0, 1)
    p = dirt.mean(axis=1)
    p = (p + p[::-1]) / 2                      # symmetrise
    p = np.convolve(np.pad(p, 2, mode='edge'), np.ones(5) / 5, mode='valid')
    return np.clip((p - 0.18) / 0.82, 0, 1)    # grass baseline -> 0

def road_profile(img):
    a = np.asarray(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gray = ((np.abs(r - g) < 20) & (np.abs(g - b) < 22)
            & (r > 65) & (r < 200)).astype(np.float32)
    q = gray.mean(axis=1)
    q = (q + q[::-1]) / 2
    q[52:61] = 1.0                             # centre line is not a gap
    return np.clip(q, 0, 1)

trench_p = dirt_profile(trench_h)   # alpha vs row, lanes at 32.5/79.5
road_q = road_profile(road_h)       # alpha vs row, band rows ~4..108

yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
xx += 0.5
yy += 0.5

def profile_at(profile, u):
    """Sample a 112-long profile at float coordinates u (clamped)."""
    u = np.clip(u, 0, S - 1)
    u0 = np.floor(u).astype(int)
    u1 = np.minimum(u0 + 1, S - 1)
    f = u - u0
    return profile[u0] * (1 - f) + profile[u1] * f

# Single-lane alpha vs distance from a lane centre, from the measured
# profile around the upper lane (centre 32.5).
LANE_OFF = 23.5
def lane_alpha(dist):
    # outer side of the upper lane only: monotonic decay to grass.
    # (Sampling toward the tile centre would rise again into the
    # second lane and smear dirt fans across composed corners.)
    return profile_at(trench_p, 32.5 - dist)

def band_alpha(dist):
    return profile_at(road_q, C + dist)

DIRS = [('N', 1), ('E', 2), ('S', 4), ('W', 8)]
CORNERS = {1 | 8: (0, 0), 1 | 2: (S, 0), 2 | 4: (S, S), 4 | 8: (0, S)}

def seg_dist(px, py, x0, y0, x1, y1):
    vx, vy = x1 - x0, y1 - y0
    t = np.clip(((px - x0) * vx + (py - y0) * vy) / (vx * vx + vy * vy), 0, 1)
    return np.hypot(px - (x0 + t * vx), py - (y0 + t * vy))

def arm_segment(direction, reach):
    """Centreline segment of one arm: from the tile edge to `reach` px
    past the centre (reach=0 stops at the centre)."""
    if direction == 'N':
        return (C, -4, C, C + reach)
    if direction == 'S':
        return (C, S + 4, C, C - reach)
    if direction == 'W':
        return (-4, C, C + reach, C)
    return (S + 4, C, C - reach, C)

def trench_arm_alpha(direction, reach=0):
    a = np.zeros((S, S), np.float32)
    for off in (-LANE_OFF, LANE_OFF):
        if direction in 'NS':
            seg = arm_segment(direction, reach)
            seg = (seg[0] + off, seg[1], seg[2] + off, seg[3])
        else:
            seg = arm_segment(direction, reach)
            seg = (seg[0], seg[1] + off, seg[2], seg[3] + off)
        a = np.maximum(a, lane_alpha(seg_dist(xx, yy, *seg)))
    return a

def trench_alpha(mask):
    arms = [d for d, b in DIRS if mask & b]
    if mask == 0:  # isolated stub, rounded caps
        a = np.zeros((S, S), np.float32)
        for off in (-LANE_OFF, LANE_OFF):
            a = np.maximum(a, lane_alpha(seg_dist(xx, yy, 34, C + off, 78, C + off)))
        return a
    if mask in CORNERS:
        cx, cy = CORNERS[mask]
        r = np.hypot(xx - cx, yy - cy)
        a = np.zeros((S, S), np.float32)
        for radius in (C - LANE_OFF, C + LANE_OFF):
            a = np.maximum(a, lane_alpha(np.abs(r - radius)))
        return a
    reach = 22 if len(arms) == 1 else 0  # end cap past the centre
    a = np.zeros((S, S), np.float32)
    for d in arms:
        a = np.maximum(a, trench_arm_alpha(d, reach))
    return a

def road_arm_alpha(direction, reach=0):
    return band_alpha(seg_dist(xx, yy, *arm_segment(direction, reach)))

def road_alpha(mask):
    arms = [d for d, b in DIRS if mask & b]
    if mask == 0:
        # isolated slab: flat ends at x=28/84, rounded corners
        dx = np.maximum(np.abs(xx - C) - 28, 0)
        return band_alpha(np.hypot(dx, np.maximum(np.abs(yy - C) - 32, 0))
                          + np.minimum(np.maximum(np.abs(yy - C) - 32, 0), 0)
                          ) * np.where(np.abs(yy - C) <= 52, 1, band_alpha(np.abs(yy - C)))
    if mask in CORNERS:
        cx, cy = CORNERS[mask]
        r = np.hypot(xx - cx, yy - cy)
        return band_alpha(np.abs(r - C))
    a = np.zeros((S, S), np.float32)
    for d in arms:
        a = np.maximum(a, road_arm_alpha(d))
    return a

def remap_rows(img, lo, hi):
    """Dirt/asphalt-only material: reflect every row into the lane/band
    row range of the exact crop, so composed variants (corners warped
    in polar coords, T/cross arms) never smear the crop's grass rows
    across the ribbon. The alpha profile shapes the lanes; the texture
    is the original lane/band pixels throughout."""
    a = np.asarray(img)
    period = 2 * (hi - lo)
    rows = np.arange(S)
    m = (rows - lo) % period
    src = lo + np.where(m <= hi - lo, m, period - m)
    return Image.fromarray(a[src])

trench_mat = remap_rows(trench_h, 18, 47)   # upper lane rows
road_mat = remap_rows(road_h, 10, 102)      # band rows, centre line kept

def composite(base, material, alpha):
    b = np.asarray(base).astype(np.float32)
    m = np.asarray(material).astype(np.float32)
    a = alpha[..., None]
    return Image.fromarray(np.clip(b * (1 - a) + m * a, 0, 255).astype(np.uint8))

def polar_warp(material, corner):
    """Sample material in polar coords around a tile corner:
    u = arc length, v = radius (material rows = radius)."""
    src = np.asarray(material).astype(np.float32)
    cx, cy = corner
    dx, dy = xx - cx, yy - cy
    r = np.hypot(dx, dy)
    ang = np.arctan2(np.abs(dy), np.abs(dx))
    u = (ang * r) % S
    v = np.clip(r, 0, S - 1)
    u0 = np.floor(u).astype(int)
    v0 = np.floor(v).astype(int)
    u1 = (u0 + 1) % S
    v1 = np.minimum(v0 + 1, S - 1)
    fu = (u - u0)[..., None]
    fv = (v - v0)[..., None]
    out = (src[v0, u0] * (1 - fu) * (1 - fv) + src[v0, u1] * fu * (1 - fv)
           + src[v1, u0] * (1 - fu) * fv + src[v1, u1] * fu * fv)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

ROT = {0: None, 90: Image.ROTATE_90, 180: Image.ROTATE_180, 270: Image.ROTATE_270}
def rotated(img, deg):
    op = ROT[deg % 360]
    return img.transpose(op) if op is not None else img

# Rotation (CCW, PIL ROTATE_90) maps arms N->W, W->S, S->E, E->N.
def rot_mask(mask, deg):
    for _ in range((deg // 90) % 4):
        mask = ((mask & 1) << 3) | ((mask & 8) >> 1) | ((mask & 4) >> 1) | ((mask & 2) >> 1)
        # N(1)->W(8), W(8)->S(4), S(4)->E(2), E(2)->N(1)
    return mask

def from_literal(literal, literal_mask, mask):
    """Rotate a literal exact cell to another mask, or None."""
    for deg in (0, 90, 180, 270):
        if rot_mask(literal_mask, deg) == mask:
            return rotated(literal, deg)
    return None

def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def blur2d(a, r=3):
    """Box blur via cumulative sums (edge-clamped)."""
    p = np.pad(a, r, mode='edge')
    c = np.cumsum(np.cumsum(p, axis=0), axis=1)
    c = np.pad(c, ((1, 0), (1, 0)), mode='constant')
    k = 2 * r + 1
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)

# Organic breakup for fading ends: blurred seeded noise, so the fade
# boundary is ragged like worn dirt/grass, never a straight cut.
_rng = np.random.default_rng(20261227)
END_NOISE = blur2d(_rng.random((S, S)).astype(np.float32), 4)
END_NOISE = (END_NOISE - END_NOISE.min()) / max(1e-6, END_NOISE.max() - END_NOISE.min())

def dirt_alpha_map(img):
    """Per-pixel dirt-ness of an exact crop, smoothed: the literal
    lanes with their soft grass edges, as an alpha map."""
    a = np.asarray(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dirt = np.clip(((r - b) - 18) / 55, 0, 1) * np.clip((r - 75) / 55, 0, 1)
    return np.clip(blur2d(dirt, 2) * 1.25, 0, 1)

def trench_end_tile():
    """Canonical track end, arm from W: the literal exact straight
    whose two lanes taper and fade into the grass — lane tips point
    and dissolve with a ragged edge, no mirrored chunk, no hard cut.
    The fade starts just past the centre so the end reads as the
    track wearing out, like a real dirt track ending in a field."""
    alpha = dirt_alpha_map(trench_h)
    # distance from the nearer lane centre: lane cores fade last,
    # the grass strip and lane edges dissolve first -> pointed tips
    lane_dist = np.abs(np.abs(yy - C) - LANE_OFF)
    u = xx + 0.85 * lane_dist + (END_NOISE - 0.5) * 26
    fade = 1 - smoothstep(58, 108, u)
    # dirt also thins out along the fade (grass shows through)
    fade *= 1 - 0.4 * smoothstep(44, 100, xx + (END_NOISE - 0.5) * 18)
    return composite(grass, trench_h, np.clip(alpha * fade, 0, 1))

def trench_stub_tile():
    """Isolated track cell: a short worn stub fading out both ways."""
    alpha = dirt_alpha_map(trench_h)
    lane_dist = np.abs(np.abs(yy - C) - LANE_OFF)
    u = np.abs(xx - C) + 0.85 * lane_dist + (END_NOISE - 0.5) * 22
    fade = 1 - smoothstep(26, 54, u)
    fade *= 1 - 0.18 * smoothstep(0, 44, np.abs(xx - C))
    return composite(grass, trench_h, np.clip(alpha * fade, 0, 1))

TRENCH_END = None  # built lazily below (needs grass/trench_h)
def trench_tile(mask):
    global TRENCH_END
    lit = from_literal(trench_h, 10, mask)  # straights: exact crop / rotated
    if lit is not None:
        return lit
    if mask == 0:
        return trench_stub_tile()
    if mask in (1, 2, 4, 8):  # ends: literal lanes fading into grass
        if TRENCH_END is None:
            TRENCH_END = trench_end_tile()
        return from_literal(TRENCH_END, 8, mask)
    if mask in CORNERS:
        # composed from the exact horizontal strip, polar-warped
        return composite(grass, polar_warp(trench_mat, CORNERS[mask]),
                         trench_alpha(mask))
    # T / cross: exact strips per arm over exact grass
    img = grass
    for d in [d for d, b in DIRS if mask & b]:
        mat = trench_mat if d in 'EW' else rotated(trench_mat, 90)
        img = composite(img, mat, trench_arm_alpha(d))
    return img

def curb(img, alpha):
    """Darken the band edge of composed road variants, like the curb
    rows of the literal exact crops."""
    edge = np.clip(np.abs(np.gradient(alpha, axis=0))
                   + np.abs(np.gradient(alpha, axis=1)), 0, 1)
    arr = np.asarray(img).astype(np.float32) * (1 - 0.35 * edge[..., None])
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

def road_end_tile():
    """Canonical road end, arm from W: the literal exact road end,
    but instead of the original's flat cut face the asphalt thins
    and dissolves into the grass with a ragged, curb-darkened edge
    (material past the old end face comes from the exact road arm,
    crossfaded in so there is no seam or mirror line)."""
    lit = np.asarray(road_end).astype(np.float32)
    ext = np.asarray(road_mat).astype(np.float32)
    w = smoothstep(58, 82, xx)[..., None]
    material = Image.fromarray(np.clip(lit * (1 - w) + ext * w, 0, 255).astype(np.uint8))
    alpha = band_alpha(np.abs(yy - C))
    u = xx + 0.4 * np.maximum(np.abs(yy - C) - 28, 0) + (END_NOISE - 0.5) * 18
    fade = 1 - smoothstep(64, 108, u)
    fade *= 1 - 0.3 * smoothstep(52, 100, xx)
    alpha = np.clip(alpha * fade, 0, 1)
    return curb(composite(grass, material, alpha), alpha)

def road_stub_tile():
    """Isolated road cell: a short asphalt patch dissolving into the
    grass at both ends (like the track stub), never a cut slab."""
    alpha = band_alpha(np.abs(yy - C))
    u = np.abs(xx - C) + 0.4 * np.maximum(np.abs(yy - C) - 28, 0) \
        + (END_NOISE - 0.5) * 18
    fade = 1 - smoothstep(24, 54, u)
    fade *= 1 - 0.25 * smoothstep(0, 48, np.abs(xx - C))
    alpha = np.clip(alpha * fade, 0, 1)
    return curb(composite(grass, road_mat, alpha), alpha)

ROAD_END = None
def road_tile(mask):
    global ROAD_END
    if mask == 0:  # isolated: fading asphalt patch
        return road_stub_tile()
    if mask in (1, 2, 4, 8):  # ends: asphalt fading into grass
        if ROAD_END is None:
            ROAD_END = road_end_tile()
        return from_literal(ROAD_END, 8, mask)
    for literal, lm in ((road_h, 10), (road_t, 7)):
        lit = from_literal(literal, lm, mask)
        if lit is not None:
            return lit
    if mask in CORNERS:
        return curb(composite(grass, polar_warp(road_mat, CORNERS[mask]),
                         road_alpha(mask)), road_alpha(mask))
    # cross / isolated: exact horizontal strip, then vertical strip,
    # then the horizontal centre line back over the crossing
    img = composite(grass, road_mat, road_alpha(mask & 10) if mask else road_alpha(0))
    if mask == 15:
        img = composite(img, rotated(road_mat, 90), road_alpha(5))
        strip = road_alpha(10) * np.clip(1 - np.abs(yy - C) / 5, 0, 1)
        img = curb(composite(img, road_mat, strip), road_alpha(mask))
    return img

# Phase 1: a symmetry of the tile that keeps the mask (so lanes still
# meet neighbours), giving texture variety along a ribbon.
SYMMETRIES = [
    (Image.FLIP_LEFT_RIGHT, {1: 1, 2: 8, 4: 4, 8: 2}),
    (Image.FLIP_TOP_BOTTOM, {1: 4, 2: 2, 4: 1, 8: 8}),
    (Image.TRANSPOSE, {1: 8, 2: 4, 4: 2, 8: 1}),
    (Image.TRANSVERSE, {1: 2, 2: 1, 4: 8, 8: 4}),
]
def phase1(img, mask):
    for op, mapping in SYMMETRIES:
        mapped = 0
        for bit, to in mapping.items():
            if mask & bit:
                mapped |= to
        if mapped == mask:
            return img.transpose(op)
    return img

atlas = Image.new('RGB', (S * 8, S * 8))
tiles = {}
for fam in range(2):
    for mask in range(16):
        tile = trench_tile(mask) if fam == 0 else road_tile(mask)
        tiles[(fam, mask)] = tile
        for phase in range(2):
            idx = fam * 32 + phase * 16 + mask
            img = tile if phase == 0 else phase1(tile, mask)
            atlas.paste(img, ((idx % 8) * S, (idx // 8) * S))
atlas.save(ASSETS / 'autotiles_atlas.png')
print('wrote autotiles_atlas.png', atlas.size)

# Patch tiles_atlas.png: grass/grass_2/sand seamless (from Maks's
# tiles112, idempotent), and the trench/road palette cells with the
# exact-picture variants above, so the palette shows the same track
# and road the brush draws. Indices are BUILTIN_ORDER, 8 per row.
def seamless(img):
    a = np.asarray(img).astype(np.float32)
    rolled = np.roll(np.roll(a, S // 2, axis=0), S // 2, axis=1)
    xs = np.arange(S, dtype=np.float32)
    d = np.minimum(xs, S - 1 - xs)
    t = np.clip(d / 28, 0, 1)
    w1 = t * t * (3 - 2 * t)
    w = np.minimum(w1[None, :], w1[:, None])[..., None]
    return Image.fromarray(np.clip(a * w + rolled * (1 - w), 0, 255).astype(np.uint8))

tiles_atlas = Image.open(ASSETS / 'tiles_atlas.png').convert('RGBA')
for idx, name in [(4, 'grass'), (5, 'grass_2'), (15, 'sand')]:
    src = Image.open(SRC / f'{name}.png').convert('RGB')
    tiles_atlas.paste(seamless(src).convert('RGBA'),
                      ((idx % 8) * S, (idx // 8) * S))
palette = {
    11: tiles[(1, 15)],   # road_cross
    12: tiles[(1, 8)],    # road_end
    13: tiles[(1, 10)],   # road_h
    14: tiles[(1, 5)],    # road_v
    26: tiles[(0, 9)],    # trench_bend (corner N+W)
    27: tiles[(0, 3)],    # trench_corner (corner N+E)
    28: tiles[(0, 8)],    # trench_end
    29: tiles[(0, 10)],   # trench_h
    30: tiles[(0, 5)],    # trench_v
}
for idx, img in palette.items():
    tiles_atlas.paste(img.convert('RGBA'), ((idx % 8) * S, (idx // 8) * S))
tiles_atlas.save(ASSETS / 'tiles_atlas.png')
print('patched tiles_atlas.png grass/sand seamless + trench/road palette')

# Verification renders: drawn loop next to the original picture, road
# cross/corner/end scene.
def tile_at(fam, mask, phase=0):
    idx = fam * 32 + phase * 16 + mask
    return atlas.crop(((idx % 8) * S, (idx // 8) * S,
                       (idx % 8 + 1) * S, (idx // 8 + 1) * S))

# loop like Maks drew: verticals, corners, horizontals, T, end
grid = {}
for y in range(1, 4):
    grid[(1, y)] = 5
    grid[(4, y)] = 5
grid[(1, 0)] = 6    # E+S corner
grid[(4, 0)] = 12   # S+W corner
grid[(2, 0)] = grid[(3, 0)] = 10
grid[(1, 4)] = 3    # N+E corner
grid[(4, 4)] = 9    # N+W corner
grid[(2, 4)] = 14   # T (E+S+W) on the bottom run
grid[(3, 4)] = 10
grid[(2, 5)] = 1    # end from N below the T
scene = Image.new('RGB', (S * 6, S * 6))
for y in range(6):
    for x in range(6):
        mask = grid.get((x, y))
        tile = tile_at(0, mask, (x + y) & 1) if mask is not None else grass
        scene.paste(tile, (x * S, y * S))
# original picture strip on the right for direct comparison
orig = exact.crop((1792, 448, 1792 + S * 2, 448 + S * 6))
compare = Image.new('RGB', (S * 8, S * 6))
compare.paste(scene, (0, 0))
compare.paste(orig, (S * 6, 0))
compare.save('/tmp/autotile_compare.png')

road_scene = Image.new('RGB', (S * 5, S * 4))
rgrid = {(2, 0): 5, (2, 1): 15, (1, 1): 10, (3, 1): 10, (4, 1): 8,
         (2, 2): 5, (2, 3): 9, (1, 3): 10, (0, 3): 2, (0, 1): 2}
for y in range(4):
    for x in range(5):
        mask = rgrid.get((x, y))
        tile = tile_at(1, mask, (x + y) & 1) if mask is not None else grass
        road_scene.paste(tile, (x * S, y * S))
road_scene.save('/tmp/road_scene.png')

# Ends close-up: track straight -> end (all 4 directions), isolated
# stub, road straight -> end. This is the tile Maks called ущербный.
ends = Image.new('RGB', (S * 6, S * 4))
egrid = {
    (0, 0): (0, 10), (1, 0): (0, 10), (2, 0): (0, 8),          # track ends east
    (4, 0): (0, 2), (5, 0): (0, 10),                            # track ends west
    (0, 1): (0, 4), (0, 2): (0, 5),                             # track ends north
    (2, 1): (0, 5), (2, 2): (0, 1),                             # track ends south
    (4, 2): (0, 0),                                             # isolated stub
    (0, 3): (1, 10), (1, 3): (1, 10), (2, 3): (1, 8),           # road ends east
    (4, 3): (1, 2), (5, 3): (1, 10),                            # road ends west
    (4, 1): (1, 0),                                             # isolated road patch
}
for y in range(4):
    for x in range(6):
        cell = egrid.get((x, y))
        tile = tile_at(cell[0], cell[1], (x + y) & 1) if cell else grass
        ends.paste(tile, (x * S, y * S))
ends = ends.resize((S * 6 * 2, S * 4 * 2), Image.NEAREST)
ends.save('/tmp/end_scene.png')
print('verification renders saved')
