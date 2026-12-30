#!/usr/bin/env python3
"""Та же тайловая трава в картинке первой карты. Запускать после
make_grass_tiles.py (и заново после make_exact_ground.py)."""
from PIL import Image, ImageFilter
import numpy as np
from pathlib import Path
A = Path(__file__).resolve().parent.parent / 'client/src/assets'
S = 112
atlas = Image.open(A / 'tiles_atlas.png').convert('RGB')
tiles = [np.array(atlas.crop(((n%8)*S, (n//8)*S, (n%8)*S+S, (n//8)*S+S))).astype(float) for n in (4,32,33,34)]
img = Image.open(A / 'exact_ground.webp').convert('RGB')
a = np.array(img).astype(float)
H, W = a.shape[:2]
field = np.zeros_like(a)
for r in range(H // S + 1):
    for c in range(W // S + 1):
        i = r * (W // S + 1) + c
        t = tiles[((i + 1) * 2654435761 & 0xffffffff) >> 30]
        h, w = min(S, H - r*S), min(S, W - c*S)
        if h > 0 and w > 0:
            field[r*S:r*S+h, c*S:c*S+w] = t[:h, :w]
R, G, B = a[..., 0], a[..., 1], a[..., 2]
green = np.clip((G - R - 4) / 14, 0, 1) * np.clip((G - B - 30) / 20, 0, 1)
m = Image.fromarray((green * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
core = np.array(m.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(5))).astype(float)[..., None] / 255
soft = np.array(m).astype(float)[..., None] / 255
# у краёв дорог и колеи трава остаётся своя, но подогнана по цвету
pure = green > 0.9
tinted = a + (tiles[0].mean((0,1)) - a[pure].mean(0)) * soft
out = tinted * (1 - core) + field * core
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(A / 'exact_ground.webp', quality=95, method=6)
