// Случайная карта одной кнопкой (стили, дорога/колея, стены, проходимость).
import { DEFAULT_SETTINGS, type Cell, type Entity, type MapData } from "./model";
import { normalizeMapTracks, SAND_FEATHER_DEFAULT } from "./autotile";

// ---------- Random map generator (one tap, always passable) ----------
export type RandomStyle = "meadow" | "desert" | "fortress";
export const RANDOM_STYLES: { id: RandomStyle; label: string; hint: string }[] = [
  { id: "meadow", label: "🌿 Луг и дорога", hint: "трава, песок пятнами, дорога и колея" },
  { id: "desert", label: "🏜 Пески", hint: "много песка, плиты и руины" },
  { id: "fortress", label: "🏰 Крепость", hint: "симметричные стены и турели" },
];

export function generateRandomMap(style: RandomStyle, width: number, height: number, available: Set<string>, sandFeather: number = SAND_FEATHER_DEFAULT): MapData {
  const W = Math.max(12, Math.min(40, width));
  const H = Math.max(10, Math.min(30, height));
  const rnd = Math.random;
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)] as T;
  const has = (s: string) => available.size === 0 || available.has(s);
  const cell = (t: string, rot = 0): Cell => ({ t, rot, flip: false });
  const ground: (Cell | null)[] = new Array(W * H).fill(null);
  const objects: (Cell | null)[] = new Array(W * H).fill(null);
  const idx = (x: number, y: number) => y * W + x;
  const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

  // base grass with soft patches of grass_2
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ground[idx(x, y)] = cell("grass");
  const blob = (cx: number, cy: number, r: number, paint: (x: number, y: number) => void) => {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (!inB(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r - rnd() * 1.2) paint(x, y);
    }
  };
  for (let i = 0; i < Math.round(W * H / 90); i++) {
    blob(ri(0, W - 1), ri(0, H - 1), ri(2, 4), (x, y) => { if (has("grass_2")) ground[idx(x, y)] = cell("grass_2"); });
  }

  // sand patches; the sand_edge rim cells become auto sand too, so
  // the soft transition band sits outside the solid core, like the
  // original. normalizeMapTracks at the end derives the wavy edge.
  const sandCount = style === "desert" ? 6 : style === "meadow" ? 3 : 2;
  const sandCells = new Set<number>();
  for (let i = 0; i < sandCount; i++) {
    const cx = ri(2, W - 3), cy = ri(2, H - 3), r = style === "desert" ? ri(3, 5) : ri(2, 3);
    blob(cx, cy, r, (x, y) => { sandCells.add(idx(x, y)); });
  }
  for (const i of sandCells) if (has("sand")) ground[i] = cell("sand");
  if (has("sand_edge")) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (sandCells.has(idx(x, y))) continue;
      const nearSand = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inB(x + (dx ?? 0), y + (dy ?? 0)) && sandCells.has(idx(x + (dx ?? 0), y + (dy ?? 0))));
      if (nearSand && rnd() < 0.85) ground[idx(x, y)] = cell("sand_edge", pick([0, 90, 180, 270]));
    }
  }

  // paved road: a cross; autotiling picks straight/cross/end variants
  const roadX = ri(Math.floor(W * 0.3), Math.floor(W * 0.7));
  const roadY = ri(Math.floor(H * 0.3), Math.floor(H * 0.7));
  const roadCells = new Set<number>();
  const trackCells = new Set<number>();
  if (has("road_v")) {
    for (let y = 0; y < H; y++) { ground[idx(roadX, y)] = cell("road_v"); roadCells.add(idx(roadX, y)); }
    if (has("road_h")) {
      for (let x = 0; x < W; x++) {
        ground[idx(x, roadY)] = cell("road_v");
        roadCells.add(idx(x, roadY));
      }
    }
  }

  // dirt track: a winding path roughly parallel to an edge
  if (has("trench_v") && has("trench_h")) {
    let tx = ri(1, Math.max(2, Math.floor(W * 0.25)));
    let ty = H - 1;
    const path: [number, number][] = [[tx, ty]];
    let guard = 0;
    while (ty > 0 && guard++ < H * 4) {
      const move = rnd();
      if (move < 0.62) ty -= 1;
      else if (move < 0.81 && tx < W - 3) tx += 1;
      else if (tx > 1) tx -= 1;
      else ty -= 1;
      if (!path.some(([px, py]) => px === tx && py === ty)) path.push([tx, ty]);
    }
    // every path cell is the same ribbon cell; autotiling derives the
    // straight/corner/end variant from neighbours, so turns join flush
    for (const [x, y] of path) {
      if (roadCells.has(idx(x, y))) continue;
      ground[idx(x, y)] = cell("trench_v");
      trackCells.add(idx(x, y));
    }
  }

  // concrete slab clusters (drivable ground)
  const slabKinds = ["slab", "slab", "slab_2", "slab_broken", "slab_broken_2", "slab_broken_3"].filter(has);
  const clusters = style === "fortress" ? 2 : ri(2, 3);
  for (let i = 0; i < clusters && slabKinds.length; i++) {
    const cw = ri(2, 4), ch = ri(2, 3);
    const cx = ri(1, Math.max(1, W - cw - 1)), cy = ri(1, Math.max(1, H - ch - 1));
    for (let y = cy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) {
      if (roadCells.has(idx(x, y)) || trackCells.has(idx(x, y)) || rnd() < 0.12) continue;
      ground[idx(x, y)] = cell(pick(slabKinds), pick([0, 0, 90, 180, 270]));
    }
  }

  // spawn (bottom) — keep its neighbourhood clear later
  const spawnX = ri(Math.floor(W * 0.55), W - 3);
  const spawn = { x: spawnX + 0.5, y: H - 1.5, angle: 0 };
  const keepClear = new Set<number>();
  for (let y = H - 3; y < H; y++) for (let x = spawnX - 1; x <= spawnX + 1; x++) if (inB(x, y)) keepClear.add(idx(x, y));
  for (const i of roadCells) keepClear.add(i);
  for (const i of trackCells) keepClear.add(i);

  const placeObj = (x: number, y: number, t: string) => {
    if (!inB(x, y) || !has(t) || objects[idx(x, y)] || keepClear.has(idx(x, y))) return false;
    objects[idx(x, y)] = cell(t, pick([0, 0, 0, 90, 180, 270]));
    return true;
  };
  const mirror = style === "fortress";
  const placeMaybeMirror = (x: number, y: number, t: string) => {
    placeObj(x, y, t);
    if (mirror) placeObj(W - 1 - x, y, t);
  };

  // walls: short stone/brick runs and L corners, never sealing the map
  const wallKinds = style === "desert" ? ["brick", "brick_dark", "stone"] : ["stone", "stone_2", "brick", "brick_dark"];
  const wallRuns = Math.round(W * H / (mirror ? 58 : 34));
  for (let i = 0; i < wallRuns; i++) {
    const t = pick(wallKinds.filter(has));
    if (!t) break;
    let x = ri(1, W - 2), y = ri(1, H - 3);
    const horiz = rnd() < 0.5, len = ri(2, 4);
    for (let s = 0; s < len; s++) {
      placeMaybeMirror(x, y, t);
      if (horiz) x += 1; else y += 1;
      if (s === len - 2 && rnd() < 0.45) { // L bend
        if (horiz) y += pick([-1, 1]); else x += pick([-1, 1]);
      }
    }
  }
  // a few metal/concrete blocks (rocket-only in test)
  for (let i = 0; i < ri(2, 4); i++) placeMaybeMirror(ri(1, W - 2), ri(1, H - 3), pick(["metal_block", "metal_block_2"].filter(has)) ?? "stone");
  // hedgehogs near walls / road
  for (let i = 0; i < Math.round(W * H / 42); i++) {
    placeMaybeMirror(ri(0, W - 1), ri(1, H - 2), pick(["hedgehog", "hedgehog_2"].filter(has)) ?? "hedgehog");
  }
  // decor over ground (transparent, objects layer)
  for (let i = 0; i < Math.round(W * H / 26); i++) {
    const x = ri(0, W - 1), y = ri(0, H - 1);
    if (!objects[idx(x, y)] && !keepClear.has(idx(x, y))) {
      const t = rnd() < 0.72 ? "pebbles" : "crater";
      if (has(t)) objects[idx(x, y)] = cell(t, pick([0, 90, 180, 270]));
    }
  }

  // entities: turrets guard the top, enemies roam, bonus somewhere fair
  const entities: Entity[] = [];
  const freeSpot = (yMin: number, yMax: number): [number, number] | null => {
    for (let tries = 0; tries < 80; tries++) {
      const x = ri(1, W - 2), y = ri(yMin, yMax);
      if (!objects[idx(x, y)] && !keepClear.has(idx(x, y)) &&
        !entities.some((e) => Math.abs(e.x - x - 0.5) < 2 && Math.abs(e.y - y - 0.5) < 2)) return [x, y];
    }
    return null;
  };
  const turretCount = style === "fortress" ? 2 : ri(1, 2);
  for (let i = 0; i < turretCount; i++) {
    const s = mirror && i === 1 && entities[0]
      ? [W - 1 - Math.floor(entities[0].x), Math.floor(entities[0].y)] as [number, number]
      : freeSpot(1, Math.max(2, Math.floor(H * 0.35)));
    if (s) { objects[idx(s[0], s[1])] = null; entities.push({ id: `rnd-turret-${i}-${Date.now()}`, kind: "turret", x: s[0] + 0.5, y: s[1] + 0.5, angle: 180 }); }
  }
  const enemyCount = ri(2, 3);
  for (let i = 0; i < enemyCount; i++) {
    const s = freeSpot(1, Math.max(2, Math.floor(H * 0.55)));
    if (s) entities.push({ id: `rnd-enemy-${i}-${Date.now()}`, kind: "enemy", x: s[0] + 0.5, y: s[1] + 0.5, angle: 180 });
  }
  const bonusSpot = freeSpot(Math.floor(H * 0.3), H - 3);
  if (bonusSpot && has("bonus_lightning")) objects[idx(bonusSpot[0], bonusSpot[1])] = cell("bonus_lightning");

  // Passability guarantee: carve a path (removing blockers) from spawn to
  // every entity and the bonus, using cheapest-first search where walls cost.
  const blockers = new Set(["stone", "stone_2", "brick", "brick_dark", "metal_block", "metal_block_2", "hedgehog", "hedgehog_2"]);
  const isBlocker = (x: number, y: number) => {
    const o = objects[idx(x, y)];
    return !!o && blockers.has(o.t);
  };
  const carveTo = (tx: number, ty: number) => {
    const dist = new Map<number, number>([[idx(spawnX, H - 2), 0]]);
    const prev = new Map<number, number>();
    const queue: [number, number][] = [[0, idx(spawnX, H - 2)]];
    while (queue.length) {
      queue.sort((a, b) => a[0] - b[0]);
      const [d, cur] = queue.shift() as [number, number];
      if (cur === idx(tx, ty)) break;
      if (d > (dist.get(cur) ?? Infinity)) continue;
      const cx = cur % W, cy = Math.floor(cur / W);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx, ny = cy + dy;
        if (!inB(nx, ny)) continue;
        const nd = d + (isBlocker(nx, ny) ? 12 : 1);
        if (nd < (dist.get(idx(nx, ny)) ?? Infinity)) {
          dist.set(idx(nx, ny), nd); prev.set(idx(nx, ny), cur);
          queue.push([nd, idx(nx, ny)]);
        }
      }
    }
    let cur: number | undefined = idx(tx, ty);
    let guard = 0;
    while (cur !== undefined && guard++ < W * H) {
      const cx = cur % W, cy = Math.floor(cur / W);
      if (isBlocker(cx, cy)) objects[cur] = null;
      if (cur === idx(spawnX, H - 2)) break;
      cur = prev.get(cur);
    }
  };
  for (const e of entities) carveTo(Math.floor(e.x), Math.floor(e.y));
  if (bonusSpot) carveTo(bonusSpot[0], bonusSpot[1]);
  // spawn surroundings finally clear of blockers
  for (const i of keepClear) { const o = objects[i]; if (o && blockers.has(o.t)) objects[i] = null; }

  return normalizeMapTracks({
    version: 1, width: W, height: H, ground, objects, spawn, entities,
    settings: { ...DEFAULT_SETTINGS },
  }, sandFeather);
}
