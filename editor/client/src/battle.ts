// Логика боя «В бой» без отрисовки и DOM: состояние, движение танка,
// стрельба, урон стенам по HP. game.tsx только рисует это состояние
// и подаёт ввод; tools/test_battle.ts гоняет ту же логику в bun
// (движение, направление пули, разрушение камня за 5 попаданий,
// ежи, столкновения) — проверка без браузера.
import type { Cell, Entity, MapData, Tile } from "./model";
import { isExactCellSlug, tileForSlug } from "./autotile";

export const TANK_R = 0.36; // tank half-size in tiles
export const FIRE_INTERVAL = 0.5; // seconds between shells while ОГОНЬ is held

export interface Bullet { x: number; y: number; vx: number; vy: number; life: number }
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }
export interface Target extends Entity { hp: number; maxHp: number }

export interface BattleState {
  width: number; height: number;
  ground: (Cell | null)[];
  objects: (Cell | null)[];
  hpMap: Map<string, number>;
  targets: Target[];
  bullets: Bullet[];
  particles: Particle[];
  tank: { x: number; y: number; angle: number; cool: number };
  destroyed: number;
  speed: number; turnSpeed: number; bulletSpeed: number;
}

export function angleDiff(a: number, b: number) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}
// angle convention: 0 = up, 90 = right, 180 = down, 270 = left (clockwise)
export function dirVector(angle: number): [number, number] {
  const a = ((Math.round(angle / 90) % 4) + 4) % 4;
  return a === 0 ? [0, -1] : a === 1 ? [1, 0] : a === 2 ? [0, 1] : [-1, 0];
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const snapAngle = (a: number) => ((Math.round(a / 90) * 90) % 360 + 360) % 360;

/** Battle works on a copy: shooting walls never edits Maks's map. */
export function createBattle(map: MapData): BattleState {
  const spawn = map.spawn ?? { x: map.width / 2, y: map.height - 1.5, angle: 0 };
  return {
    width: map.width, height: map.height,
    ground: map.ground.map((c) => (c ? { ...c } : null)),
    objects: map.objects.map((c) => (c ? { ...c } : null)),
    hpMap: new Map(),
    targets: map.entities.map((e) => ({
      ...e, hp: e.kind === "turret" ? 5 : 3, maxHp: e.kind === "turret" ? 5 : 3,
    })),
    bullets: [], particles: [],
    tank: { x: spawn.x, y: spawn.y, angle: snapAngle(spawn.angle), cool: 0 },
    destroyed: 0,
    speed: clamp(map.settings.speed || 2.8, 0.5, 8),
    turnSpeed: clamp(map.settings.turn || 600, 90, 900),
    bulletSpeed: clamp(map.settings.bulletSpeed || 9, 3, 20),
  };
}

type Solid = { layer: "ground" | "objects"; tile: Tile; slug: string };

export function solidCell(
  st: BattleState, tilesBySlug: Map<string, Tile>, x: number, y: number,
): Solid | null {
  const { width: W, height: H } = st;
  if (x < 0 || y < 0 || x >= W || y >= H) {
    return { layer: "objects", slug: "", tile: { passable: false, destructible: false, hp: 99, kind: "wall" } as Tile };
  }
  const oc = st.objects[y * W + x];
  if (oc) {
    // monolithic hatch: impassable and indestructible, shells stop
    if (oc.t.startsWith("hatch:")) {
      return { layer: "objects", slug: oc.t, tile: { passable: false, destructible: false, hp: 99, kind: "wall" } as Tile };
    }
    const t = tileForSlug(oc.t, tilesBySlug);
    if (t && !t.passable) return { layer: "objects", tile: t, slug: oc.t };
  }
  const gc = st.ground[y * W + x];
  if (gc && !isExactCellSlug(gc.t)) {
    const t = tileForSlug(gc.t, tilesBySlug);
    if (t && !t.passable) return { layer: "ground", tile: t, slug: gc.t };
  }
  return null;
}

const isConcrete = (slug: string, tile: Tile) =>
  slug.startsWith("metal_block") || (tile.kind === "wall" && tile.hp >= 10);

/** AABB vs solid cells and standing targets: the tank can never
 * overlap a wall/hedgehog/turret cell, so it cannot get stuck in one. */
export function tankCollides(st: BattleState, tilesBySlug: Map<string, Tile>, x: number, y: number) {
  const x0 = Math.floor(x - TANK_R), x1 = Math.floor(x + TANK_R - 1e-6);
  const y0 = Math.floor(y - TANK_R), y1 = Math.floor(y + TANK_R - 1e-6);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (solidCell(st, tilesBySlug, cx, cy)) return true;
  }
  for (const f of st.targets) {
    if (Math.abs(x - f.x) < TANK_R + 0.36 && Math.abs(y - f.y) < TANK_R + 0.36) return true;
  }
  return false;
}

function boom(st: BattleState, x: number, y: number, color: string, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.4;
    st.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.4, color });
  }
}

function damageCell(st: BattleState, cx: number, cy: number, hit: Solid) {
  if (hit.tile.kind === "hedgehog") return; // hedgehogs: shells stop, no damage
  if (!hit.tile.destructible) return;
  if (isConcrete(hit.slug, hit.tile)) return; // concrete: rocket only, no rocket yet
  const key = `${hit.layer}:${cx}:${cy}`;
  const cur = (st.hpMap.get(key) ?? hit.tile.hp) - 1;
  if (cur <= 0) {
    st.hpMap.delete(key);
    if (hit.layer === "objects") st.objects[cy * st.width + cx] = null;
    else st.ground[cy * st.width + cx] = { t: "grass", rot: 0, flip: false };
    st.destroyed++;
    boom(st, cx + 0.5, cy + 0.5, "#a89878", 22);
  } else st.hpMap.set(key, cur);
}

export interface BattleInput { ix: number; iy: number; firing: boolean }

/** One fixed logic step. Returns true if a shell was fired. */
export function stepBattle(
  st: BattleState, tilesBySlug: Map<string, Tile>, input: BattleInput, dt: number,
): boolean {
  const { tank } = st;
  const W = st.width, H = st.height;
  let fired = false;

  // 4-direction drive: dominant axis wins, hull turns first, then
  // the tank moves exactly along the tiles.
  let want: number | null = null;
  if (Math.hypot(input.ix, input.iy) > 0.35) {
    want = Math.abs(input.ix) > Math.abs(input.iy)
      ? (input.ix > 0 ? 90 : 270)
      : (input.iy > 0 ? 180 : 0);
  }
  if (want !== null) {
    const diff = angleDiff(want, tank.angle);
    const maxTurn = st.turnSpeed * dt;
    tank.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
    if (Math.abs(angleDiff(want, tank.angle)) < 0.01) {
      tank.angle = want;
      const [dx, dy] = dirVector(want);
      // cornering assist: ease onto the lane centre when turning, so
      // the tank slides into the next row/column instead of catching
      // on a wall corner.
      if (dx !== 0) {
        const cy = Math.floor(tank.y) + 0.5;
        if (Math.abs(tank.y - cy) < 0.22 && !tankCollides(st, tilesBySlug, tank.x, cy)) {
          tank.y += (cy - tank.y) * Math.min(1, dt * 14);
        }
      } else {
        const cx = Math.floor(tank.x) + 0.5;
        if (Math.abs(tank.x - cx) < 0.22 && !tankCollides(st, tilesBySlug, cx, tank.y)) {
          tank.x += (cx - tank.x) * Math.min(1, dt * 14);
        }
      }
      const nx = tank.x + dx * st.speed * dt;
      const ny = tank.y + dy * st.speed * dt;
      if (!tankCollides(st, tilesBySlug, nx, ny)) { tank.x = nx; tank.y = ny; }
    }
    tank.x = Math.max(TANK_R, Math.min(W - TANK_R, tank.x));
    tank.y = Math.max(TANK_R, Math.min(H - TANK_R, tank.y));
  }

  // bonus tile is just picked up (no effect yet — primitive test)
  const ocx = Math.floor(tank.x), ocy = Math.floor(tank.y);
  const oc = st.objects[ocy * W + ocx];
  if (oc && tileForSlug(oc.t, tilesBySlug)?.kind === "bonus") {
    st.objects[ocy * W + ocx] = null;
    boom(st, tank.x, tank.y, "#7fd4ff", 12);
  }

  tank.cool -= dt;
  // Fire only when the hull is aligned: the shell always flies
  // exactly where the tank looks.
  if (input.firing && tank.cool <= 0 && Math.abs(angleDiff(snapAngle(tank.angle), tank.angle)) < 0.01) {
    tank.cool = FIRE_INTERVAL;
    fired = true;
    const [dx, dy] = dirVector(tank.angle);
    st.bullets.push({
      x: tank.x + dx * 0.55, y: tank.y + dy * 0.55,
      vx: dx * st.bulletSpeed, vy: dy * st.bulletSpeed, life: 3,
    });
    boom(st, tank.x + dx * 0.6, tank.y + dy * 0.6, "#ffb347", 3);
  }

  // bullets fly straight, sub-stepped so they cannot tunnel walls
  const nextBullets: Bullet[] = [];
  for (const b of st.bullets) {
    b.life -= dt;
    if (b.life <= 0) continue;
    let alive = true;
    const sub = 6;
    for (let i = 0; i < sub && alive; i++) {
      b.x += (b.vx * dt) / sub; b.y += (b.vy * dt) / sub;
      const cx = Math.floor(b.x), cy = Math.floor(b.y);
      const hit = solidCell(st, tilesBySlug, cx, cy);
      if (hit) {
        alive = false;
        boom(st, b.x, b.y, "#d8c9a3", 8);
        damageCell(st, cx, cy, hit);
        break;
      }
      const f = st.targets.find((e) => Math.abs(e.x - b.x) < 0.42 && Math.abs(e.y - b.y) < 0.42);
      if (f) {
        alive = false;
        f.hp -= 1;
        boom(st, b.x, b.y, "#ff8a5c", 10);
        if (f.hp <= 0) {
          boom(st, f.x, f.y, "#ff6a3d", 30);
          st.targets = st.targets.filter((e) => e !== f);
          st.destroyed++;
        }
      }
    }
    if (alive) nextBullets.push(b);
  }
  st.bullets = nextBullets;
  st.particles = st.particles.filter((p) => {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    return p.life > 0;
  });
  return fired;
}
