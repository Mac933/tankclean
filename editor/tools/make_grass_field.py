#!/usr/bin/env python3
"""Старая красивая трава одним бесшовным полотном + чистка фантомного мусора.

Maks: трава «одним полотном» из фактуры точной картинки получилась мшистой
и пятнистой — раньше была лучше. Поэтому поле собирается только из его
старого тайла травы (tiles112/grass.png, яркая мелкая фактура):

1. client/src/assets/grass_field.webp — поле 896x896 (8x8 клеток).
   Базовый тайл выравнивается по освещению и замыкается сам на себя,
   каждая клетка поля — тот же тайл со сдвигом фактуры и общей кромкой,
   поэтому полотно идёт через всю карту без квадратов разного оттенка
   и без швов, а вид травы — как раньше.
2. tiles_atlas.png — тайлы травы (слоты 4, 5, 32, 33, 34) = куски того
   же поля, палитра совпадает с картой.
3. exact_ground.webp / exact_map.webp — убираются изолированные
   крапинки альфы (<25 px, остатки клонирования/webp) и кромки-сосульки
   у границ клеток: край плиты/дороги/колеи оригинала заходит на
   несколько px в соседнюю травяную клетку (напр. светлая кромка плиты
   в exactg:5:11, 6px на всю высоту клетки). Пока соседняя клетка на
   месте, это просто край плиты, но стоит Maks закрасить плиту травой —
   кромка остаётся тонкой фантомной линией на траве под ежом. Поэтому
   непрозрачная полоса глубиной <=10px у границы клетки, за которой
   внутри клетки пусто, стирается: край объекта встаёт ровно по
   границе клетки, и закрашивание соседа линии не оставляет нигде.
   (Подсос соседней клетки при отрисовке чинит render.ts inset-ом 1px.)
"""
from PIL import Image, ImageFilter
import numpy as np
from pathlib import Path
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'client/src/assets'
S = 112
F = 896  # поле 8x8 клеток

src_path = Path.home() / 'workspace/map_editor_assets/tiles112/grass.png'
src = np.asarray(Image.open(src_path).convert('RGB')).astype(float)
mean = src.mean((0, 1))

# убрать плавные перепады яркости внутри тайла: из-за них видна сетка
big = Image.fromarray(np.tile(src, (3, 3, 1)).astype(np.uint8))
low = np.asarray(big.filter(ImageFilter.GaussianBlur(10))).astype(float)[S:2 * S, S:2 * S]
flat = src - low + mean

# замкнуть края тайла сами на себя
y, x = np.mgrid[0:S, 0:S]
edge = np.minimum(np.minimum(x, S - 1 - x), np.minimum(y, S - 1 - y))
w = np.clip(edge / 20, 0, 1)[..., None]
other = np.roll(flat, (S // 2, S // 2), (0, 1))
norm = np.sqrt(w ** 2 + (1 - w) ** 2)  # чтобы смешивание не мылило фактуру
base = mean + ((flat - mean) * w + (other - mean) * (1 - w)) / norm


def level(a):
    """Выровнять яркость строк/колонок — без полос и квадратов оттенка."""
    a = a - (a.mean(1, keepdims=True) - mean)
    return a - (a.mean(0, keepdims=True) - mean)


base = level(base)

# поле 8x8: у каждой клетки своя середина (сдвиг фактуры), кромка общая —
# клетки стыкуются без шва, поле замыкается само на себя по тору.
m = np.clip((edge - 6) / 28, 0, 1)[..., None]
nm = np.sqrt(m ** 2 + (1 - m) ** 2)
rng = np.random.default_rng(7)
field = np.zeros((F, F, 3))
for cy in range(8):
    for cx in range(8):
        sh = (int(rng.integers(S)), int(rng.integers(S)))
        v = mean + ((base - mean) * (1 - m) + (np.roll(base, sh, (0, 1)) - mean) * m) / nm
        field[cy * S:(cy + 1) * S, cx * S:(cx + 1) * S] = level(v)
field = np.clip(field, 0, 255)
Image.fromarray(field.astype(np.uint8)).save(A / 'grass_field.webp', quality=94, method=6)
print('grass_field.webp mean', field.mean((0, 1)).round(1), 'old tile mean', mean.round(1))

# палитра: тайлы травы = куски того же поля
atlas = Image.open(A / 'tiles_atlas.png').convert('RGBA')
box = lambda i: ((i % 8) * S, (i // 8) * S, (i % 8) * S + S, (i // 8) * S + S)
for i, (ox, oy) in zip((4, 5, 32, 33, 34), ((0, 0), (224, 112), (448, 224), (112, 448), (560, 336))):
    piece = np.dstack([field[oy:oy + S, ox:ox + S], np.full((S, S), 255)])
    atlas.paste(Image.fromarray(piece.astype(np.uint8)), box(i)[:2])
atlas.save(A / 'tiles_atlas.png')
print('tiles_atlas.png grass slots updated')

# фантомные крапинки в точных картинках: изолированная альфа < 25 px,
# плюс кромки-сосульки у границ клеток (см. п.3 в шапке)
D = 10  # глубина кромки у границы клетки, px
for name in ('exact_ground.webp', 'exact_map.webp'):
    img = Image.open(A / name).convert('RGBA')
    a = np.asarray(img).copy()
    lab, n = ndimage.label(a[..., 3] > 32)
    removed = 0
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        if int((lab[sl] == i).sum()) < 25:
            a[sl][lab[sl] == i, 3] = 0
            removed += 1
    alpha = a[..., 3] > 32
    slivers = 0
    for r in range(a.shape[0] // S):
        for c in range(a.shape[1] // S):
            cell = alpha[r * S:(r + 1) * S, c * S:(c + 1) * S]
            # (полоса у границы, следующая полоса внутрь клетки, срез в a)
            sides = [
                (cell[:, :D], cell[:, D:2 * D],
                 (slice(r * S, (r + 1) * S), slice(c * S, c * S + D))),
                (cell[:, -D:], cell[:, -2 * D:-D],
                 (slice(r * S, (r + 1) * S), slice((c + 1) * S - D, (c + 1) * S))),
                (cell[:D, :], cell[D:2 * D, :],
                 (slice(r * S, r * S + D), slice(c * S, (c + 1) * S))),
                (cell[-D:, :], cell[-2 * D:-D, :],
                 (slice((r + 1) * S - D, (r + 1) * S), slice(c * S, (c + 1) * S))),
            ]
            for zone, inner, sl in sides:
                # полоса есть, а за ней внутри клетки пусто — это край
                # объекта из соседней клетки, а не сама клетка
                if zone.sum() > 80 and inner.sum() < 0.05 * zone.size:
                    a[sl][:, :, 3] = np.where(zone, 0, a[sl][:, :, 3])
                    slivers += 1
    Image.fromarray(a).save(A / name, quality=94, method=6)
    print(name, 'specks removed', removed, 'edge slivers removed', slivers)
