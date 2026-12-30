#!/usr/bin/env python3
"""Tank skins Maks sent 2026-12-29 (silver + green, white background)
-> transparent sprites for the «В бой» test.

  silver: ~/workspace/user/files/1798532811431_30_2l0p.png
  green:  ~/workspace/user/files/1798532805932_31_7w9p.png
  out:    client/src/assets/tank_silver.png / tank_green.png

White background (and the green tank's soft drop shadow) is removed
by flood fill from the image border through near-neutral light
pixels only, so the silver tank's own light armour highlights —
enclosed by its dark outline — stay opaque. The sprite is re-centred
on a 512x512 canvas with the hull/turret pivot (241, 262 in the
source, barrel pointing right) at the canvas centre, so rotating it
in the game does not make the tank orbit. Hull height is ~300px of
the 512 canvas; game.tsx draws it at 1.4 cells so the hull spans
~0.82 cell, matching the old skin's footprint.
"""
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    "tank_silver.png": Path.home() / "workspace/user/files/1798532811431_30_2l0p.png",
    "tank_green.png": Path.home() / "workspace/user/files/1798532805932_31_7w9p.png",
}
PIVOT = (241, 262)  # hull centre / turret axis in the 512x512 source
CANVAS = 512


def cut_out(src: Path) -> Image.Image:
    rgb = np.array(Image.open(src).convert("RGB")).astype(int)
    h, w, _ = rgb.shape
    # Background candidate: light and near-neutral (white backdrop,
    # grey drop shadow, antialiased edge fringe). Coloured or dark
    # pixels — the tank and its outline — are never candidates.
    cand = (rgb.min(axis=2) >= 140) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 16)
    bg = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                queue.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                queue.append((x, y))
    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and cand[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True
                queue.append((nx, ny))
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # Soften the cut edge by ~1px so no white fringe survives at
    # game size; interior alpha stays 255.
    alpha_img = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.7))
    rgba = np.dstack([rgb.astype(np.uint8), np.array(alpha_img)])
    sprite = Image.fromarray(rgba, "RGBA")
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(sprite, (CANVAS // 2 - PIVOT[0], CANVAS // 2 - PIVOT[1]))
    return canvas


if __name__ == "__main__":
    for out_name, src in SOURCES.items():
        out = ROOT / "client/src/assets" / out_name
        img = cut_out(src)
        img.save(out, optimize=True)
        a = np.array(img)[:, :, 3]
        ys, xs = np.where(a > 8)
        print(out_name, img.size, "alpha bbox", xs.min(), ys.min(), xs.max(), ys.max(),
              "transparent %", round(100 * float((a == 0).mean()), 1))
