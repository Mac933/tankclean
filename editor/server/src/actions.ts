import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { MAP_25X19 } from "./map25";

// Builtin tiles from Maks's editor (tiles112), alphabetical = atlas order.
type Builtin = [key: string, name: string, layer: string, passable: number, destructible: number, hp: number, kind: string];
const BUILTINS: Builtin[] = [
  ["bonus_lightning", "Бонус молния", "objects", 1, 0, 1, "bonus"],
  ["brick", "Кирпич", "objects", 0, 1, 3, "wall"],
  ["brick_dark", "Кирпич тёмный", "objects", 0, 1, 3, "wall"],
  ["crater", "Воронка", "ground", 1, 0, 1, "decor"],
  ["grass", "Трава", "ground", 1, 0, 1, "ground"],
  ["grass_2", "Трава 2", "ground", 1, 0, 1, "ground"],
  ["hedgehog", "Ёж", "objects", 0, 1, 4, "hedgehog"],
  ["hedgehog_2", "Ёж 2", "objects", 0, 1, 4, "hedgehog"],
  ["metal_block", "Металл / бетон", "objects", 0, 1, 10, "wall"],
  ["metal_block_2", "Металл / бетон 2", "objects", 0, 1, 10, "wall"],
  ["pebbles", "Камушки", "ground", 1, 0, 1, "decor"],
  ["road_cross", "Дорога перекрёсток", "ground", 1, 0, 1, "ground"],
  ["road_end", "Дорога конец", "ground", 1, 0, 1, "ground"],
  ["road_h", "Дорога гориз.", "ground", 1, 0, 1, "ground"],
  ["road_v", "Дорога верт.", "ground", 1, 0, 1, "ground"],
  ["sand", "Песок / земля", "ground", 1, 0, 1, "ground"],
  ["sand_edge", "Песок край", "ground", 1, 0, 1, "ground"],
  ["slab", "Плита", "ground", 1, 0, 1, "ground"],
  ["slab_2", "Плита 2", "ground", 1, 0, 1, "ground"],
  ["slab_broken", "Плита битая", "ground", 1, 0, 1, "ground"],
  ["slab_broken_2", "Плита битая 2", "ground", 1, 0, 1, "ground"],
  ["slab_broken_3", "Плита битая 3", "ground", 1, 0, 1, "ground"],
  ["stone", "Камень", "objects", 0, 1, 5, "wall"],
  ["stone_2", "Камень 2", "objects", 0, 1, 5, "wall"],
  ["tank", "Танк (спавн)", "objects", 1, 0, 1, "spawn"],
  ["tank_2", "Танк врага", "objects", 1, 0, 1, "enemy"],
  ["trench_bend", "Колея поворот", "ground", 1, 0, 1, "ground"],
  ["trench_corner", "Колея угол", "ground", 1, 0, 1, "ground"],
  ["trench_end", "Колея конец", "ground", 1, 0, 1, "ground"],
  ["trench_h", "Колея гориз.", "ground", 1, 0, 1, "ground"],
  ["trench_v", "Колея верт.", "ground", 1, 0, 1, "ground"],
];

function initialMapData(): string {
  const w = 21, h = 14;
  const ground = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) ground.push({ t: `exact:${r}:${c}`, rot: 0, flip: false });
  return JSON.stringify({
    version: 1, width: w, height: h, ground,
    objects: new Array(w * h).fill(null),
    spawn: { x: 16.5, y: 12.5, angle: 0 },
    entities: [],
    settings: { speed: 3.2, accel: 10, turn: 240, bulletSpeed: 11, fireRate: 2.5 },
  });
}

// "Первая карта (физическая)": the 21x14 original rebuilt ONLY from
// editor tiles (Maks's request 2026-12-29: clear the map and assemble
// it from tiles resembling the original, no exact ground picture).
// Ground is Maks's tiles (grass, sand with soft auto edges, autotiled
// road/dirt track, slabs, crater, pebbles); walls, hedgehogs, the
// monolithic hatch (metal_block tile) and the bonus are object tiles;
// turrets/enemies/spawn are entities. No `exact:`/`exactg:`/`hatch:`
// picture cells anywhere. Coordinates are the cells the objects
// visibly occupy in the original picture, verified cell by cell.
export const PHYSICAL_MAP_NAME = "Первая карта (физическая)";
type PhysCell = { t: string; rot: number; flip: boolean };

// Autotiling (mirror of client model.ts): trench/road ground cells become
// `auto:<family>:<mask>:<phase>`, mask = neighbour bits N=1,E=2,S=4,W=8,
// so the dirt track and paved road join lane-to-lane at every turn.
const TRENCH_SLUGS = new Set(["trench_bend", "trench_corner", "trench_end", "trench_h", "trench_v"]);
const ROAD_SLUGS = new Set(["road_cross", "road_end", "road_h", "road_v"]);
function trackFamilyOf(slug: string): "trench" | "road" | null {
  if (TRENCH_SLUGS.has(slug) || slug.startsWith("auto:trench:")) return "trench";
  if (ROAD_SLUGS.has(slug) || slug.startsWith("auto:road:")) return "road";
  return null;
}
function normalizeTrackGround(ground: (PhysCell | null)[], width: number, height: number): (PhysCell | null)[] {
  const famAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const c = ground[y * width + x];
    return c ? trackFamilyOf(c.t) : null;
  };
  const dirs = [
    { dx: 0, dy: -1, bit: 1 }, { dx: 1, dy: 0, bit: 2 },
    { dx: 0, dy: 1, bit: 4 }, { dx: -1, dy: 0, bit: 8 },
  ] as const;
  return ground.map((cell, i) => {
    if (!cell) return cell;
    const fam = trackFamilyOf(cell.t);
    if (!fam) return cell;
    const x = i % width, y = Math.floor(i / width);
    let mask = 0;
    for (const d of dirs) if (famAt(x + d.dx, y + d.dy) === fam) mask |= d.bit;
    const prev = /^auto:(?:trench|road):(\d{1,2})/.exec(cell.t);
    const prevMask = prev ? Number(prev[1]) : 0;
    for (const d of dirs) {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) continue;
      if (prevMask & d.bit) { mask |= d.bit; continue; }
      const opposite = famAt(x - d.dx, y - d.dy) === fam;
      const sideA = famAt(x + d.dy, y + d.dx) === fam;
      const sideB = famAt(x - d.dy, y - d.dx) === fam;
      if (opposite && !sideA && !sideB) mask |= d.bit;
    }
    return { t: `auto:${fam}:${mask}:${(x + y) & 1}`, rot: 0, flip: false };
  });
}
function physicalGround(): PhysCell[] {
  const w = 21, h = 14;
  const ground: PhysCell[] = Array.from({ length: w * h }, () => ({ t: "grass", rot: 0, flip: false }));
  const set = (x: number, y: number, t: string, rot = 0) => { ground[y * w + x] = { t, rot, flip: false }; };
  const row = (y: number, x0: number, x1: number, t: string, rot = 0) => { for (let x = x0; x <= x1; x++) set(x, y, t, rot); };
  const col = (x: number, y0: number, y1: number, t: string, rot = 0) => { for (let y = y0; y <= y1; y++) set(x, y, t, rot); };

  // sand patch top-left (hatch and the stone under it sit on it):
  // strip x5-6 down the road, blob x2-6 rows 3-5; the soft wavy
  // edge into the grass is derived by normalizeSandGround
  for (const [x, y] of [[5, 0], [6, 0], [5, 1], [6, 1], [5, 2], [6, 2],
    [2, 3], [3, 3], [4, 3], [5, 3], [6, 3],
    [2, 4], [3, 4], [4, 4], [5, 4], [6, 4],
    [2, 5], [3, 5], [4, 5], [5, 5], [6, 5]] as const) set(x, y, "sand");

  // paved road: vertical column, T-junction, horizontal arm to the right.
  // Every cell is the same ribbon cell; autotiling derives the variant.
  col(7, 0, 9, "road_v");
  row(3, 8, 13, "road_v"); // arm ends at x13, grass on the right
  set(6, 3, "slab"); // slab stub left of the junction
  set(7, 10, "slab"); // slab end at the bottom of the road

  // Dirt track following the original ribbon: enters at the top right,
  // S-jogs left (row 2), runs down x17 left of the stone and bonus,
  // turns along the bottom (row 11) with the original gap at x12
  // (two fading ends facing each other above the spawn hatch), up x2,
  // right along row 9 and out through the left edge. Autotiling joins
  // every turn lane-to-lane.
  col(19, 0, 2, "trench_v");
  row(2, 17, 18, "trench_v");
  col(17, 3, 11, "trench_v");
  row(11, 3, 11, "trench_v");
  row(11, 13, 16, "trench_v");
  set(2, 11, "trench_v");
  set(2, 10, "trench_v");
  row(9, 0, 2, "trench_v");
  col(0, 6, 8, "trench_v");
  // enters from the west edge and turns south, as in the original:
  // the stored mask (W+S) keeps the outside arm through normalization
  set(0, 5, "auto:trench:12:1");

  // concrete slab clusters (drivable ground, as in the original)
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) set(x, y, "slab"); // enemy corner
  set(2, 0, "slab_broken_2");
  for (const [x, y] of [[3, 6], [2, 7], [5, 7], [3, 8], [4, 8], [3, 9], [4, 9], [3, 10]] as const) set(x, y, "slab");
  for (const [x, y] of [[12, 5], [13, 5], [14, 5], [12, 6], [13, 6], [15, 6], [11, 7], [14, 7], [12, 8], [13, 8], [14, 8], [13, 9]] as const) set(x, y, "slab");
  set(14, 6, "slab_broken");
  set(13, 7, "slab_broken_2");

  // crater and pebbles where the original has them
  set(12, 2, "crater");
  for (const [x, y] of [[8, 1], [1, 5], [10, 6], [16, 3], [19, 12]] as const) set(x, y, "pebbles");

  // spawn plate at the bottom: a drivable slab tile under the tank
  // (the metal hatch tile is impassable, so it cannot be the spawn)
  set(15, 12, "slab");

  return ground;
}

// Sand cells become `sandauto:<mask8>:<feather>:<x>:<y>` (mirror of
// client autotile.ts): mask8 = 8 sand neighbours, outside the map
// counts as sand, so the patch edge fades softly into the grass
// exactly like sand Maks paints himself. Feather 55 is the editor
// default; his slider value takes over when the map opens.
function normalizeSandGround(ground: (PhysCell | null)[], width: number, height: number): (PhysCell | null)[] {
  const dirs = [
    { dx: 0, dy: -1, bit: 1 }, { dx: 1, dy: -1, bit: 2 },
    { dx: 1, dy: 0, bit: 4 }, { dx: 1, dy: 1, bit: 8 },
    { dx: 0, dy: 1, bit: 16 }, { dx: -1, dy: 1, bit: 32 },
    { dx: -1, dy: 0, bit: 64 }, { dx: -1, dy: -1, bit: 128 },
  ] as const;
  const sandAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return true;
    const c = ground[y * width + x];
    return !!c && (c.t === "sand" || c.t === "sand_edge" || c.t.startsWith("sandauto:"));
  };
  return ground.map((cell, i) => {
    if (!cell || (cell.t !== "sand" && cell.t !== "sand_edge")) return cell;
    const x = i % width, y = Math.floor(i / width);
    let mask = 0;
    for (const d of dirs) if (sandAt(x + d.dx, y + d.dy)) mask |= d.bit;
    return { t: `sandauto:${mask}:55:${x}:${y}`, rot: 0, flip: false };
  });
}

// The first map assembled only from editor tiles, resembling the
// original. The 21x14 layout is centred in the map's current size
// (Maks resized it to 25x19; his size and physics settings stay),
// grass around it, and the road/track ribbons that enter the
// original from the north/west edges are extended to the map edge
// through the grass border, as in the original.
function tileOnlyFirstMapData(width: number, height: number, settings?: unknown): string {
  const w = Math.max(21, width), h = Math.max(14, height);
  const dx = Math.floor((w - 21) / 2), dy = Math.floor((h - 14) / 2);
  const ground: (PhysCell | null)[] = Array.from({ length: w * h }, () => ({ t: "grass", rot: 0, flip: false }));
  const base = physicalGround();
  for (let y = 0; y < 14; y++) {
    for (let x = 0; x < 21; x++) {
      ground[(y + dy) * w + (x + dx)] = base[y * 21 + x] ?? { t: "grass", rot: 0, flip: false };
    }
  }
  // ribbons entering from the edge, as in the original
  for (let y = 0; y < dy; y++) {
    ground[y * w + (7 + dx)] = { t: "road_v", rot: 0, flip: false };
    ground[y * w + (19 + dx)] = { t: "trench_v", rot: 0, flip: false };
  }
  for (let x = 0; x < dx; x++) ground[(5 + dy) * w + x] = { t: "trench_v", rot: 0, flip: false };
  const groundDone = normalizeSandGround(normalizeTrackGround(ground, w, h), w, h);

  const objects: (PhysCell | null)[] = new Array(w * h).fill(null);
  const put = (x: number, y: number, t: string) => { objects[(y + dy) * w + (x + dx)] = { t, rot: 0, flip: false }; };

  // stone walls (HP5 via the stone tile)
  for (const [x, y] of [[8, 4], [10, 4], [8, 8], [8, 9], [4, 10], [15, 8], [14, 9], [15, 9], [18, 9], [0, 10], [4, 4]] as const) put(x, y, "stone");
  // brick walls (HP3 via the brick tile)
  for (const [x, y] of [[5, 8], [5, 9]] as const) put(x, y, "brick");
  // hedgehogs: impassable, shells stop on them (test-mode rule)
  for (const [x, y] of [[4, 0], [9, 1], [16, 1], [11, 4], [4, 7], [16, 7], [13, 9], [12, 10], [19, 9], [4, 12], [0, 11]] as const) put(x, y, "hedgehog");
  // monolithic hatch: the metal/concrete tile, impassable and
  // indestructible in battle (concrete rule), like the original hatch
  put(4, 3, "metal_block");
  // lightning bonus
  put(18, 10, "bonus_lightning");

  return JSON.stringify({
    version: 1, width: w, height: h, ground: groundDone, objects,
    // player spawn on the bottom slab plate
    spawn: { x: 15.5 + dx, y: 12.5 + dy, angle: 0 },
    entities: [
      // turret barrels point right, as in the original picture
      { id: "phys-turret-1", kind: "turret", x: 2.5 + dx, y: 1.5 + dy, angle: 90 },
      { id: "phys-turret-2", kind: "turret", x: 9.5 + dx, y: 6.5 + dy, angle: 90 },
      // 3 light enemy tanks at the top-left spawn corner
      { id: "phys-enemy-1", kind: "enemy", x: 0.5 + dx, y: 0.5 + dy, angle: 180 },
      { id: "phys-enemy-2", kind: "enemy", x: 1.5 + dx, y: 0.5 + dy, angle: 180 },
      { id: "phys-enemy-3", kind: "enemy", x: 0.5 + dx, y: 1.5 + dy, angle: 180 },
    ],
    settings: settings && typeof settings === "object"
      ? settings
      : { speed: 2.8, accel: 10, turn: 600, bulletSpeed: 9, fireRate: 1 },
  });
}

function physicalMapData(): string {
  return tileOnlyFirstMapData(21, 14);
}

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const now = new Date();
  const seeded = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_v1"));
  if (seeded.length === 0) {
    await db.insert(schema.tiles).values(BUILTINS.map(([key, name, layer, passable, destructible, hp, kind]) => ({
      slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
    })));
    await db.insert(schema.maps).values({
      name: "Первая карта", width: 21, height: 14, data: initialMapData(), createdAt: now, updatedAt: now,
    });
    await db.insert(schema.meta).values({ key: "seeded_v1", value: "1" });
  }
  // One-time addition of the physical first map. Maks's current map, tiles
  // and settings are never touched; if he later deletes or renames this
  // map, the meta flag keeps it from coming back.
  const physical = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_physical_v1"));
  if (physical.length === 0) {
    // Make sure the tiles this map relies on exist (without modifying any
    // tile Maks already has, including his HP/passability edits).
    const tileRows = await db.select().from(schema.tiles);
    const have = new Set(tileRows.map((t) => t.slug));
    const needed = BUILTINS.filter(([key]) =>
      ["grass", "grass_2", "sand", "sand_edge", "road_v", "road_h", "road_cross", "road_end",
        "trench_v", "trench_h", "trench_bend", "slab", "slab_broken", "slab_broken_2", "crater", "pebbles",
        "stone", "brick", "hedgehog", "bonus_lightning", "metal_block", "tank_2"].includes(key) && !have.has(key));
    if (needed.length > 0) {
      await db.insert(schema.tiles).values(needed.map(([key, name, layer, passable, destructible, hp, kind]) => ({
        slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
      })));
    }
    const existing = await db.select().from(schema.maps).where(eq(schema.maps.name, PHYSICAL_MAP_NAME));
    if (existing.length === 0) {
      await db.insert(schema.maps).values({
        name: PHYSICAL_MAP_NAME, width: 21, height: 14, data: physicalMapData(), createdAt: now, updatedAt: now,
      });
    }
    await db.insert(schema.meta).values({ key: "seeded_physical_v1", value: "1" });
  }
  // One-time ground rebuild for the physical map: its first version used
  // the exact-map picture as ground, and the baked-in walls/hedgehogs/
  // turrets (wider than a cell, shifted) peeked out of neighbouring cells
  // next to the real object tiles — objects looked doubled. Replace only
  // the ground with clean tiles; Maks's objects, entities, spawn and
  // settings on that map are preserved as they are. A deleted physical
  // map is not recreated.
  const physicalV2 = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_physical_v2"));
  if (physicalV2.length === 0) {
    const mapRows = await db.select().from(schema.maps).orderBy(asc(schema.maps.id));
    const target = mapRows.find((m) => m.name === PHYSICAL_MAP_NAME)
      ?? mapRows.find((m) => m.data.includes('"phys-turret-1"'));
    if (target && target.width === 21 && target.height === 14) {
      try {
        const data = JSON.parse(target.data) as {
          ground?: unknown; objects?: unknown;
          [key: string]: unknown;
        };
        const ground = Array.isArray(data.ground) ? data.ground : [];
        const hasExactGround = ground.some((c) =>
          !!c && typeof c === "object" && typeof (c as { t?: unknown }).t === "string"
          && ((c as { t: string }).t.startsWith("exact:")));
        if (hasExactGround) {
          // make sure every tile the clean ground relies on exists
          const tileRows = await db.select().from(schema.tiles);
          const have = new Set(tileRows.map((t) => t.slug));
          const needed = BUILTINS.filter(([key]) =>
            ["grass", "grass_2", "sand", "sand_edge", "road_v", "road_h", "road_cross", "road_end",
              "trench_v", "trench_h", "trench_bend", "slab", "slab_broken", "slab_broken_2", "crater", "pebbles",
              "stone", "brick", "hedgehog", "bonus_lightning", "metal_block", "tank_2"].includes(key) && !have.has(key));
          if (needed.length > 0) {
            await db.insert(schema.tiles).values(needed.map(([key, name, layer, passable, destructible, hp, kind]) => ({
              slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
            })));
          }
          data.ground = normalizeTrackGround(physicalGround(), 21, 14);
          // centre the hatch crop if it is still our untouched object
          if (Array.isArray(data.objects)) {
            data.objects = data.objects.map((c) =>
              c && typeof c === "object" && (c as { t?: unknown }).t === "hatch:3:4"
                ? { ...(c as object), t: "hatch:3:4:27:2" } : c);
          }
          await db.update(schema.maps).set({ data: JSON.stringify(data), updatedAt: now })
            .where(eq(schema.maps.id, target.id));
        }
      } catch { /* leave the map as it is if its data cannot be parsed */ }
    }
    await db.insert(schema.meta).values({ key: "seeded_physical_v2", value: "1" });
  }
  // One-time dirt-track reroute on the physical map: the track used to run
  // down the far-right column and turn with rotated bend tiles whose lanes
  // did not meet (Maks's screenshot). Move it onto the original ribbon
  // (S-jog at row 2, down x17, bottom row 11, up x2, out the left edge)
  // and autotile every trench/road cell so turns join lane-to-lane.
  // Only cells still holding the old track or plain grass/pebbles are
  // touched; Maks's objects, entities, spawn, settings and any ground he
  // repainted himself stay as they are. A deleted map is not recreated.
  const physicalV3 = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_physical_v3"));
  if (physicalV3.length === 0) {
    const mapRows = await db.select().from(schema.maps).orderBy(asc(schema.maps.id));
    const target = mapRows.find((m) => m.name === PHYSICAL_MAP_NAME)
      ?? mapRows.find((m) => m.data.includes('"phys-turret-1"'));
    if (target && target.width === 21 && target.height === 14) {
      try {
        const data = JSON.parse(target.data) as { ground?: unknown; [key: string]: unknown };
        if (Array.isArray(data.ground) && data.ground.length === 21 * 14) {
          const ground = data.ground as (PhysCell | null)[];
          const at = (x: number, y: number) => ground[y * 21 + x] ?? null;
          const isTrench = (x: number, y: number) => {
            const c = at(x, y);
            return !!c && trackFamilyOf(c.t) === "trench";
          };
          // reroute only if the old far-right track is still there
          if (isTrench(19, 11) && isTrench(0, 11) && isTrench(19, 5)) {
            const clearOld = (x: number, y: number) => {
              if (isTrench(x, y)) ground[y * 21 + x] = { t: "grass", rot: 0, flip: false };
            };
            for (let y = 3; y <= 11; y++) clearOld(19, y);
            clearOld(18, 11);
            clearOld(0, 10); clearOld(0, 11); clearOld(1, 11);
            const layTrack = (x: number, y: number, slug = "trench_v") => {
              const c = at(x, y);
              if (!c || ["grass", "grass_2", "pebbles"].includes(c.t) || trackFamilyOf(c.t) === "trench") {
                ground[y * 21 + x] = { t: slug, rot: 0, flip: false };
              }
            };
            layTrack(17, 2); layTrack(18, 2);
            for (let y = 3; y <= 11; y++) layTrack(17, y);
            layTrack(2, 11); layTrack(2, 10);
            layTrack(1, 9); layTrack(2, 9);
            layTrack(0, 5, "auto:trench:12:1");
            const peb = at(1, 5);
            if (!peb || peb.t === "grass" || peb.t === "grass_2") {
              ground[5 * 21 + 1] = { t: "pebbles", rot: 0, flip: false };
            }
            const peb2 = at(16, 3);
            if (!peb2 || peb2.t === "grass" || peb2.t === "grass_2") {
              ground[3 * 21 + 16] = { t: "pebbles", rot: 0, flip: false };
            }
          }
          data.ground = normalizeTrackGround(ground, 21, 14);
          await db.update(schema.maps).set({ data: JSON.stringify(data), updatedAt: now })
            .where(eq(schema.maps.id, target.id));
        }
      } catch { /* leave the map as it is if its data cannot be parsed */ }
    }
    await db.insert(schema.meta).values({ key: "seeded_physical_v3", value: "1" });
  }
  // (The old exact-ground rebuild seeded_physical_v4 is superseded:
  // the first map is tile-only now, see seeded_tiles_only_v6 below.
  // The flag is still recorded so old databases pass through cleanly.)
  const physicalV4 = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_physical_v4"));
  if (physicalV4.length === 0) {
    await db.insert(schema.meta).values({ key: "seeded_physical_v4", value: "1" });
  }
  // One-time adaptation of the physical first map to the original
  // picture Maks sent again: ground is the exact picture shifted onto
  // the editor grid (tools/make_exact_ground.py), every object stands
  // in its original cell, turrets/hatch/bonus/spawn as in the picture.
  // Maks asked for this map to become the original, so extra track
  // loops/stones he drew on it while testing brushes are removed by
  // resetting this one map to the canonical layout; his physics
  // settings on it and all his other maps/tiles stay untouched.
  // A deleted physical map is not recreated.
  const physicalV5 = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_physical_v5"));
  if (physicalV5.length === 0) {
    const mapRows = await db.select().from(schema.maps).orderBy(asc(schema.maps.id));
    const target = mapRows.find((m) => m.name === PHYSICAL_MAP_NAME)
      ?? mapRows.find((m) => m.data.includes('"phys-turret-1"'));
    if (target) {
      // make sure the tiles this map relies on exist
      const tileRows = await db.select().from(schema.tiles);
      const have = new Set(tileRows.map((t) => t.slug));
      const needed = BUILTINS.filter(([key]) =>
        ["grass", "stone", "brick", "hedgehog", "bonus_lightning", "tank_2"].includes(key) && !have.has(key));
      if (needed.length > 0) {
        await db.insert(schema.tiles).values(needed.map(([key, name, layer, passable, destructible, hp, kind]) => ({
          slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
        })));
      }
      const canonical = JSON.parse(physicalMapData()) as { settings?: unknown; [key: string]: unknown };
      try {
        const old = JSON.parse(target.data) as { settings?: unknown };
        if (old.settings && typeof old.settings === "object") canonical.settings = old.settings;
      } catch { /* keep canonical settings */ }
      await db.update(schema.maps).set({
        width: 21, height: 14, data: JSON.stringify(canonical), updatedAt: now,
      }).where(eq(schema.maps.id, target.id));
    }
    await db.insert(schema.meta).values({ key: "seeded_physical_v5", value: "1" });
  }
  // One-time tile-only rebuild of the first map (Maks, 2026-12-29:
  // "очисти всю карту и собери из тайлов по подобию оригинала.
  // Используй только тайлы... Перед очисткой сделай копию карты,
  // чтобы можно было вернуть"). Before anything is cleared, the
  // current map is copied verbatim into the maps list as
  // «… — копия до тайлов», so Maks can open/return it. Then the map
  // itself is cleared and reassembled only from editor tiles
  // resembling the original (tileOnlyFirstMapData): no exact ground
  // picture cells, no hatch crops. His map size and physics settings
  // on it are preserved; all other maps/tiles are untouched. Runs
  // only while the map still contains exact-picture cells, so a
  // fresh tile-only seed is not copied/rebuilt, and a deleted map
  // is not recreated.
  const tilesOnly = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_tiles_only_v6"));
  if (tilesOnly.length === 0) {
    const mapRows = await db.select().from(schema.maps).orderBy(asc(schema.maps.id));
    const target = mapRows.find((m) => m.name === PHYSICAL_MAP_NAME)
      ?? mapRows.find((m) => m.data.includes('"phys-turret-1"'));
    if (target && /"t":"(?:exactg?|hatch):/.test(target.data)) {
      // make sure every tile the rebuilt map relies on exists
      const tileRows = await db.select().from(schema.tiles);
      const have = new Set(tileRows.map((t) => t.slug));
      const needed = BUILTINS.filter(([key]) =>
        ["grass", "sand", "road_v", "trench_v", "slab", "slab_broken", "slab_broken_2",
          "crater", "pebbles", "stone", "brick", "hedgehog", "metal_block",
          "bonus_lightning", "tank_2"].includes(key) && !have.has(key));
      if (needed.length > 0) {
        await db.insert(schema.tiles).values(needed.map(([key, name, layer, passable, destructible, hp, kind]) => ({
          slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
        })));
      }
      // 1) backup copy first, exactly as the map is now
      const names = new Set(mapRows.map((m) => m.name));
      let backupName = `${target.name} — копия до тайлов`.slice(0, 80);
      for (let n = 2; names.has(backupName); n++) {
        backupName = `${target.name} — копия до тайлов ${n}`.slice(0, 80);
      }
      await db.insert(schema.maps).values({
        name: backupName, width: target.width, height: target.height,
        data: target.data, createdAt: now, updatedAt: now,
      });
      // 2) clear and rebuild from editor tiles only, keeping his
      //    map size and physics settings
      let settings: unknown;
      try {
        const old = JSON.parse(target.data) as { settings?: unknown };
        if (old.settings && typeof old.settings === "object") settings = old.settings;
      } catch { /* keep canonical settings */ }
      const rebuilt = tileOnlyFirstMapData(target.width, target.height, settings);
      const parsed = JSON.parse(rebuilt) as { width: number; height: number };
      await db.update(schema.maps).set({
        width: parsed.width, height: parsed.height, data: rebuilt, updatedAt: now,
      }).where(eq(schema.maps.id, target.id));
    }
    await db.insert(schema.meta).values({ key: "seeded_tiles_only_v6", value: "1" });
  }
  const big = await db.select().from(schema.meta).where(eq(schema.meta.key, "seeded_25x19"));
  if (big.length === 0) {
    await db.insert(schema.maps).values({ name: "Карта 25×19", width: 25, height: 19, data: MAP_25X19, createdAt: now, updatedAt: now });
    await db.insert(schema.meta).values({ key: "seeded_25x19", value: "1" });
  }
}

const tileOut = z.object({
  id: z.number(), slug: z.string(), name: z.string(),
  builtinKey: z.string().nullable(), imageUrl: z.string().nullable(),
  layer: z.string(), passable: z.boolean(), destructible: z.boolean(),
  hp: z.number(), kind: z.string(),
});
type TileRow = typeof schema.tiles.$inferSelect;
async function toTileOut(ctx: Ctx, row: TileRow): Promise<z.infer<typeof tileOut>> {
  let imageUrl: string | null = null;
  if (row.blobKey) { try { imageUrl = await ctx.blobs.getUrl(row.blobKey); } catch { imageUrl = null; } }
  return {
    id: row.id, slug: row.slug, name: row.name, builtinKey: row.builtinKey, imageUrl,
    layer: row.layer, passable: row.passable === 1, destructible: row.destructible === 1,
    hp: row.hp, kind: row.kind,
  };
}

const kindEnum = z.enum(["ground", "wall", "hedgehog", "turret", "spawn", "enemy", "bonus", "decor"]);
const layerEnum = z.enum(["ground", "objects"]);
const fileIn = z.object({
  name: z.string().trim().min(1).max(120),
  dataBase64: z.string().min(1).max(8_000_000),
  contentType: z.string().max(60),
});

function decode(dataBase64: string): Uint8Array {
  const bin = atob(dataBase64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function checkImage(contentType: string) {
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(contentType)) {
    throw new Error("Нужна картинка PNG, JPG, WEBP или GIF");
  }
}

export const Actions = {
  getState: defineAction({
    description: "Lists saved maps and tile files, seeding Maks's builtin tiles and first map once.",
    request: z.object({}),
    response: z.object({
      maps: z.array(z.object({ id: z.number(), name: z.string(), width: z.number(), height: z.number(), updatedAt: z.string() })),
      tiles: z.array(tileOut),
    }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const mapRows = await db.select().from(schema.maps).orderBy(asc(schema.maps.id));
      const tileRows = await db.select().from(schema.tiles).orderBy(asc(schema.tiles.id));
      return {
        maps: mapRows.map((m) => ({ id: m.id, name: m.name, width: m.width, height: m.height, updatedAt: m.updatedAt.toISOString() })),
        tiles: await Promise.all(tileRows.map((t) => toTileOut(ctx, t))),
      };
    },
  }),

  getMap: defineAction({
    description: "Returns one saved map with its full grid data as JSON.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      map: z.object({ id: z.number(), name: z.string(), width: z.number(), height: z.number(), data: z.string() }).nullable(),
    }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.maps).where(eq(schema.maps.id, args.id));
      const m = rows[0];
      return { map: m ? { id: m.id, name: m.name, width: m.width, height: m.height, data: m.data } : null };
    },
  }),

  saveMap: defineAction({
    description: "Saves a map's name, size and grid data.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(80),
      width: z.number().int().min(4).max(80),
      height: z.number().int().min(4).max(80),
      data: z.string().min(2).max(9_000_000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      JSON.parse(args.data);
      const db = ctx.db<typeof schema>();
      await db.update(schema.maps).set({
        name: args.name, width: args.width, height: args.height, data: args.data, updatedAt: new Date(),
      }).where(eq(schema.maps.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createMap: defineAction({
    description: "Creates a new map (or imports one from JSON data) and returns its id.",
    request: z.object({
      name: z.string().trim().min(1).max(80),
      width: z.number().int().min(4).max(80),
      height: z.number().int().min(4).max(80),
      data: z.string().min(2).max(9_000_000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      JSON.parse(args.data);
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const [row] = await db.insert(schema.maps).values({
        name: args.name, width: args.width, height: args.height, data: args.data, createdAt: now, updatedAt: now,
      }).returning();
      if (!row) throw new Error("Не удалось создать карту");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  duplicateMap: defineAction({
    description: "Duplicates a saved map.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.maps).where(eq(schema.maps.id, args.id));
      const m = rows[0];
      if (!m) throw new Error("Карта не найдена");
      const now = new Date();
      const [row] = await db.insert(schema.maps).values({
        name: `${m.name} (копия)`.slice(0, 80), width: m.width, height: m.height, data: m.data, createdAt: now, updatedAt: now,
      }).returning();
      if (!row) throw new Error("Не удалось скопировать карту");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteMap: defineAction({
    description: "Deletes a saved map.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.maps).where(eq(schema.maps.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveTile: defineAction({
    description: "Edits a tile file: name, layer, passability, destructibility, HP and type.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(80),
      layer: layerEnum,
      passable: z.boolean(),
      destructible: z.boolean(),
      hp: z.number().int().min(1).max(99),
      kind: kindEnum,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.update(schema.tiles).set({
        name: args.name, layer: args.layer, passable: args.passable ? 1 : 0,
        destructible: args.destructible ? 1 : 0, hp: args.hp, kind: args.kind, updatedAt: new Date(),
      }).where(eq(schema.tiles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadTiles: defineAction({
    description: "Adds new tile image files (PNG/JPG/WEBP/GIF) to the palette.",
    request: z.object({ files: z.array(fileIn).min(1).max(40) }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      let added = 0;
      for (let i = 0; i < args.files.length; i++) {
        const f = args.files[i];
        if (!f) continue;
        checkImage(f.contentType);
        const slug = `user-${Date.now()}-${i}-${Math.floor(Math.random() * 1e6)}`;
        const blobKey = `tiles/${slug}`;
        await ctx.blobs.put(blobKey, decode(f.dataBase64), { contentType: f.contentType });
        await db.insert(schema.tiles).values({
          slug, name: f.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Тайл",
          blobKey, contentType: f.contentType, layer: "objects", passable: 1,
          destructible: 0, hp: 1, kind: "decor", createdAt: now, updatedAt: now,
        });
        added++;
      }
      ctx.invalidateQueries();
      return { added };
    },
  }),

  replaceTileImage: defineAction({
    description: "Replaces a tile file's image with an uploaded one.",
    request: z.object({ id: z.number().int().positive(), file: fileIn }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      checkImage(args.file.contentType);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tiles).where(eq(schema.tiles.id, args.id));
      const row = rows[0];
      if (!row) throw new Error("Тайл не найден");
      const blobKey = `tiles/${row.slug}-${Date.now()}`;
      await ctx.blobs.put(blobKey, decode(args.file.dataBase64), { contentType: args.file.contentType });
      if (row.blobKey) { try { await ctx.blobs.delete(row.blobKey); } catch { /* keep going */ } }
      await db.update(schema.tiles).set({ blobKey, contentType: args.file.contentType, updatedAt: new Date() })
        .where(eq(schema.tiles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTile: defineAction({
    description: "Deletes a tile file from the palette.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tiles).where(eq(schema.tiles.id, args.id));
      const row = rows[0];
      if (row?.blobKey) { try { await ctx.blobs.delete(row.blobKey); } catch { /* keep going */ } }
      await db.delete(schema.tiles).where(eq(schema.tiles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  restoreBuiltins: defineAction({
    description: "Restores any deleted builtin editor tiles.",
    request: z.object({}),
    response: z.object({ added: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tiles);
      const have = new Set(rows.map((r) => r.slug));
      const now = new Date();
      const missing = BUILTINS.filter(([key]) => !have.has(key));
      if (missing.length > 0) {
        await db.insert(schema.tiles).values(missing.map(([key, name, layer, passable, destructible, hp, kind]) => ({
          slug: key, name, builtinKey: key, layer, passable, destructible, hp, kind, createdAt: now, updatedAt: now,
        })));
      }
      ctx.invalidateQueries();
      return { added: missing.length };
    },
  }),
} satisfies ActionsModule;
