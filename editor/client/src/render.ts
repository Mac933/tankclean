// Отрисовка карты на canvas: клетки, атласы, кэш карты.
// Мелкая правка вида карты/клеток — только этот файл.
//
// Производительность: земля+объекты+подсветка столкновений рисуются в
// офскрин-кэш. Панорама и щипок — один drawImage готового кэша со
// сдвигом/растяжением; при рисовании/стирании перерисовываются только
// изменившиеся клетки (diff по ссылкам на клетки — normalizeMapTracks
// и инструменты сохраняют ссылки неизменённых клеток). Полная
// пересборка кэша — после окончания жеста и при смене слоя, подсветки,
// тайлов или картинок, но НЕ на каждое движение пальцев при зуме:
// раньше каждый pointermove щипка пересобирал всю карту (на максимуме
// 8000×6080 px), события копились в очереди и редактор «зависал»
// целиком. Разрешение кэша ограничено родными 112px тайла на клетку.
// Сущности, спавн, сетка и курсор — лёгкий оверлей поверх кэша.
import { BUILTIN_ORDER, type Cell, type MapData, type Tile } from "./model";
import { isExactCellSlug, parseAutoSlug, parseSandSlug, tileForSlug } from "./autotile";
import { drawRefCell, isRefSlug, refImage, setRef } from "./ref";

export interface Images {
  atlas: HTMLImageElement | null;
  /** grass_field.webp: one seamless grass field 8x8 cells; every grass
   * cell and every transparent ground feature is drawn over the piece
   * of this field at the cell's own coordinates, so grass runs across
   * the whole map as one cloth — no per-cell shade squares. */
  grass: HTMLImageElement | null;
  autotiles: HTMLImageElement | null;
  exact: HTMLImageElement | null;
  exactGround: HTMLImageElement | null;
  /** original_objects.png: hatch / turret base / turret top tiles cut
   * from Maks's original first-map picture (tools/make_original_objects.py). */
  originalObjects: HTMLImageElement | null;
  tank: HTMLImageElement | null;
  /** Maks's tank skins (2026-12-29): silver / green, white background
   * cut to transparency, barrel pointing right, pivot at centre
   * (tools/make_tank_skins.py). Chosen in the «В бой» test. */
  tankSilver: HTMLImageElement | null;
  tankGreen: HTMLImageElement | null;
  /** «Детализация травы» slider, 0..100: strength of the fine
   * procedural blade detail laid over the bright base grass field.
   * 0 = smooth base field only. Persisted by App. */
  grassQuality: number;
  uploads: Map<string, HTMLImageElement>;
  ensureUpload: (url: string) => HTMLImageElement;
}

// Tiles whose artwork has real transparency (checked in the atlas):
// they must be composited over the ground of the same cell, never over
// the dark canvas background — that was the black spot under pebbles.
export const TRANSPARENT_SLUGS = new Set(["pebbles", "crater", "stone", "stone_2", "brick", "brick_dark", "metal_block", "metal_block_2", "bonus_lightning", "slab", "slab_2", "slab_broken", "slab_broken_2", "slab_broken_3", "hedgehog", "hedgehog_2", "tank", "tank_2"]);

export function isOverlayCell(cell: Cell, tilesBySlug: Map<string, Tile>): boolean {
  if (TRANSPARENT_SLUGS.has(cell.t)) return true;
  // Auto sand is an alpha mask over whatever is underneath (grass in
  // the editor), so its soft edge melts into the ground below.
  if (cell.t.startsWith("sandauto:") || cell.t.startsWith("auto:")) return true;
  const t = tileForSlug(cell.t, tilesBySlug);
  return !!t && t.kind === "decor" && t.layer === "ground";
}

// ---------- Auto sand: soft wavy edge from the neighbour mask ----------
// `sandauto:<mask8>:<feather>:<x>:<y>` (see autotile.ts). The tile is
// Maks's sand texture with an alpha mask: alpha grows from 0 at every
// side facing non-sand to 1 `feather` px inside, the boundary waves
// with low-frequency noise sampled in global map pixels (so the wave
// continues across cells instead of repeating), and grass tufts poke
// through the transition band. Generated once per slug and cached.
const sandTileCache = new Map<string, HTMLCanvasElement>();

function hashNoise(ix: number, iy: number): number {
  let h = (ix * 374761393 + iy * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hashNoise(ix, iy), b = hashNoise(ix + 1, iy);
  const c = hashNoise(ix, iy + 1), d = hashNoise(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x: number, y: number): number {
  return valueNoise(x, y) * 0.65 + valueNoise(x * 2.13 + 31.7, y * 2.13 + 17.3) * 0.35;
}
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function sandAutoTile(
  slug: string, tilesBySlug: Map<string, Tile>, images: Images,
): HTMLCanvasElement | null {
  const parsed = parseSandSlug(slug);
  if (!parsed) return null;
  const sandTile = tilesBySlug.get("sand");
  const uploadUrl = sandTile?.imageUrl ?? null;
  const key = `${slug}|${uploadUrl ?? "atlas"}`;
  const cached = sandTileCache.get(key);
  if (cached) return cached;

  const S = 112;
  const canvas = document.createElement("canvas");
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // Sand texture as-is in every cell (the tile is seamless, so sand
  // meets sand edge-to-edge; mirroring by parity made a visible
  // kaleidoscope inside big patches).
  let drew = false;
  if (uploadUrl) {
    const img = images.ensureUpload(uploadUrl);
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, S, S);
      drew = true;
    }
  }
  if (!drew && images.atlas) {
    const idx = BUILTIN_ORDER.indexOf("sand");
    if (idx >= 0) {
      // +1 inset: без подсоса соседнего тайла атласа по краям
      ctx.drawImage(images.atlas, (idx % 8) * S + 1, Math.floor(idx / 8) * S + 1, S - 2, S - 2, 0, 0, S, S);
      drew = true;
    }
  }
  if (!drew) {
    ctx.fillStyle = "#c2a15e";
    ctx.fillRect(0, 0, S, S);
  }

  const { mask, feather } = parsed;
  if (mask !== 255) {
    const img = ctx.getImageData(0, 0, S, S);
    const data = img.data;
    const nSand = (mask & 1) !== 0, neSand = (mask & 2) !== 0, eSand = (mask & 4) !== 0;
    const seSand = (mask & 8) !== 0, sSand = (mask & 16) !== 0, swSand = (mask & 32) !== 0;
    const wSand = (mask & 64) !== 0, nwSand = (mask & 128) !== 0;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = px + 0.5, y = py + 0.5;
        // Distance to the nearest non-sand region: a side facing
        // non-sand is a half-plane; a lone diagonal non-sand
        // neighbour is a quadrant notch at the corner.
        let d = Infinity;
        if (!nSand) d = Math.min(d, y);
        if (!sSand) d = Math.min(d, S - y);
        if (!wSand) d = Math.min(d, x);
        if (!eSand) d = Math.min(d, S - x);
        if (!nwSand && nSand && wSand) d = Math.min(d, Math.hypot(x, y));
        if (!neSand && nSand && eSand) d = Math.min(d, Math.hypot(S - x, y));
        if (!swSand && sSand && wSand) d = Math.min(d, Math.hypot(x, S - y));
        if (!seSand && sSand && eSand) d = Math.min(d, Math.hypot(S - x, S - y));
        const gx = parsed.x * S + px, gy = parsed.y * S + py;
        // Wavy boundary: the feather width itself undulates along
        // the edge (global noise), alpha still reaches 0 exactly at
        // the cell border so no speckle is cut by the neighbour.
        const wave = fbm(gx / 46, gy / 46) - 0.5;
        const featherEff = Math.max(8, feather * (1 + wave * 0.85));
        let a = smoothstep(0, featherEff, d);
        if (a > 0 && a < 1) {
          const transition = 4 * a * (1 - a);
          // Grass tufts poking through the band, fine sand grain.
          const tuft = fbm(gx / 9 + 100, gy / 9 + 100);
          a *= 1 - 0.55 * smoothstep(0.56, 0.84, tuft) * transition;
          const grain = fbm(gx / 3.5 + 200, gy / 3.5 + 200);
          a *= 0.88 + 0.24 * grain * transition;
        }
        data[(py * S + px) * 4 + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  if (sandTileCache.size > 800) sandTileCache.clear();
  sandTileCache.set(key, canvas);
  return canvas;
}

// Тень — отдельный слой: свет всегда сверху слева, при любом повороте тайла.
const SHADOWED = new Set(["stone", "stone_2", "brick", "brick_dark", "metal_block", "metal_block_2", "hedgehog", "hedgehog_2"]);
// ---------- Grass: one continuous cloth + fine detail layer ----------
// Maks (2026-12-29): at zoom the seams between grass tiles show, and
// he wants a quality/detail setting — more detail when he asks for
// it. The old drawing cut the 8x8 grass field into per-cell pieces
// and drawImage'd each piece separately: at a cell border the
// filtering clamps to the piece's edge pixels, so neighbouring
// pieces meet with a visible line even though the field itself is
// seamless. Now the grass is ONE pattern cloth aligned to the map
// origin: a whole-map fill where possible (editor cache, battle,
// export, backdrop), and for single-cell repaints the same pattern
// clipped to the cell — pattern sampling is a continuous function
// of map coordinates, so there is no border to seam at, at any zoom.
//
// Detail («Детализация травы» slider, images.grassQuality 0..100):
// a transparent 896px canvas (8 cells, 112px per cell) of fine
// procedural blades/speckles in the bright palette of Maks's old
// grass tile, drawn wrapped around the edges so it tiles seamlessly
// with the base field. It is laid over the base with alpha growing
// with the slider; past ~45 a second, finer pass of the same canvas
// (4-cell repeat, offset) adds micro-detail. Generated once, lazily,
// no extra asset bytes. The base stays his bright fine grass — the
// detail only sharpens it, no mossy patches. (Was 1792px/38k strokes:
// generating it blocked the first editor frame on a phone.)
const GRASS_DETAIL_SIZE = 896; // 8 cells x 112px
let grassDetailCanvas: HTMLCanvasElement | null = null;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGrassDetail(): HTMLCanvasElement | null {
  if (grassDetailCanvas) return grassDetailCanvas;
  const S = GRASS_DETAIL_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rnd = mulberry32(20261229);
  // Bright fine-grass palette around the old tile's mean (95,128,19):
  // yellow-green tips, mid greens, deep shadow blades.
  const palette: [string, number][] = [
    ["#c9e66a", 0.5], ["#aede54", 0.5], ["#93d63e", 0.45],
    ["#74b92f", 0.4], ["#5da128", 0.38], ["#47851f", 0.36],
    ["#356b18", 0.34], ["#265212", 0.32],
  ];
  const pick = (): [string, number] => {
    // bias toward mid tones, tips and shadows rarer
    const t = (rnd() + rnd()) / 2;
    const idx = Math.min(palette.length - 1, Math.floor(t * palette.length));
    return palette[idx] ?? ["#74b92f", 0.4];
  };
  ctx.lineCap = "round";
  // Blades: short slightly-curved strokes leaning mostly upward.
  const blades = 12000;
  for (let i = 0; i < blades; i++) {
    const x = rnd() * S, y = rnd() * S;
    const len = 4 + rnd() * 6;
    const tilt = (rnd() - 0.5) * 1.1;
    const bend = (rnd() - 0.5) * 3;
    const [color, alpha] = pick();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * (0.55 + rnd() * 0.7);
    ctx.lineWidth = 0.8 + rnd() * 1.1;
    const dx = Math.sin(tilt) * len, dy = -Math.cos(tilt) * len;
    const offsets: [number, number][] = [[0, 0]];
    if (x < 14) offsets.push([S, 0]); else if (x > S - 14) offsets.push([-S, 0]);
    if (y < 14) offsets.push([0, S]); else if (y > S - 14) offsets.push([0, -S]);
    if (offsets.length > 1 && x !== y) {
      // corner wrap: combine both shifts when near a corner
      const ox = x < 14 ? S : x > S - 14 ? -S : 0;
      const oy = y < 14 ? S : y > S - 14 ? -S : 0;
      if (ox !== 0 && oy !== 0) offsets.push([ox, oy]);
    }
    for (const [ox, oy] of offsets) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + dx * 0.5 + bend, y + oy + dy * 0.55, x + ox + dx + bend, y + oy + dy);
      ctx.stroke();
    }
  }
  // Speckles: tiny bright/dark grains between the blades.
  const dots = 7000;
  for (let i = 0; i < dots; i++) {
    const x = rnd() * S, y = rnd() * S;
    const [color, alpha] = pick();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * (0.5 + rnd() * 0.8);
    const r = 0.5 + rnd() * 0.9;
    const offsets: [number, number][] = [[0, 0]];
    if (x < 4) offsets.push([S, 0]); else if (x > S - 4) offsets.push([-S, 0]);
    if (y < 4) offsets.push([0, S]); else if (y > S - 4) offsets.push([0, -S]);
    for (const [ox, oy] of offsets) {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  grassDetailCanvas = canvas;
  return canvas;
}

const grassPatternCache = new WeakMap<object, CanvasPattern>();
function patternFor(ctx: CanvasRenderingContext2D, src: HTMLImageElement | HTMLCanvasElement): CanvasPattern | null {
  let pattern = grassPatternCache.get(src);
  if (!pattern) {
    pattern = ctx.createPattern(src, "repeat") ?? undefined;
    if (pattern) grassPatternCache.set(src, pattern);
  }
  return pattern ?? null;
}

/** Fill a rect with the grass cloth. Coordinates are in the ctx's
 * current user space: (x, y, w, h) is the rect, `cell` the on-screen
 * size of one map cell, (originX, originY) where cell (0,0)'s corner
 * sits. Base field + detail layers share that alignment, so fills
 * of neighbouring rects continue each other with no seam. */
export function fillGrassCloth(
  ctx: CanvasRenderingContext2D, images: Images,
  x: number, y: number, w: number, h: number,
  cell: number, originX: number, originY: number,
  detail = true,
) {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  let drewBase = false;
  if (images.grass) {
    const pattern = patternFor(ctx, images.grass);
    if (pattern) {
      try {
        pattern.setTransform(new DOMMatrix().translate(originX, originY).scale(cell / 112));
        ctx.fillStyle = pattern;
        ctx.fillRect(x, y, w, h);
        drewBase = true;
      } catch { /* fall through to flat fill */ }
    }
  }
  if (!drewBase) {
    ctx.fillStyle = "#4c6128";
    ctx.fillRect(x, y, w, h);
  }
  const q = detail ? Math.max(0, Math.min(100, images.grassQuality || 0)) / 100 : 0;
  if (q > 0.01) {
    const detail = makeGrassDetail();
    if (detail) {
      const pattern = patternFor(ctx, detail);
      if (pattern) {
        try {
          // Main detail pass: 112 texture px per cell.
          pattern.setTransform(new DOMMatrix().translate(originX, originY).scale(cell / 112));
          ctx.globalAlpha = Math.pow(q, 0.8) * 0.95;
          ctx.fillStyle = pattern;
          ctx.fillRect(x, y, w, h);
          // Micro pass at high quality: same blades at half size
          // (224 texture px per cell), offset so it does not echo
          // the main pass.
          const micro = Math.max(0, (q - 0.45) / 0.55);
          if (micro > 0.01) {
            pattern.setTransform(new DOMMatrix()
              .translate(originX + cell * 1.37, originY + cell * 2.61)
              .scale(cell / 224));
            ctx.globalAlpha = micro * 0.5;
            ctx.fillRect(x, y, w, h);
          }
        } catch { /* detail is decoration; base already drawn */ }
      }
    }
  }
  ctx.restore();
}

/** Grass for one cell (cx, cy): the same cloth, clipped to the cell
 * rect snapped to whole device pixels so neighbouring cells tile
 * the screen exactly, while the pattern itself is aligned to the
 * map origin in device space — no per-piece edge, no seam. */
export function drawGrassField(
  ctx: CanvasRenderingContext2D, images: Images, cx: number, cy: number,
  px: number, py: number, size: number,
) {
  const m = ctx.getTransform();
  const x0 = Math.round(px * m.a + py * m.c + m.e), x1 = Math.round((px + size) * m.a + py * m.c + m.e);
  const y0 = Math.round(px * m.b + py * m.d + m.f), y1 = Math.round(px * m.b + (py + size) * m.d + m.f);
  // Map origin and exact (unrounded) cell size in device pixels:
  // every cell derives the same alignment, so the cloth is
  // continuous across the snapped rect borders.
  const originX = (px - cx * size) * m.a + (py - cy * size) * m.c + m.e;
  const originY = (px - cx * size) * m.b + (py - cy * size) * m.d + m.f;
  const cellDev = size * Math.hypot(m.a, m.b);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  fillGrassCloth(ctx, images, x0, y0, x1 - x0, y1 - y0, cellDev, originX, originY);
  ctx.restore();
}

/** Grass cloth continuing past the map edges (pan area / battle
 * camera), dimmed so the map itself stands out. */
export function drawGrassBackdrop(
  ctx: CanvasRenderingContext2D, images: Images,
  ox: number, oy: number, cw: number, ch: number, scale: number,
) {
  ctx.fillStyle = "#14170f";
  ctx.fillRect(0, 0, cw, ch);
  // Backdrop is dimmed to near-silhouette: base cloth only, no detail
  // passes — they cost two extra full-canvas pattern fills per frame
  // for texture nobody can see under the dim layer.
  fillGrassCloth(ctx, images, 0, 0, cw, ch, scale, ox, oy, false);
  ctx.fillStyle = "rgba(8,12,5,0.45)";
  ctx.fillRect(0, 0, cw, ch);
}

export function drawCell(
  ctx: CanvasRenderingContext2D, cell: Cell, px: number, py: number, size: number,
  tilesBySlug: Map<string, Tile>, images: Images, cx = 0, cy = 0,
) {
  if (cell.hidden) return;
  // Grass is the continuous field, never a per-cell tile variant
  // (rot/flip of a grass cell would tear the cloth, so they are ignored).
  if ((cell.t === "grass" || cell.t === "grass_2") && !tilesBySlug.get(cell.t)?.imageUrl) {
    drawGrassField(ctx, images, cx, cy, px, py, size);
    return;
  }
  if (isRefSlug(cell.t)) { drawRefCell(ctx, cell.t, px, py, size); return; }
  // Dest rect snapped to whole device pixels, exactly the cell: no
  // 1px overlap into the neighbour (that spill showed as a thin
  // phantom line of the neighbouring tile's edge on the grass) and
  // no fractional-edge gap either. Atlas-like source rects below
  // are inset by 1px so filtering cannot bleed the next tile in.
  const m0 = ctx.getTransform();
  const axisAligned = Math.abs(m0.b) < 1e-6 && Math.abs(m0.c) < 1e-6;
  ctx.save();
  let dw = size, dh = size;
  if (axisAligned) {
    const xa = Math.round(px * m0.a + m0.e), xb = Math.round((px + size) * m0.a + m0.e);
    const ya = Math.round(py * m0.d + m0.f), yb = Math.round((py + size) * m0.d + m0.f);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate((xa + xb) / 2, (ya + yb) / 2);
    dw = Math.abs(xb - xa); dh = Math.abs(yb - ya);
    if (cell.rot === 90 || cell.rot === 270) { const t = dw; dw = dh; dh = t; }
  } else {
    ctx.translate(px + size / 2, py + size / 2);
  }
  if (cell.rot) ctx.rotate((cell.rot * Math.PI) / 180);
  if (cell.flip) ctx.scale(-1, 1);
  const s = dw; // dest width; dh differs by at most 1 device px
  const drawDest = (img: CanvasImageSource, sx: number, sy: number, sw: number, sh: number) =>
    ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  const auto = parseAutoSlug(cell.t);
  if (cell.t.startsWith("sandauto:")) {
    const tile = sandAutoTile(cell.t, tilesBySlug, images);
    if (tile) drawDest(tile, 0, 0, 112, 112);
    else { ctx.fillStyle = "#c2a15e"; ctx.fillRect(-dw / 2, -dh / 2, dw, dh); }
  } else if (auto && images.autotiles) {
    // autotiles atlas: family*32 + phase*16 + mask, 8 per row, 112px tiles
    const idx = (auto.family === "road" ? 32 : 0) + auto.phase * 16 + auto.mask;
    drawDest(images.autotiles, (idx % 8) * 112 + 1, Math.floor(idx / 8) * 112 + 1, 110, 110);
  } else if (cell.t.startsWith("hatch:")) {
    // Monolithic hatch: the original hatch plate cut out with
    // transparency (original_objects.png tile 0), centred in its cell
    // over the ground. Falls back to the exact-map crop while the
    // image loads.
    if (images.originalObjects) {
      drawDest(images.originalObjects, 1, 1, 110, 110);
    } else if (images.exact) {
      const [, r, c, dx = 0, dy = 0] = cell.t.split(":").map(Number);
      if (r !== undefined && c !== undefined) {
        drawDest(images.exact, c * 112 + dx + 1, r * 112 + dy + 1, 110, 110);
      }
    }
  } else if (isExactCellSlug(cell.t)) {
    // "exact:r:c" = a cell of Maks's exact first-map picture;
    // "exactg:r:c" = the same cell of the cleaned ground picture (baked
    // walls/hedgehogs/turrets removed, track/road/grass untouched and
    // shifted onto the editor grid), so the physical map's ground joins
    // pixel-for-pixel as in the original and object tiles in their
    // cells stand exactly where the original objects stand.
    const [, r, c, dx = 0, dy = 0] = cell.t.split(":").map(Number);
    const img = cell.t.startsWith("exactg:") ? images.exactGround : images.exact;
    if (img && r !== undefined && c !== undefined) {
      // Источник inset на 1px, как в атласе: без этого фильтрация
      // подсасывала край соседней клетки картинки (светлая кромка
      // плиты/дороги) тонкой фантомной линией на траве рядом.
      drawDest(img, c * 112 + dx + 1, r * 112 + dy + 1, 110, 110);
    }
  } else {
    const tile = tileForSlug(cell.t, tilesBySlug);
    if (tile?.imageUrl && !auto) {
      const img = images.ensureUpload(tile.imageUrl);
      if (img.complete && img.naturalWidth > 0) ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      else { ctx.fillStyle = "#4a5238"; ctx.fillRect(-dw / 2, -dh / 2, dw, dh); }
    } else if (tile?.builtinKey && images.atlas) {
      const idx = BUILTIN_ORDER.indexOf(tile.builtinKey);
      if (idx >= 0) {
        if (SHADOWED.has(tile.builtinKey)) {
          const dev = axisAligned ? dw : size * Math.hypot(m0.a, m0.b);
          ctx.shadowColor = "rgba(12,18,4,0.6)";
          ctx.shadowBlur = dev * 0.06;
          ctx.shadowOffsetX = dev * 0.035;
          ctx.shadowOffsetY = dev * 0.05;
        }
        drawDest(images.atlas, (idx % 8) * 112 + 1, Math.floor(idx / 8) * 112 + 1, 110, 110); // +1: без подсоса соседнего тайла
      }
    } else {
      ctx.fillStyle = "#5a2d24"; ctx.fillRect(-dw / 2, -dh / 2, dw, dh);
      ctx.strokeStyle = "#e0a32e"; ctx.lineWidth = Math.max(1, size / 24);
      ctx.beginPath();
      ctx.moveTo(-s / 2, -s / 2); ctx.lineTo(s / 2, s / 2);
      ctx.moveTo(s / 2, -s / 2); ctx.lineTo(-s / 2, s / 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Turret as in the original picture: square base plate that never
 * rotates, dark dome + barrel (original_objects.png tiles 1 and 2)
 * rotating over it. Angle convention: 0 = up, 90 = right (the
 * barrel points right in the picture). Centred at (px, py). */
export function drawTurret(
  ctx: CanvasRenderingContext2D, px: number, py: number, size: number,
  angleDeg: number, tilesBySlug: Map<string, Tile>, images: Images,
) {
  const s = size;
  if (images.originalObjects) {
    ctx.drawImage(images.originalObjects, 113, 1, 110, 110, px - s / 2, py - s / 2, s, s);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(((angleDeg - 90) * Math.PI) / 180);
    ctx.drawImage(images.originalObjects, 225, 1, 110, 110, -s / 2, -s / 2, s, s);
    ctx.restore();
    return;
  }
  drawCell(ctx, { t: "metal_block", rot: 0, flip: false }, px - size / 2, py - size / 2, size, tilesBySlug, images);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.fillStyle = "#2c2f2a"; ctx.fillRect(-size * 0.06, -size * 0.62, size * 0.12, size * 0.45);
  ctx.beginPath(); ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "#4b5049"; ctx.fill();
  ctx.restore();
}

/** Red health bar above a turret, like the original picture. */
export function drawHpBar(
  ctx: CanvasRenderingContext2D, px: number, py: number, size: number, frac: number,
) {
  const w = size * 1.3, h = Math.max(4, size * 0.17);
  const x = px - w / 2, y = py - size * 0.78;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2.5);
  ctx.fillStyle = "rgba(30,10,8,0.85)";
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = "#d81f14";
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(x, y, w, h * 0.38);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2.5);
  ctx.strokeStyle = "rgba(90,10,5,0.9)";
  ctx.lineWidth = Math.max(1, size / 40);
  ctx.stroke();
}

/** Draw a ground-layer cell over the continuous grass field: plain
 * grass, transparent decor, auto track/sand edges and the exact
 * first-map picture (its grass is transparent in the asset) all show
 * the same field underneath, so no shade squares and no garbage
 * remnants appear anywhere, whatever was erased or painted over. */
export function drawGroundCell(
  ctx: CanvasRenderingContext2D, cell: Cell | null, px: number, py: number, size: number,
  tilesBySlug: Map<string, Tile>, images: Images, cx = 0, cy = 0,
  grassAlreadyDrawn = false,
) {
  const grassTile = tilesBySlug.get("grass");
  if (grassTile?.imageUrl) {
    // Maks replaced the grass tile with his own picture: use it as-is.
    drawCell(ctx, { t: "grass", rot: 0, flip: false }, px, py, size, tilesBySlug, images, cx, cy);
  } else if (!grassAlreadyDrawn) {
    drawGrassField(ctx, images, cx, cy, px, py, size);
  }
  if (!cell || cell.t === "grass" || cell.t === "grass_2") return;
  drawCell(ctx, cell, px, py, size, tilesBySlug, images, cx, cy);
}

// ---------- Cached editor map rendering ----------

export interface EditorView { scale: number; ox: number; oy: number }

/** CSS transform that makes a canvas bitmap drawn at `base` view look
 * exactly like the same scene drawn at `current` view (transform-origin
 * 0 0): a point p of the bitmap lands at tx + k*p, and the map point
 * under it moves from base.ox + wx*base.scale to
 * current.ox + wx*current.scale — the same place. This is the whole
 * pinch/pan preview: the compositor stretches the ready bitmap, the
 * editor does no React render and no canvas repaint per finger move. */
export function previewTransform(base: EditorView, current: EditorView): { k: number; tx: number; ty: number } {
  const k = current.scale / base.scale;
  return { k, tx: current.ox - k * base.ox, ty: current.oy - k * base.oy };
}

/** Next view for one pinch step: zoom by dist/prevDist around the
 * fingers, keeping the world point that was under the previous
 * midpoint under the new midpoint (zoom + follow in one step). */
export function pinchView(
  v: EditorView,
  prev: { dist: number; cx: number; cy: number },
  dist: number, cx: number, cy: number,
): EditorView {
  const scale = Math.max(8, Math.min(160, v.scale * (dist / Math.max(1, prev.dist))));
  const wx = (prev.cx - v.ox) / v.scale, wy = (prev.cy - v.oy) / v.scale;
  return { scale, ox: cx - wx * scale, oy: cy - wy * scale };
}

interface MapCache {
  canvas: HTMLCanvasElement;
  cellDev: number; // device px per cell the cache was built at
  cell: number; // CSS px per cell in cache space (cellDev / dpr)
  dpr: number;
  width: number; height: number;
  ground: (Cell | null)[]; objects: (Cell | null)[];
  layer: string; showCollision: boolean;
  tilesBySlug: Map<string, Tile>; imgTick: number; ref: MapData["ref"];
  grassQuality: number;
}

export interface MapCacheRef { current: MapCache | null }
export function createMapCache(): MapCacheRef { return { current: null }; }

function drawCellStack(
  ctx: CanvasRenderingContext2D, map: MapData, i: number, size: number,
  layer: string, showCollision: boolean, tilesBySlug: Map<string, Tile>, images: Images,
  part: "ground" | "objects", grassAlreadyDrawn = false,
) {
  const x = i % map.width, y = Math.floor(i / map.width);
  const px = x * size, py = y * size;
  if (part === "ground") { drawGroundCell(ctx, map.ground[i] ?? null, px, py, size, tilesBySlug, images, x, y, grassAlreadyDrawn); return; }
  const o = map.objects[i];
  if (o) {
    ctx.globalAlpha = layer === "ground" ? 0.55 : 1;
    drawCell(ctx, o, px, py, size, tilesBySlug, images, x, y);
    ctx.globalAlpha = 1;
  }
  if (showCollision) {
    const g = map.ground[i];
    const ot = o ? tileForSlug(o.t, tilesBySlug) : undefined;
    const gt = g && !isExactCellSlug(g.t) ? tileForSlug(g.t, tilesBySlug) : undefined;
    if ((ot && !ot.passable) || (gt && !gt.passable) || o?.t.startsWith("hatch:")) {
      ctx.fillStyle = "rgba(200,69,44,0.35)";
      ctx.fillRect(px, py, size, size);
      ctx.strokeStyle = "#c8452c"; ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 1, py + 1, size - 2, size - 2);
    }
  }
}

/** Draw the whole editor scene. `ctx` must already be transformed by dpr
 * (CSS-pixel space); the cache itself is kept in device pixels.
 * `fastView` = a pinch/pan/wheel gesture is in flight: the existing
 * cache is blitted scaled and the backdrop is a flat fill, so a frame
 * costs one drawImage. The crisp cache is rebuilt once, when the
 * gesture ends (fastView flips back to false). */
export function drawEditorMap(
  ctx: CanvasRenderingContext2D, cacheRef: MapCacheRef,
  opts: {
    map: MapData; view: EditorView; cw: number; ch: number; dpr: number;
    layer: string; showCollision: boolean; showGrid: boolean;
    hover: { x: number; y: number } | null;
    tilesBySlug: Map<string, Tile>; images: Images; imgTick: number; refOpacity?: number;
    fastView?: boolean;
  },
) {
  const { map, view, cw, ch, dpr, layer, showCollision, showGrid, hover, tilesBySlug, images, imgTick } = opts;
  const { scale, ox, oy } = view;
  const fastView = !!opts.fastView;
  setRef(map.ref);
  if (map.ref) refImage(map.ref.src, () => { cacheRef.current = null; });
  if (fastView) {
    // Flat dimmed green while fingers move; the patterned cloth
    // returns with the settled frame.
    ctx.fillStyle = "#27351a";
    ctx.fillRect(0, 0, cw, ch);
  } else {
    drawGrassBackdrop(ctx, images, ox, oy, cw, ch, scale);
  }

  // Cache resolution: below the tiles' native 112px per cell and
  // never above ~4MP total — the settled rebuild after a pinch is
  // one synchronous raster of this canvas, and at 9MP it froze the
  // phone for a visible beat after every zoom.
  const maxCellDev = Math.min(96, Math.sqrt(4_000_000 / Math.max(1, map.width * map.height)));
  const cellDev = Math.max(8, Math.min(scale * dpr, maxCellDev));
  let cache = cacheRef.current;
  const compatible = !!cache
    && cache.width === map.width && cache.height === map.height
    && cache.layer === layer && cache.showCollision === showCollision
    && cache.tilesBySlug === tilesBySlug && cache.ref === map.ref && cache.imgTick === imgTick
    && cache.grassQuality === images.grassQuality;
  // Rebuild for scale only once settled, and only when the zoom moved
  // enough to matter — small zooms just stretch the cache a little.
  const scaleStale = !cache || cellDev / cache.cellDev < 0.72 || cellDev / cache.cellDev > 1.38;
  // Dirty cells (reference diff) are computed only for a settled
  // frame. While fingers move (fastView) the ready cache is blitted
  // as-is NO MATTER WHAT changed underneath — tiles refetched by an
  // autosave, a late image, a rolled-back stroke: the previous fix
  // still rebuilt the whole map mid-pinch whenever the cache turned
  // "incompatible", which is one of the freezes Maks kept hitting.
  // Everything settles in the first frame after the gesture.
  let dirty: Set<number> | null = null;
  if (!fastView && compatible && cache && (cache.ground !== map.ground || cache.objects !== map.objects)) {
    dirty = new Set<number>();
    for (let i = 0; i < map.width * map.height; i++) {
      if (cache.ground[i] !== map.ground[i] || cache.objects[i] !== map.objects[i]) {
        const x = i % map.width, y = Math.floor(i / map.width);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height) dirty.add(ny * map.width + nx);
        }
      }
    }
  }
  // Repainting most of the map cell-by-cell (clip + grass pattern per
  // cell) is far slower than one full rebuild with a single cloth
  // fill — undo/redo and stroke rollback land here.
  const dirtyTooBig = dirty !== null && dirty.size > map.width * map.height * 0.5;
  const sameDims = !!cache && cache.width === map.width && cache.height === map.height;
  const rebuild = !cache || (!fastView && (!compatible || scaleStale || dirtyTooBig)) || (fastView && !sameDims);
  if (rebuild) {
    const cell = cellDev / dpr; // CSS px per cell in cache space
    const canvas = cache?.canvas ?? document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(map.width * cellDev));
    canvas.height = Math.max(1, Math.round(map.height * cellDev));
    const cctx = canvas.getContext("2d");
    if (cctx) {
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The whole grass cloth in one fill (unless Maks replaced the
      // grass tile with his own picture, drawn per cell as before):
      // no cell borders in the grass at any zoom.
      const clothDrawn = !tilesBySlug.get("grass")?.imageUrl;
      if (clothDrawn) fillGrassCloth(cctx, images, 0, 0, map.width * cell, map.height * cell, cell, 0, 0);
      for (let i = 0; i < map.width * map.height; i++) {
        drawCellStack(cctx, map, i, cell, layer, showCollision, tilesBySlug, images, "ground", clothDrawn);
      }
      for (let i = 0; i < map.width * map.height; i++) {
        drawCellStack(cctx, map, i, cell, layer, showCollision, tilesBySlug, images, "objects");
      }
    }
    cache = {
      canvas, cellDev, cell, dpr, width: map.width, height: map.height,
      ground: map.ground, objects: map.objects,
      layer, showCollision, tilesBySlug, imgTick, ref: map.ref,
      grassQuality: images.grassQuality,
    };
    cacheRef.current = cache;
  } else if (dirty && dirty.size > 0 && cache) {
    // Only the cells whose reference changed are repainted (a brush
    // stroke touches a handful, incl. autotile neighbours that became
    // turns/ends). Neighbours are included because cells overlap by 1px.
    const cctx = cache.canvas.getContext("2d");
    if (cctx) {
      // Repaint in the cache's own resolution, which may differ from
      // the current zoom while a gesture is in flight.
      cctx.setTransform(cache.dpr, 0, 0, cache.dpr, 0, 0);
      const cell = cache.cell;
      for (const i of dirty) {
        const x = i % map.width, y = Math.floor(i / map.width);
        cctx.save();
        cctx.beginPath();
        cctx.rect(x * cell, y * cell, cell, cell);
        cctx.clip();
        drawCellStack(cctx, map, i, cell, layer, showCollision, tilesBySlug, images, "ground");
        for (const [dx, dy] of [[1, 1], [0, 1], [1, 0], [0, 0]] as const) {
          if (x >= dx && y >= dy) drawCellStack(cctx, map, i - dy * map.width - dx, cell, layer, false, tilesBySlug, images, "objects");
        }
        if (showCollision) drawCellStack(cctx, map, i, cell, layer, true, tilesBySlug, images, "objects");
        cctx.restore();
      }
    }
    cache.ground = map.ground;
    cache.objects = map.objects;
  }
  if (!cache) return;
  // Blit the cache at the current zoom. When it was built at exactly
  // this scale, snap the origin to whole device pixels (resampling at
  // a fractional offset can reintroduce hairlines); while zooming,
  // stretch it smoothly — the crisp rebuild happens on gesture end.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = fastView ? "low" : "high";
  const exactScale = Math.abs(cache.cellDev - scale * dpr) < 0.01;
  ctx.drawImage(
    cache.canvas,
    exactScale ? Math.round(ox * dpr) / dpr : ox,
    exactScale ? Math.round(oy * dpr) / dpr : oy,
    map.width * scale, map.height * scale,
  );

  const refOpacity = opts.refOpacity ?? 0;
  if (map.ref && refOpacity > 0) {
    const img = refImage(map.ref.src), k = scale / map.ref.cell;
    ctx.globalAlpha = refOpacity;
    ctx.drawImage(img, ox - map.ref.x * k, oy - map.ref.y * k, img.naturalWidth * k, img.naturalHeight * k);
    ctx.globalAlpha = 1;
  }
  // ---- dynamic overlay: entities, spawn, grid, border, hover ----
  for (const ent of map.entities) {
    const px = ox + ent.x * scale, py = oy + ent.y * scale;
    if (ent.kind === "turret") {
      drawTurret(ctx, px, py, scale, ent.angle, tilesBySlug, images);
      drawHpBar(ctx, px, py, scale, 1);
    } else {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((ent.angle * Math.PI) / 180);
      drawCell(ctx, { t: "tank_2", rot: 0, flip: false }, -scale / 2, -scale / 2, scale, tilesBySlug, images);
      ctx.restore();
    }
    ctx.strokeStyle = "#c8452c"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, scale * 0.52, 0, Math.PI * 2); ctx.stroke();
  }
  if (map.spawn) {
    const px = ox + map.spawn.x * scale, py = oy + map.spawn.y * scale;
    if (images.tank) {
      const frame = ((Math.round((map.spawn.angle + 180) / 22.5) % 16) + 16) % 16;
      ctx.drawImage(images.tank, frame * 96 + 1, 1, 94, 94, px - scale / 2, py - scale / 2, scale, scale);
    }
    ctx.strokeStyle = "#8fbf4d"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px, py, scale * 0.55, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#8fbf4d";
    ctx.font = `bold ${Math.max(10, scale * 0.3)}px system-ui`;
    ctx.textAlign = "center";
    ctx.fillText("СТАРТ", px, py - scale * 0.62);
  }
  if (showGrid && scale >= 14) {
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= map.width; x++) { ctx.moveTo(ox + x * scale, oy); ctx.lineTo(ox + x * scale, oy + map.height * scale); }
    for (let y = 0; y <= map.height; y++) { ctx.moveTo(ox, oy + y * scale); ctx.lineTo(ox + map.width * scale, oy + y * scale); }
    ctx.stroke();
  }
  ctx.strokeStyle = "#7a8c3f"; ctx.lineWidth = 2;
  ctx.strokeRect(ox, oy, map.width * scale, map.height * scale);
  if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < map.width && hover.y < map.height) {
    ctx.strokeStyle = "#e0a32e"; ctx.lineWidth = 2;
    ctx.strokeRect(ox + hover.x * scale, oy + hover.y * scale, scale, scale);
  }
}
