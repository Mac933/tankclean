// Инструменты редактора: кисть, ластик, заливка, пипетка, спавн, враг,
// турель. Чистые функции над картой: возвращают новую карту (или null,
// если мазок ничего не изменил — тогда нет лишней перерисовки,
// истории и автосохранения). Мелкая правка инструмента — этот файл.
import type { Cell, MapData, Tile } from "./model";
import { baseTrackSlug, isExactCellSlug, isSandSlug, tileForSlug, trackFamily } from "./autotile";
import { TRANSPARENT_SLUGS } from "./render";

export type Tool = "brush" | "eraser" | "fill" | "picker" | "pan" | "spawn" | "enemy" | "turret";
export type Layer = "ground" | "objects";

export const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: "brush", label: "Кисть", icon: "🖌" },
  { id: "eraser", label: "Ластик", icon: "🧽" },
  { id: "pan", label: "Рука", icon: "✋" },
  { id: "fill", label: "Заливка", icon: "🪣" },
  { id: "picker", label: "Пипетка", icon: "💧" },
  { id: "spawn", label: "Спавн", icon: "🏁" },
  { id: "enemy", label: "Враг", icon: "🛡" },
  { id: "turret", label: "Турель", icon: "🎯" },
];

export interface ToolOptions {
  tool: Tool;
  layer: Layer;
  selectedSlug: string;
  rot: number;
  flip: boolean;
  brushSize: number;
  autoTurns: boolean;
  tilesBySlug: Map<string, Tile>;
}

export interface ToolResult {
  /** New map, or null when the stroke changed nothing. */
  map: MapData | null;
  /** Picker result: tile to select in the palette. */
  pick?: { slug: string; rot: number; flip: boolean; layer: Layer };
  notice?: string;
}

const sameCell = (a: Cell | null, b: Cell | null): boolean =>
  a === b || (!!a && !!b && a.t === b.t && a.rot === b.rot && a.flip === b.flip && !!a.manual === !!b.manual);

/** Apply the current tool at cell (cx, cy). `isStart` = first cell of a stroke. */
export function applyToolAt(map: MapData, cx: number, cy: number, isStart: boolean, opts: ToolOptions): ToolResult {
  const { tool, layer, selectedSlug, rot, flip, brushSize, autoTurns, tilesBySlug } = opts;
  if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) return { map: null };
  const idx = cy * map.width + cx;

  if (tool === "picker") {
    const first: Layer = layer;
    const second: Layer = layer === "objects" ? "ground" : "objects";
    const cell = map[first][idx] ?? map[second][idx];
    const srcLayer: Layer = map[first][idx] ? first : second;
    if (!cell || isExactCellSlug(cell.t)) {
      return { map: null, notice: "Это точный тайл первой карты — его нет в палитре" };
    }
    const fam = trackFamily(cell.t);
    const sand = isSandSlug(cell.t);
    const t = tileForSlug(cell.t, tilesBySlug);
    if (cell.manual) {
      // Hand-placed tile: copy it exactly — slug, rot, flip, layer.
      return {
        map: null,
        pick: { slug: cell.t, rot: cell.rot, flip: cell.flip, layer: srcLayer },
        notice: `Выбран тайл: ${t?.name ?? cell.t} (вручную, поворот ${cell.rot}°)`,
      };
    }
    const slug = fam ? baseTrackSlug(fam) : sand ? "sand" : cell.t;
    return {
      map: null,
      pick: {
        slug, rot: fam || sand ? 0 : cell.rot, flip: fam || sand ? false : cell.flip,
        layer: fam || sand || t?.layer === "ground" ? "ground" : "objects",
      },
      notice: fam
        ? (autoTurns
          ? `Выбрана ${fam === "trench" ? "колея" : "дорога"} — повороты и концы строятся сами`
          : `Выбрана ${fam === "trench" ? "колея" : "дорога"} — авто-повороты выключены, ставится вручную`)
        : sand
          ? (autoTurns
            ? "Выбран песок — мягкий край к траве строится сам по соседям"
            : "Выбран песок — авто-переходы выключены, ставится вручную")
          : `Выбран тайл: ${t?.name ?? cell.t}`,
    };
  }

  if (tool === "spawn") {
    if (map.spawn && Math.floor(map.spawn.x) === cx && Math.floor(map.spawn.y) === cy) return { map: null };
    return { map: { ...map, spawn: { x: cx + 0.5, y: cy + 0.5, angle: map.spawn?.angle ?? 0 } } };
  }

  if (tool === "enemy" || tool === "turret") {
    if (!isStart) return { map: null };
    const rest = map.entities.filter((e) => Math.floor(e.x) !== cx || Math.floor(e.y) !== cy);
    return { map: { ...map, entities: [...rest, { id: `${Date.now()}-${cx}-${cy}`, kind: tool, x: cx + 0.5, y: cy + 0.5, angle: 180 }] } };
  }

  if (tool === "fill") {
    if (!isStart) return { map: null };
    const ribbon = !!trackFamily(selectedSlug);
    const sand = isSandSlug(selectedSlug);
    // Auto-turns on: ribbon/sand fill lands on the ground and joins
    // itself (edges become turns/ends/soft sand rim by neighbours).
    // Off: the tile goes exactly where/how it was chosen, marked
    // manual — that is how the «Песок край» tile stays manual.
    const fillLayer: Layer = (ribbon || sand) && autoTurns ? "ground" : layer;
    const arr = fillLayer === "ground" ? [...map.ground] : [...map.objects];
    const target: Cell | null = arr[idx] ?? null;
    const replacement: Cell = (ribbon || sand) && !autoTurns
      ? { t: selectedSlug, rot, flip, manual: true }
      : { t: sand ? "sand" : selectedSlug, rot: ribbon || sand ? 0 : rot, flip: ribbon || sand ? false : flip };
    const targetFam = target ? trackFamily(target.t) : null;
    const targetSand = !!target && isSandSlug(target.t);
    const same = (c: Cell | null) =>
      (c === null && target === null) ||
      (c !== null && target !== null && (targetFam
        ? trackFamily(c.t) === targetFam
        : targetSand
          ? isSandSlug(c.t)
          : c.t === target.t && c.rot === target.rot && c.flip === target.flip));
    const identical = !!target && replacement.t === target.t
      && replacement.rot === target.rot && replacement.flip === target.flip
      && !!replacement.manual === !!target.manual;
    if (identical || (autoTurns && same(replacement))) return { map: null };
    const stack = [idx];
    const seen = new Set<number>();
    // Заливка травой тоже чистит клетки целиком: объекты в залитой
    // области убираются, мусор под ними не остаётся.
    const clearObjects = fillLayer === "ground" && (replacement.t === "grass" || replacement.t === "grass_2")
      ? [...map.objects] : null;
    while (stack.length) {
      const i = stack.pop() ?? 0;
      if (seen.has(i) || !same(arr[i] ?? null)) continue;
      seen.add(i);
      arr[i] = { ...replacement };
      if (clearObjects) clearObjects[i] = null;
      const x = i % map.width, y = Math.floor(i / map.width);
      if (x > 0) stack.push(i - 1);
      if (x < map.width - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - map.width);
      if (y < map.height - 1) stack.push(i + map.width);
    }
    return {
      map: fillLayer === "ground"
        ? { ...map, ground: arr, ...(clearObjects ? { objects: clearObjects } : {}) }
        : { ...map, objects: arr },
    };
  }

  // brush / eraser, with brush size
  const ground = [...map.ground];
  const objects = [...map.objects];
  let entities = map.entities;
  let spawn = map.spawn;
  let changed = false;
  const half = Math.floor(brushSize / 2);
  for (let dy = -half; dy < brushSize - half; dy++) {
    for (let dx = -half; dx < brushSize - half; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const i = y * map.width + x;
      if (tool === "eraser") {
        // Erase everything under the finger, whatever layer is selected:
        // the object, the ground tile, and baked-in exact-map cells
        // (walls/hedgehogs printed into the first map's background),
        // leaving plain grass behind. Neighbours left behind re-derive
        // themselves in applyMap (a track edge becomes a fading end).
        const nextGround: Cell | null = tilesBySlug.has("grass") ? { t: "grass", rot: 0, flip: false } : null;
        if (!sameCell(objects[i] ?? null, null) || !sameCell(ground[i] ?? null, nextGround)) changed = true;
        objects[i] = null;
        ground[i] = nextGround;
        const rest = entities.filter((e) => Math.floor(e.x) !== x || Math.floor(e.y) !== y);
        if (rest.length !== entities.length) changed = true;
        entities = rest;
      } else if (tool === "brush") {
        const t = tilesBySlug.get(selectedSlug);
        if (t?.kind === "spawn") {
          if (!spawn || Math.floor(spawn.x) !== x || Math.floor(spawn.y) !== y) changed = true;
          spawn = { x: x + 0.5, y: y + 0.5, angle: spawn?.angle ?? 0 };
          continue;
        }
        if (t?.kind === "enemy" || t?.kind === "turret") {
          if (isStart) {
            entities = [...entities.filter((e) => Math.floor(e.x) !== x || Math.floor(e.y) !== y),
              { id: `${Date.now()}-${x}-${y}`, kind: t.kind, x: x + 0.5, y: y + 0.5, angle: 180 }];
            changed = true;
          }
          continue;
        }
        // Кисть травы = чистая клетка: стена/объект сверху убирается, а
        // земля под ним становится чистой травой, а не куском точной
        // картинки с обрывками колеи/плит («мусор под стенами»).
        // Так работает связка пипетка->трава->по стене, на любом слое.
        if (selectedSlug === "grass" || selectedSlug === "grass_2") {
          const cell: Cell = { t: selectedSlug, rot: 0, flip: false };
          if (!sameCell(ground[i] ?? null, cell) || objects[i]) changed = true;
          ground[i] = cell;
          objects[i] = null;
          continue;
        }
        // Колея/дорога и песок с авто-поворотами — на слое земли при любом
        // выбранном слое, иначе соседние клетки не смогут состыковаться;
        // вариант (прямая/поворот/конец, мягкий край песка) выведет
        // normalizeMapTracks. Кисть «Песок край» в авто-режиме тоже
        // рисует песок с авто-краем; ручной край — при выключенном авто.
        // С выключенными авто-поворотами тайл ставится ровно как выбран:
        // выбранный тайл, поворот, зеркало и слой, помечен manual —
        // пока авто выключено, соседи его не перестроят.
        // Transparent decor (pebbles, crater, hedgehog) always goes on the
        // objects layer over the ground — on the ground layer it replaced
        // the grass and showed a black spot underneath.
        if ((trackFamily(selectedSlug) || isSandSlug(selectedSlug)) && autoTurns) {
          const sandBrush = isSandSlug(selectedSlug);
          const cell: Cell = { t: sandBrush ? "sand" : selectedSlug, rot: 0, flip: false };
          const cur = ground[i] ?? null;
          // Already this ribbon/sand (any autotile variant of the
          // family): painting over it again changes nothing. A manual
          // cell is repainted so the stroke triggers the rebuild.
          const already = !!cur && !cur.manual && (sandBrush
            ? isSandSlug(cur.t)
            : trackFamily(cur.t) === trackFamily(selectedSlug));
          if (!already) {
            ground[i] = cell;
            changed = true;
          }
        } else if (trackFamily(selectedSlug) || isSandSlug(selectedSlug)) {
          const cell: Cell = { t: selectedSlug, rot, flip, manual: true };
          const arr = layer === "ground" ? ground : objects;
          if (!sameCell(arr[i] ?? null, cell)) { arr[i] = cell; changed = true; }
        } else if (layer === "ground" && !TRANSPARENT_SLUGS.has(selectedSlug)) {
          const cell: Cell = { t: selectedSlug, rot, flip };
          if (!sameCell(ground[i] ?? null, cell)) { ground[i] = cell; changed = true; }
        } else {
          const cell: Cell = { t: selectedSlug, rot, flip };
          if (!sameCell(objects[i] ?? null, cell)) { objects[i] = cell; changed = true; }
        }
      }
    }
  }
  if (!changed) return { map: null };
  return { map: { ...map, ground, objects, entities, spawn } };
}
