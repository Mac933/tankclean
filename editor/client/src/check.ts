// Проверка карты перед боем/экспортом: спавн, сущности, неизвестные
// тайлы и достижимость целей. Разрушаемые стены считаются проходимыми
// для проверки (их можно прострелить), а бетон/ежи/люки — нет.
import { isExactCellSlug, tileForSlug } from "./autotile";
import type { MapData, Tile } from "./model";

export interface MapIssue {
  severity: "error" | "warning" | "info";
  text: string;
  x?: number;
  y?: number;
}

export interface MapCheck {
  issues: MapIssue[];
  errors: number;
  warnings: number;
  reachableCells: number;
  passableCells: number;
}

const isPermanentBlocker = (slug: string, tile: Tile | undefined): boolean => {
  if (slug.startsWith("hatch:")) return true;
  if (!tile || tile.passable) return false;
  if (tile.kind === "hedgehog") return true;
  if (slug.startsWith("metal_block")) return true;
  return !tile.destructible;
};

export function analyzeMap(map: MapData, tilesBySlug: Map<string, Tile>): MapCheck {
  const issues: MapIssue[] = [];
  const { width: w, height: h } = map;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const cellBlocked = (x: number, y: number, permanentOnly = false): boolean => {
    if (!inside(x, y)) return true;
    const object = map.objects[y * w + x];
    const ground = map.ground[y * w + x];
    for (const cell of [object, ground]) {
      if (!cell || isExactCellSlug(cell.t)) {
        if (cell?.t.startsWith("hatch:")) return true;
        continue;
      }
      const tile = tileForSlug(cell.t, tilesBySlug);
      if (permanentOnly ? isPermanentBlocker(cell.t, tile) : !!tile && !tile.passable) return true;
    }
    return false;
  };

  if (!map.spawn) {
    issues.push({ severity: "error", text: "Нет спавна танка — поставь его инструментом «Спавн»." });
  } else {
    const sx = Math.floor(map.spawn.x), sy = Math.floor(map.spawn.y);
    if (!inside(sx, sy)) {
      issues.push({ severity: "error", text: "Спавн находится за пределами карты.", x: sx, y: sy });
    } else if (cellBlocked(sx, sy)) {
      issues.push({ severity: "error", text: `Спавн стоит на непроходимой клетке x:${sx} y:${sy}.`, x: sx, y: sy });
    }
  }

  const entityCells = new Map<string, number>();
  for (const entity of map.entities) {
    const x = Math.floor(entity.x), y = Math.floor(entity.y);
    const label = entity.kind === "turret" ? "Турель" : "Враг";
    if (!inside(x, y)) {
      issues.push({ severity: "error", text: `${label} находится за пределами карты.`, x, y });
      continue;
    }
    const key = `${x}:${y}`;
    entityCells.set(key, (entityCells.get(key) ?? 0) + 1);
    if (cellBlocked(x, y)) {
      issues.push({ severity: "warning", text: `${label} стоит на непроходимой клетке x:${x} y:${y}.`, x, y });
    }
  }
  for (const [key, count] of entityCells) {
    if (count > 1) {
      const [x = 0, y = 0] = key.split(":").map(Number);
      issues.push({ severity: "warning", text: `В клетке x:${x} y:${y} несколько врагов/турелей (${count}).`, x, y });
    }
  }
  if (map.entities.length === 0) {
    issues.push({ severity: "info", text: "Врагов и турелей пока нет." });
  }

  let emptyGround = 0;
  let exactCells = 0;
  let hiddenObjects = 0;
  const unknown = new Map<string, { count: number; x: number; y: number }>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ground = map.ground[y * w + x];
      const object = map.objects[y * w + x];
      if (!ground) emptyGround++;
      if (object?.hidden) hiddenObjects++;
      for (const cell of [ground, object]) {
        if (!cell) continue;
        if (isExactCellSlug(cell.t)) exactCells++;
        const generated = cell.t.startsWith("auto:") || cell.t.startsWith("sandauto:") || cell.t.startsWith("ref:");
        if (!generated && !isExactCellSlug(cell.t) && !tileForSlug(cell.t, tilesBySlug)) {
          const prev = unknown.get(cell.t);
          unknown.set(cell.t, { count: (prev?.count ?? 0) + 1, x: prev?.x ?? x, y: prev?.y ?? y });
        }
      }
    }
  }
  if (emptyGround > 0) {
    issues.push({ severity: "warning", text: `Пустых клеток земли: ${emptyGround}. В игре там может просвечивать фон.` });
  }
  for (const [slug, info] of unknown) {
    issues.push({
      severity: "error",
      text: `Неизвестный тайл «${slug}»: ${info.count} клет. Возможно, файл тайла удалён.`,
      x: info.x, y: info.y,
    });
  }
  if (exactCells > 0) {
    issues.push({ severity: "info", text: `Клеток точной картинки: ${exactCells}. Это не тайлы палитры.` });
  }
  if (hiddenObjects > 0) {
    issues.push({ severity: "info", text: `Скрытых объектов-коллизий: ${hiddenObjects}.` });
  }

  let passableCells = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (!cellBlocked(x, y, true)) passableCells++;
  }

  const reachable = new Set<number>();
  if (map.spawn) {
    const sx = Math.floor(map.spawn.x), sy = Math.floor(map.spawn.y);
    if (inside(sx, sy) && !cellBlocked(sx, sy, true)) {
      const queue = [sy * w + sx];
      reachable.add(queue[0] ?? 0);
      while (queue.length) {
        const i = queue.pop() ?? 0;
        const x = i % w, y = Math.floor(i / w);
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          if (!inside(nx, ny)) continue;
          const ni = ny * w + nx;
          if (reachable.has(ni) || cellBlocked(nx, ny, true)) continue;
          reachable.add(ni);
          queue.push(ni);
        }
      }
    }
  }

  const targetReachable = (x: number, y: number) =>
    reachable.has(y * w + x) ||
    [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([nx = -1, ny = -1]) => inside(nx, ny) && reachable.has(ny * w + nx));

  if (reachable.size > 0) {
    for (const entity of map.entities) {
      const x = Math.floor(entity.x), y = Math.floor(entity.y);
      if (inside(x, y) && !targetReachable(x, y)) {
        issues.push({
          severity: "warning",
          text: `${entity.kind === "turret" ? "Турель" : "Враг"} x:${x} y:${y} недостижим от спавна даже через разрушаемые стены.`,
          x, y,
        });
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const object = map.objects[y * w + x];
        if (object && tileForSlug(object.t, tilesBySlug)?.kind === "bonus" && !targetReachable(x, y)) {
          issues.push({ severity: "warning", text: `Бонус x:${x} y:${y} недостижим от спавна.`, x, y });
        }
      }
    }
  }

  return {
    issues,
    errors: issues.filter((i) => i.severity === "error").length,
    warnings: issues.filter((i) => i.severity === "warning").length,
    reachableCells: reachable.size,
    passableCells,
  };
}
