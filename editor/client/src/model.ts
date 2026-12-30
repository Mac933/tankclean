// Модель карты: типы, создание/разбор/размер карты. Остальное по областям:
// autotile.ts — колея/дорога и авто-концы; render.ts — отрисовка и кэш;
// tools.ts — инструменты; random.ts — случайная карта; files.ts —
// экспорт/импорт; ui.tsx — панели; game.tsx — бой/физика; App.tsx —
// оболочка (состояние, палец/мышь, сохранение). Мелкая правка трогает
// один из этих маленьких файлов, а не весь редактор.
import type { ApiResponse } from "./api";
import type { api } from "./api";
import { normalizeMapTracks, SAND_FEATHER_DEFAULT } from "./autotile";

export type Tile = ApiResponse<typeof api, "getState">["tiles"][number];
export type MapMeta = ApiResponse<typeof api, "getState">["maps"][number];

export interface Cell {
  t: string; rot: number; flip: boolean;
  /** Placed by hand with «Авто-повороты» off: while auto stays off it
   * is never rewritten (exactly as chosen, with its rot/flip).
   * Switching auto back on rebuilds ribbon/sand cells by neighbours,
   * manual ones included — that is what auto on means. */
  manual?: boolean;
  /** Collides but is not drawn: the reference picture already shows it. */
  hidden?: boolean;
}
export interface Entity { id: string; kind: "enemy" | "turret"; x: number; y: number; angle: number }
export interface Settings { speed: number; accel: number; turn: number; bulletSpeed: number; fireRate: number }
export interface MapData {
  version: number; width: number; height: number;
  ref?: { src: string; x: number; y: number; cell: number };
  ground: (Cell | null)[]; objects: (Cell | null)[];
  spawn: { x: number; y: number; angle: number } | null;
  entities: Entity[]; settings: Settings;
}

export const BUILTIN_ORDER = [
  "bonus_lightning","brick","brick_dark","crater","grass","grass_2","hedgehog","hedgehog_2",
  "metal_block","metal_block_2","pebbles","road_cross","road_end","road_h","road_v","sand",
  "sand_edge","slab","slab_2","slab_broken","slab_broken_2","slab_broken_3","stone","stone_2",
  "tank","tank_2","trench_bend","trench_corner","trench_end","trench_h","trench_v",
];

export const KIND_LABELS: Record<string, string> = {
  ground: "Земля", wall: "Стена", hedgehog: "Ёж", turret: "Турель",
  spawn: "Спавн", enemy: "Враг", bonus: "Бонус", decor: "Декор",
};

// TankzorsPro-like defaults: player speed is the mod's 0.14/frame pace,
// hull turns 10°/frame = 600°/s, weapon intervals are fixed in the test.
export const DEFAULT_SETTINGS: Settings = { speed: 2.8, accel: 10, turn: 600, bulletSpeed: 9, fireRate: 1 };

export function emptyMap(width: number, height: number): MapData {
  const ground: (Cell | null)[] = Array.from({ length: width * height }, () => ({ t: "grass", rot: 0, flip: false }));
  return {
    version: 1, width, height, ground,
    objects: new Array(width * height).fill(null),
    spawn: { x: width / 2, y: height - 1.5, angle: 0 },
    entities: [], settings: { ...DEFAULT_SETTINGS },
  };
}

export function parseMap(raw: string, autoTurns = true, sandFeather: number = SAND_FEATHER_DEFAULT): MapData | null {
  try {
    const d = JSON.parse(raw) as Partial<MapData>;
    const width = Math.max(4, Math.min(80, Math.floor(d.width ?? 21)));
    const height = Math.max(4, Math.min(80, Math.floor(d.height ?? 14)));
    const fix = (arr: unknown): (Cell | null)[] => {
      const src = Array.isArray(arr) ? arr : [];
      return Array.from({ length: width * height }, (_, i) => {
        const c = src[i] as Cell | null | undefined;
        return c && typeof c.t === "string"
          ? { t: c.t, rot: c.rot ?? 0, flip: !!c.flip, ...(c.manual ? { manual: true } : {}), ...(c.hidden ? { hidden: true } : {}) }
          : null;
      });
    };
    const parsed: MapData = {
      version: 1, width, height, ...(d.ref?.src ? { ref: d.ref } : {}),
      ground: fix(d.ground), objects: fix(d.objects),
      spawn: d.spawn && typeof d.spawn.x === "number" ? d.spawn : { x: width / 2, y: height - 1.5, angle: 0 },
      entities: Array.isArray(d.entities) ? d.entities.filter((e) => e && (e.kind === "enemy" || e.kind === "turret")) : [],
      settings: (() => {
        const s = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) };
        // untouched pre-Tankzors defaults -> new game-like defaults
        if (s.speed === 3.2 && s.turn === 240 && s.fireRate === 2.5) return { ...DEFAULT_SETTINGS };
        return s;
      })(),
    };
    // With auto-turns off the stored map is restored exactly as saved:
    // no neighbour rebuilds, manual cells and auto cells alike. With
    // auto on, ribbon ends and sand edges are re-derived on open, so
    // already-drawn track/sand becomes beautiful by itself.
    return autoTurns ? normalizeMapTracks(parsed, sandFeather) : parsed;
  } catch { return null; }
}

export function resizeMap(map: MapData, width: number, height: number, autoTurns = true, sandFeather: number = SAND_FEATHER_DEFAULT): MapData {
  const ground: (Cell | null)[] = new Array(width * height).fill(null);
  const objects: (Cell | null)[] = new Array(width * height).fill(null);
  // old map stays centred in the new one
  const dx = Math.trunc((width - map.width) / 2), dy = Math.trunc((height - map.height) / 2);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      ground[ny * width + nx] = map.ground[y * map.width + x] ?? null;
      objects[ny * width + nx] = map.objects[y * map.width + x] ?? null;
    }
  }
  for (let i = 0; i < ground.length; i++) if (!ground[i]) ground[i] = { t: "grass", rot: 0, flip: false };
  const resized: MapData = {
    ...map, width, height, ground, objects,
    entities: map.entities.map((e) => ({ ...e, x: e.x + dx, y: e.y + dy })).filter((e) => e.x >= 0 && e.y >= 0 && e.x < width && e.y < height),
    spawn: map.spawn ? { ...map.spawn, x: Math.max(0.5, Math.min(map.spawn.x + dx, width - 0.5)), y: Math.max(0.5, Math.min(map.spawn.y + dy, height - 0.5)) } : null,
  };
  return autoTurns ? normalizeMapTracks(resized, sandFeather) : resized;
}

