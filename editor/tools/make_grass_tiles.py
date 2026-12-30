#!/usr/bin/env python3
"""Бесшовные тайлы травы 112x112 в tiles_atlas.png (слоты 4, 32, 33, 34)."""
from PIL import Image, ImageFilter
import numpy as np
from pathlib import Path
P = Path(__file__).resolve().parent.parent / 'client/src/assets/tiles_atlas.png'
S = 112
atlas = Image.open(P).convert('RGBA')
box = lambda n: ((n % 8) * S, (n // 8) * S, (n % 8) * S + S, (n // 8) * S + S)
src = np.array(atlas.crop(box(4)).convert('RGB')).astype(float)
# убрать плавные перепады яркости: из-за них видна сетка
big = Image.fromarray(np.tile(src, (3, 3, 1)).astype(np.uint8))
low = np.array(big.filter(ImageFilter.GaussianBlur(10))).astype(float)[S:2*S, S:2*S]
flat = src - low + src.mean((0, 1))
# замкнуть края сами на себя
y, x = np.mgrid[0:S, 0:S]
edge = np.minimum(np.minimum(x, S-1-x), np.minimum(y, S-1-y))
w = np.clip(edge / 20, 0, 1)[..., None]
other = np.roll(flat, (S//2, S//2), (0, 1))
mean = flat.mean((0, 1))
norm = np.sqrt(w**2 + (1-w)**2)  # чтобы смешивание не мылило
base = mean + ((flat-mean)*w + (other-mean)*(1-w)) / norm
# без полос: выровнять яркость строк и колонок
def level(a):
    a = a - (a.mean(1, keepdims=True) - mean)
    return a - (a.mean(0, keepdims=True) - mean)
base = level(base)
# 4 варианта: одинаковая кромка, разная середина
m = np.clip((edge - 6) / 24, 0, 1)[..., None]
nm = np.sqrt(m**2 + (1-m)**2)
for n, sh in zip((4, 32, 33, 34), ((0, 0), (37, 61), (71, 23), (19, 89))):
    v = mean + ((base-mean)*(1-m) + (np.roll(base, sh, (0, 1))-mean)*m) / nm
    atlas.paste(Image.fromarray(np.clip(level(v), 0, 255).astype(np.uint8)).convert('RGBA'), box(n)[:2])
atlas.save(P)
