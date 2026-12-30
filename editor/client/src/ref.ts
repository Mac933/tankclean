// Подложка-картинка: клетки "ref:c:r" рисуются куском этой картинки 1:1.
import type { Cell, MapData } from "./model";

export interface RefImage { src: string; x: number; y: number; cell: number }
const cache = new Map<string, HTMLImageElement>();
let current: RefImage | undefined;
export function setRef(r: RefImage | undefined) { current = r; }

export function refImage(src: string, onLoad?: () => void): HTMLImageElement {
  let img = cache.get(src);
  if (!img) { img = new Image(); img.src = src; cache.set(src, img); }
  if (!img.complete && onLoad) img.addEventListener("load", onLoad, { once: true });
  return img;
}

export const isRefSlug = (t: string) => t.startsWith("ref:");
export const refCell = (x: number, y: number): Cell => ({ t: `ref:${x}:${y}`, rot: 0, flip: false });

/** Draws the picture piece; parts outside the picture stay as they were. */
export function drawRefCell(ctx: CanvasRenderingContext2D, slug: string, dx: number, dy: number, size: number) {
  if (!current) return;
  const img = refImage(current.src);
  if (!img.complete || !img.naturalWidth) return;
  const [, c = 0, r = 0] = slug.split(":").map(Number);
  const sx = current.x + c * current.cell, sy = current.y + r * current.cell;
  const gx0 = Math.max(0, Math.round(sx)), gy0 = Math.max(0, Math.round(sy));
  const gx1 = Math.min(img.naturalWidth, Math.round(sx + current.cell)), gy1 = Math.min(img.naturalHeight, Math.round(sy + current.cell));
  // Источник inset на 1px (растянут на ту же клетку): фильтрация не
  // должна подсасывать край соседней клетки тонкой фантомной линией.
  const x0 = gx0 + 1, y0 = gy0 + 1, x1 = gx1 - 1, y1 = gy1 - 1;
  if (x1 <= x0 || y1 <= y0) return;
  const k = size / current.cell;
  // Dest snapped to whole device pixels, exactly the cell, so the
  // picture piece cannot spill a hairline into the next cell.
  const m = ctx.getTransform();
  if (Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6) {
    const xa = Math.round(dx * m.a + m.e), xb = Math.round((dx + size) * m.a + m.e);
    const ya = Math.round(dy * m.d + m.f), yb = Math.round((dy + size) * m.d + m.f);
    const kx = (xb - xa) / size, ky = (yb - ya) / size;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0,
      xa + (gx0 - sx) * k * kx, ya + (gy0 - sy) * k * ky, (gx1 - gx0) * k * kx, (gy1 - gy0) * k * ky);
    ctx.restore();
    return;
  }
  ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0, dx + (gx0 - sx) * k, dy + (gy0 - sy) * k, (gx1 - gx0) * k, (gy1 - gy0) * k);
}

/** Every cell that touches the picture becomes a picture cell. Objects stay
 * for collisions but are hidden, the picture already shows them. */
export function fillFromRef(map: MapData): MapData {
  const ref = map.ref;
  if (!ref) return map;
  const img = refImage(ref.src);
  const ground = [...map.ground], objects = [...map.objects];
  for (let i = 0; i < ground.length; i++) {
    const x = i % map.width, y = Math.floor(i / map.width);
    const sx = ref.x + x * ref.cell, sy = ref.y + y * ref.cell;
    if (sx >= img.naturalWidth || sy >= img.naturalHeight || sx + ref.cell <= 0 || sy + ref.cell <= 0) continue;
    ground[i] = refCell(x, y);
    const o = objects[i];
    if (o) objects[i] = { ...o, hidden: true };
  }
  return { ...map, ground, objects };
}
