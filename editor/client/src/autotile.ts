// Автотайлинг колеи, асфальтовой дороги и песка («Авто-повороты»).
// Мелкая правка поворотов/стыков/концов ленты и краёв песка — этот
// файл (+ картинки вариантов ленты в tools/make_autotiles.py ->
// autotiles_atlas.png; мягкий край песка рисует render.ts по маске).
//
// Лента: любая клетка trench_*/road_* переписывается в
// `auto:<семейство>:<маска>:<фаза>`, маска — биты соседей той же ленты
// (N=1,E=2,S=4,W=8). Варианты (прямая, углы, T, крест, конец,
// одиночная) лежат в autotiles_atlas.png и взяты из точной картинки
// первой карты Maks, поэтому нарисованная рукой колея/дорога той же
// ширины и цвета, что на картинке, а соседние клетки стыкуются
// полоса к полосе. Концы распознаются сами: клетка с одним соседом
// ленты — красивый затухающий конец, одиночная — затухающий обрывок.
// Соседняя земля продолжением НЕ считается: песок, плиты, трава,
// кратер рядом с концом ленты конец не отменяют (раньше песочное
// пятно и плиты точной картинки считались продолжением — конец
// колеи рядом с песком обрывался, Maks это и показал).
//
// Песок: любая клетка sand/sand_edge переписывается в
// `sandauto:<маска8>:<растушёвка>:<x>:<y>`, маска8 — биты восьми
// соседей-песка (N=1,NE=2,E=4,SE=8,S=16,SW=32,W=64,NW=128).
// render.ts по маске рисует мягкий волнистый край к траве с
// травинками, как на оригинале: рисуешь пятно песка любой кистью —
// край сам плавный, при рисовании/стирании края перестраиваются.
// Растушёвка — ширина мягкого края в пикселях тайла (ползунок в
// панели инструментов), x/y нужны шуму края, чтобы волна не
// повторялась в каждой клетке. Отдельный тайл «Песок край» — для
// ручного режима при выключенном авто.
//
// normalizeMapTracks() вызывается только когда авто-повороты
// включены (рисование, стирание, заливка, загрузка, импорт,
// изменение размера, случайная карта, включение авто обратно).
// Поэтому она перестраивает ВСЕ клетки ленты и песка, включая
// поставленные вручную при выключенном авто: авто включено —
// повороты, концы и края песка дорисовываются сами везде. Пока авто
// выключено, normalize не вызывается и ручные клетки стоят ровно
// как поставлены, с их поворотом и зеркалом.
import type { Cell, MapData, Tile } from "./model";

export type TrackFamily = "trench" | "road";
const TRENCH_SLUGS = new Set(["trench_bend", "trench_corner", "trench_end", "trench_h", "trench_v"]);
const ROAD_SLUGS = new Set(["road_cross", "road_end", "road_h", "road_v"]);

export function trackFamily(slug: string): TrackFamily | null {
  if (TRENCH_SLUGS.has(slug) || slug.startsWith("auto:trench:")) return "trench";
  if (ROAD_SLUGS.has(slug) || slug.startsWith("auto:road:")) return "road";
  return null;
}
export function baseTrackSlug(family: TrackFamily): string {
  return family === "trench" ? "trench_v" : "road_v";
}
/** Sand brush family: plain sand, the manual edge tile, auto variants. */
export function isSandSlug(slug: string): boolean {
  return slug === "sand" || slug === "sand_edge" || slug.startsWith("sandauto:");
}
export const SAND_FEATHER_DEFAULT = 55;
export function clampSandFeather(v: number): number {
  return Math.max(8, Math.min(104, Math.round(v) || SAND_FEATHER_DEFAULT));
}
/** Tile definition for a cell slug; autotile variants use the base tile's properties. */
export function tileForSlug(slug: string, tilesBySlug: Map<string, Tile>): Tile | undefined {
  const direct = tilesBySlug.get(slug);
  if (direct) return direct;
  if (slug.startsWith("sandauto:")) return tilesBySlug.get("sand");
  const fam = trackFamily(slug);
  return fam ? tilesBySlug.get(baseTrackSlug(fam)) : undefined;
}
/** Cells drawn from the exact first-map pictures, not from the palette. */
export function isExactCellSlug(slug: string): boolean {
  return slug.startsWith("exact:") || slug.startsWith("exactg:") || slug.startsWith("hatch:");
}
export function parseAutoSlug(slug: string): { family: TrackFamily; mask: number; phase: number } | null {
  const m = /^auto:(trench|road):(\d{1,2})(?::([01]))?$/.exec(slug);
  if (!m) return null;
  return { family: m[1] as TrackFamily, mask: Math.min(15, Number(m[2])), phase: Number(m[3] ?? 0) };
}
export function parseSandSlug(slug: string): { mask: number; feather: number; x: number; y: number } | null {
  const m = /^sandauto:(\d{1,3}):(\d{1,3}):(\d{1,3}):(\d{1,3})$/.exec(slug);
  if (!m) return null;
  return {
    mask: Math.min(255, Number(m[1])),
    feather: clampSandFeather(Number(m[2])),
    x: Number(m[3]), y: Number(m[4]),
  };
}

// Где в точной картинке первой карты (21x14 клеток по 112px, картинка
// сдвинута на сетку редактора в tools/make_exact_ground.py) реально
// проходит лента колеи, асфальтовая дорога и песочное пятно — только
// сама лента/пятно, НЕ соседняя земля. Раньше сюда попадали песок,
// плиты, кратер и люк, и клетка колеи рядом с песком считалась
// продолжением ленты вместо красивого конца. Нарисованная рядом
// клетка стыкуется только с настоящей лентой/пятном картинки;
// рядом с песком, плитами или травой она становится затухающим
// концом (колея/дорога) или мягким краем (песок).
const EXACT_TRACK = [
  "000000000000000001000",
  "000000000000000001000",
  "000000000000000011000",
  "000000000000000011000",
  "000000000000000001000",
  "100000000000000001000",
  "100000000000000001000",
  "100000000000000001000",
  "100000000000000001000",
  "110000000000000001000",
  "010000000000000001000",
  "111111111111111111000",
  "000000000000000000000",
  "000000000000000000000",
];
const EXACT_ROAD = [
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000011111110000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000010000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
];
const EXACT_SAND = [
  "000011000000000000000",
  "000011100000000000000",
  "000011100000000000000",
  "011111000000000000000",
  "011111100000000000000",
  "011111000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
  "000000000000000000000",
];

function exactCellRC(slug: string): { r: number; c: number } | null {
  const m = /^exactg?:(\d+):(\d+)$/.exec(slug);
  if (!m) return null;
  return { r: Number(m[1]), c: Number(m[2]) };
}
/** Ribbon actually printed into an exact-picture cell, if any.
 * Sand, slabs, crater and hatches are NOT a ribbon continuation. */
export function exactRibbonFamily(slug: string): TrackFamily | null {
  const rc = exactCellRC(slug);
  if (!rc) return null;
  if (EXACT_TRACK[rc.r]?.[rc.c] === "1") return "trench";
  if (EXACT_ROAD[rc.r]?.[rc.c] === "1") return "road";
  return null;
}
/** Sand patch actually printed into an exact-picture cell. */
export function exactSandCell(slug: string): boolean {
  const rc = exactCellRC(slug);
  return !!rc && EXACT_SAND[rc.r]?.[rc.c] === "1";
}

// Что реально нарисовано в клетках точной картинки, кроме лент и песка
// выше: плиты, камушки, воронка (координаты x,y как в physicalGround
// на сервере) и обрезанные куски объектов у верхнего края картинки.
// Когда соседняя клетка уже закрашена травой/стёрта (или это травяная
// рамка после расширения карты), такая клетка точной картинки выглядит
// мусором: обрезанная колея/дорога, кусок плиты, жёлтая рамка справа.
// Она заменяется чистым тайлом того же содержания: лента становится
// авто-лентой с затухающим концом, песок — песком с мягким краем,
// плита/камушки/воронка — своими тайлами, мусор — травой. Внутренние
// клетки точной картинки, окружённые ею же, не трогаются: там всё
// стыкуется пиксель в пиксель, как в оригинале. Замена не расползается
// дальше: сосед-тайл (авто-лента, плита) замену не запускает, только
// сосед-трава/пустая клетка.
const EXACT_SLAB: Record<string, string> = {
  "0,0": "slab", "1,0": "slab", "2,0": "slab_broken_2", "0,1": "slab", "1,1": "slab",
  "6,3": "slab", "3,6": "slab", "2,7": "slab", "5,7": "slab", "3,8": "slab", "4,8": "slab",
  "3,9": "slab", "4,9": "slab", "3,10": "slab", "7,10": "slab",
  "12,5": "slab", "13,5": "slab", "14,5": "slab", "12,6": "slab", "13,6": "slab",
  "14,6": "slab_broken", "15,6": "slab", "11,7": "slab", "13,7": "slab_broken_2",
  "14,7": "slab", "12,8": "slab", "13,8": "slab", "14,8": "slab", "13,9": "slab",
};
const EXACT_PEBBLES = new Set(["8,1", "1,5", "10,6", "16,3", "19,12"]);
const EXACT_TRASH = new Set(["11,0", "12,0", "14,0", "15,0", "18,0"]);
/** Clean tile slug for an exact-picture cell, or null for plain grass
 * cells (they stay exact so no new seam appears inside the picture). */
function exactCellCleanSlug(slug: string): string | null {
  const rc = exactCellRC(slug);
  if (!rc) return null;
  const key = `${rc.c},${rc.r}`;
  if (EXACT_TRACK[rc.r]?.[rc.c] === "1") return "trench_v";
  if (EXACT_ROAD[rc.r]?.[rc.c] === "1") return "road_v";
  if (EXACT_SAND[rc.r]?.[rc.c] === "1") return "sand";
  if (EXACT_SLAB[key]) return EXACT_SLAB[key];
  if (EXACT_PEBBLES.has(key)) return "pebbles";
  if (key === "12,2") return "crater";
  if (rc.c >= 20 || EXACT_TRASH.has(key)) return "grass";
  return null;
}

const TRACK_DIRS = [
  { dx: 0, dy: -1, bit: 1 }, { dx: 1, dy: 0, bit: 2 },
  { dx: 0, dy: 1, bit: 4 }, { dx: -1, dy: 0, bit: 8 },
] as const;
const SAND_DIRS = [
  { dx: 0, dy: -1, bit: 1 }, { dx: 1, dy: -1, bit: 2 },
  { dx: 1, dy: 0, bit: 4 }, { dx: 1, dy: 1, bit: 8 },
  { dx: 0, dy: 1, bit: 16 }, { dx: -1, dy: 1, bit: 32 },
  { dx: -1, dy: 0, bit: 64 }, { dx: -1, dy: -1, bit: 128 },
] as const;

/** Rewrite every trench/road/sand cell (both layers) to its
 * neighbour-derived autotile variant: ribbon straight/corner/T/cross,
 * a fading end when the ribbon has no continuation (whatever ground
 * is next to it), a fading stub when isolated; sand gets its soft
 * wavy edge mask. Called only with auto-turns on, so manual cells
 * are rebuilt too. Returns the original arrays untouched when
 * nothing changed, so callers can diff cells by reference for
 * dirty-cell redraw. */
export function normalizeMapTracks(map: MapData, sandFeather: number = SAND_FEATHER_DEFAULT): MapData {
  const { width, height } = map;
  const feather = clampSandFeather(sandFeather);
  let ground = map.ground;
  let objects = map.objects;
  // Обрезанные куски точной картинки у закрашенной травой границы ->
  // чистые тайлы (см. exactCellCleanSlug). Дальше по цепочке замена
  // не идёт: запускает её только сосед-трава/пустота, а не сосед-тайл.
  for (let i = 0; i < ground.length; i++) {
    const cell = ground[i];
    if (!cell || !isExactCellSlug(cell.t) || cell.t.startsWith("hatch:")) continue;
    const clean = exactCellCleanSlug(cell.t);
    if (!clean) continue;
    const x = i % width, y = Math.floor(i / width);
    const touchesGrass = TRACK_DIRS.some((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) return false;
      const n = ground[ny * width + nx];
      return !n || n.t === "grass" || n.t === "grass_2";
    });
    if (!touchesGrass) continue;
    if (ground === map.ground) ground = [...map.ground];
    ground[i] = { t: clean, rot: 0, flip: false };
  }
  // A ribbon/sand cell stranded on the objects layer over plain grass
  // moves to the ground so it can join its neighbours; over other
  // ground it stays and is autotiled in place below.
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (!o || (!trackFamily(o.t) && !isSandSlug(o.t))) continue;
    const g = ground[i];
    if (!g || g.t === "grass" || g.t === "grass_2") {
      if (ground === map.ground) { ground = [...map.ground]; objects = [...map.objects]; }
      ground[i] = o;
      objects[i] = null;
    }
  }

  // Family of the ribbon at a cell, whichever layer it is on; the
  // exact first-map picture counts only where the ribbon itself is
  // printed, so a hand-drawn ribbon recognises the printed
  // track/road as its continuation but ends beautifully next to
  // the printed sand patch, slabs or grass.
  const famAt = (x: number, y: number): TrackFamily | null => {
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const i = y * width + x;
    const g = ground[i];
    if (g) {
      const fam = trackFamily(g.t) ?? exactRibbonFamily(g.t);
      if (fam) return fam;
    }
    const o = objects[i];
    return o ? trackFamily(o.t) : null;
  };
  // Sand presence at a cell (either layer, or the printed sand
  // patch). Outside the map counts as sand: a patch cut by the map
  // border stays full up to the border instead of fading into it.
  const sandAt = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return true;
    const i = y * width + x;
    const g = ground[i];
    if (g && (isSandSlug(g.t) || exactSandCell(g.t))) return true;
    const o = objects[i];
    return !!o && isSandSlug(o.t);
  };

  const rewrite = (cells: (Cell | null)[]): (Cell | null)[] => {
    let out = cells;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell) continue;
      const fam = trackFamily(cell.t);
      const sand = !fam && isSandSlug(cell.t);
      if (!fam && !sand) continue;
      const x = i % width, y = Math.floor(i / width);
      let slug: string;
      if (sand) {
        let mask = 0;
        for (const d of SAND_DIRS) if (sandAt(x + d.dx, y + d.dy)) mask |= d.bit;
        slug = `sandauto:${mask}:${feather}:${x}:${y}`;
      } else if (fam) {
        let mask = 0;
        for (const d of TRACK_DIRS) if (famAt(x + d.dx, y + d.dy) === fam) mask |= d.bit;
        // A ribbon that runs off the map edge keeps its outside arm:
        // either it was stored in the slug (the physical map's left
        // track enters from the west edge), or the cell heads
        // straight at the edge with no side arms. If the inner
        // neighbour is later erased, only the outside bit remains
        // and the cell becomes a fading end entering from the edge.
        const prev = parseAutoSlug(cell.t);
        for (const d of TRACK_DIRS) {
          const nx = x + d.dx, ny = y + d.dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height) continue;
          if (prev && (prev.mask & d.bit)) { mask |= d.bit; continue; }
          const opposite = famAt(x - d.dx, y - d.dy) === fam;
          const sideA = famAt(x + d.dy, y + d.dx) === fam;
          const sideB = famAt(x - d.dy, y - d.dx) === fam;
          if (opposite && !sideA && !sideB) mask |= d.bit;
        }
        slug = `auto:${fam}:${mask}:${(x + y) & 1}`;
      } else {
        continue;
      }
      if (cell.t === slug && cell.rot === 0 && !cell.flip && !cell.manual) continue;
      if (out === cells) out = [...cells];
      out[i] = { t: slug, rot: 0, flip: false };
    }
    return out;
  };

  const nextGround = rewrite(ground);
  const nextObjects = rewrite(objects);
  if (nextGround === map.ground && nextObjects === map.objects) return map;
  return { ...map, ground: nextGround, objects: nextObjects };
}
