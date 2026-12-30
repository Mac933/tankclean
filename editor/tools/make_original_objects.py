#!/usr/bin/env python3
"""Build client/src/assets/original_objects.png: three 112px tiles cut
from Maks's exact first-map picture, with transparency, so the
physical first map's special objects look exactly like the original
and sit exactly in their cells (the ground picture is shifted onto
the editor grid by tools/make_exact_ground.py; these crops are
centred on the objects, so they land centred in their cells too):

  tile 0  monolithic hatch (centre 537.5,392 in the picture)
  tile 1  turret base plate (centre 1096.5,727), centre inpainted
          with its own dark metal so no second barrel shows
  tile 2  turret top: dark dome + barrel pointing right, drawn
          rotated over the base in the editor and the test

Run: python3 tools/make_original_objects.py
"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
from pathlib import Path

SRC = Path.home() / 'workspace/map_editor_assets/map_exact_assembled.png'
img = Image.open(SRC).convert('RGB')
S = 112


def crop_centred(cx, cy):
    return img.crop((round(cx - S / 2), round(cy - S / 2),
                     round(cx - S / 2) + S, round(cy - S / 2) + S))


def rounded_square_alpha(inset, radius, feather=1.6):
    mask = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([inset, inset, S - 1 - inset, S - 1 - inset],
                        radius=radius, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(feather))


def with_alpha(tile, alpha):
    out = tile.convert('RGBA')
    out.putalpha(alpha)
    return out


# --- monolithic hatch: the whole square plate, sand/grass cut away ---
hatch = with_alpha(crop_centred(537.5, 392), rounded_square_alpha(3, 10))

# --- turret base: square plate, dome+barrel area inpainted ---
base_rgb = np.asarray(crop_centred(1096.5, 727)).astype(np.float32)
yy, xx = np.mgrid[0:S, 0:S]
cx = cy = S / 2
dome = np.hypot(xx - cx, yy - cy) < 37
barrel = (xx > cx) & (np.abs(yy - cy) < 13)
hole = dome | barrel
# fill the hole by mirroring the dark centre-left metal across the
# vertical centre line (same texture, no barrel), feathered edge
mirror = base_rgb[:, ::-1]
dist = np.minimum(np.hypot(xx - cx, yy - cy) - 37,
                  np.maximum(cx - xx, np.abs(yy - cy) - 13))
a = np.clip((2 - dist) / 5, 0, 1)[..., None]
base_rgb = base_rgb * (1 - a) + mirror * a
base = with_alpha(Image.fromarray(np.clip(base_rgb, 0, 255).astype(np.uint8)),
                  rounded_square_alpha(2, 8))

# --- turret top: dome + barrel (pointing right) on transparency ---
top_src = crop_centred(1096.5, 727)
mask = Image.new('L', (S, S), 0)
d = ImageDraw.Draw(mask)
d.ellipse([cx - 37, cy - 37, cx + 37, cy + 37], fill=255)
d.rounded_rectangle([cx, cy - 12, S - 1, cy + 12], radius=6, fill=255)
top = with_alpha(top_src, mask.filter(ImageFilter.GaussianBlur(1.4)))

sheet = Image.new('RGBA', (S * 3, S), (0, 0, 0, 0))
sheet.alpha_composite(hatch, (0, 0))
sheet.alpha_composite(base, (S, 0))
sheet.alpha_composite(top, (S * 2, 0))
out_path = Path(__file__).resolve().parent.parent / 'client/src/assets/original_objects.png'
sheet.save(out_path)
print('wrote', out_path, sheet.size)
# preview on grass-green
prev = Image.new('RGBA', (S * 3, S), (86, 128, 44, 255))
prev.alpha_composite(sheet, (0, 0))
prev.convert('RGB').resize((S * 6, S * 2), Image.NEAREST).save('/tmp/original_objects_view.png')
print('view saved')
