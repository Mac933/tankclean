// Проверка логики боя без браузера: bun tools/test_battle.ts
// Гоняет тот же client/src/battle.ts, что рисует кнопка «В бой»:
// движение по тайлам, пуля туда, куда смотрит танк, камень HP5,
// кирпич HP3, ёж не разрушается, танк не застревает в стене.
import { createBattle, stepBattle, tankCollides } from "../client/src/battle";
import type { Cell, MapData, Tile } from "../client/src/model";

const DT = 1 / 60;
let failures = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) failures++;
}

function tile(slug: string, kind: string, passable: boolean, destructible: boolean, hp: number): Tile {
  return {
    id: 0, slug, name: slug, builtinKey: slug, imageUrl: null,
    layer: kind === "ground" ? "ground" : "objects",
    passable, destructible, hp, kind,
  } as Tile;
}
const tiles = new Map<string, Tile>([
  ["grass", tile("grass", "ground", true, false, 1)],
  ["stone", tile("stone", "wall", false, true, 5)],
  ["brick", tile("brick", "wall", false, true, 3)],
  ["hedgehog", tile("hedgehog", "hedgehog", false, true, 4)],
  ["metal_block", tile("metal_block", "wall", false, true, 10)],
  ["bonus_lightning", tile("bonus_lightning", "bonus", true, false, 1)],
]);

function makeMap(spawnAngle = 0): MapData {
  const W = 21, H = 14;
  const ground: (Cell | null)[] = Array.from({ length: W * H }, () => ({ t: "grass", rot: 0, flip: false }));
  const objects: (Cell | null)[] = new Array(W * H).fill(null);
  const put = (x: number, y: number, t: string) => { objects[y * W + x] = { t, rot: 0, flip: false }; };
  // как на первой карте вокруг спавна (15,12): камни слева и сверху
  put(11, 12, "stone"); put(15, 9, "stone"); put(15, 8, "stone");
  put(18, 12, "brick"); put(15, 13, "hedgehog");
  put(4, 3, "hatch:3:4"); put(18, 10, "bonus_lightning");
  return {
    version: 1, width: W, height: H, ground, objects,
    spawn: { x: 15.5, y: 12.5, angle: spawnAngle },
    entities: [{ id: "t1", kind: "turret", x: 9.5, y: 6.5, angle: 90 }],
    settings: { speed: 2.8, accel: 10, turn: 600, bulletSpeed: 9, fireRate: 1 },
  };
}

function run(st: ReturnType<typeof createBattle>, seconds: number, input: { ix: number; iy: number; firing: boolean }) {
  let shots = 0;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) if (stepBattle(st, tiles, input, DT)) shots++;
  return shots;
}

// 1. Спавн и движение вверх по тайлам, без застревания
{
  const st = createBattle(makeMap(0));
  check("spawn on hatch cell", st.tank.x === 15.5 && st.tank.y === 12.5 && st.tank.angle === 0);
  run(st, 0.5, { ix: 0, iy: -1, firing: false });
  check("drives up ~1.4 tiles in 0.5s", st.tank.y < 11.3 && st.tank.y > 10.9, `y=${st.tank.y.toFixed(2)}`);
  check("stays in lane x=15.5", Math.abs(st.tank.x - 15.5) < 0.01, `x=${st.tank.x.toFixed(2)}`);
  // упирается в камень (15,9) и не входит в него
  run(st, 2, { ix: 0, iy: -1, firing: false });
  check("stops at stone, no overlap", st.tank.y >= 10.36 - 0.01 && !tankCollides(st, tiles, st.tank.x, st.tank.y), `y=${st.tank.y.toFixed(2)}`);
  // скользит вдоль стены вправо
  run(st, 1, { ix: 1, iy: 0, firing: false });
  check("turns and drives right along wall", st.tank.angle === 90 && st.tank.x > 17, `x=${st.tank.x.toFixed(2)} angle=${st.tank.angle}`);
}

// 2. Стрельба вверх: камень (15,9) получает урон, разрушается за 5 попаданий
{
  const map = makeMap(0);
  const st = createBattle(map);
  const shots = run(st, 6, { ix: 0, iy: 0, firing: true });
  check("fires repeatedly while held", shots >= 8, `shots=${shots}`);
  check("stone above destroyed after 5 hits", st.objects[9 * 21 + 15] === null, `destroyed=${st.destroyed}`);
  check("original map untouched", map.objects[9 * 21 + 15]?.t === "stone");
}

// 3. Стрельба влево (спавн-угол 240 как у Maks -> корпус влево): камень (11,12)
{
  const st = createBattle(makeMap(240));
  check("spawn angle 240 snaps to left", st.tank.angle === 270);
  run(st, 1.2, { ix: 0, iy: 0, firing: true });
  const hp = st.hpMap.get("objects:11:12");
  check("bullet flies left, stone damaged", hp !== undefined && hp < 5, `hp=${hp}`);
  run(st, 4, { ix: 0, iy: 0, firing: true });
  check("left stone destroyed", st.objects[12 * 21 + 11] === null, `destroyed=${st.destroyed}`);
}

// 4. Кирпич справа HP3, ёж снизу не разрушается
{
  const st = createBattle(makeMap(90));
  run(st, 4, { ix: 0, iy: 0, firing: true });
  check("brick right destroyed after 3 hits", st.objects[12 * 21 + 18] === null, `destroyed=${st.destroyed}`);
}
{
  const st = createBattle(makeMap(180));
  run(st, 4, { ix: 0, iy: 0, firing: true });
  check("hedgehog below stops shells, intact", st.objects[13 * 21 + 15]?.t === "hedgehog" && st.destroyed === 0);
}

// 5. Турель: снаряд останавливается и ломает её по HP, танк не проходит сквозь
{
  const map = makeMap(270);
  map.spawn = { x: 12.5, y: 6.5, angle: 270 };
  const st = createBattle(map);
  run(st, 5, { ix: 0, iy: 0, firing: true });
  check("turret destroyed by shells", st.targets.length === 0, `destroyed=${st.destroyed}`);
  const st2 = createBattle(map);
  run(st2, 3, { ix: -1, iy: 0, firing: false });
  check("tank cannot drive through turret", st2.tank.x >= 10.22 - 0.01, `x=${st2.tank.x.toFixed(2)}`);
}

// 6. Поворот корпуса: выстрел только после выравнивания, пуля по корпусу
{
  const st = createBattle(makeMap(0));
  // сразу жмём вправо+огонь: пока корпус поворачивается, выстрела нет
  let earlyShots = 0;
  for (let i = 0; i < 5; i++) if (stepBattle(st, tiles, { ix: 1, iy: 0, firing: true }, DT)) earlyShots++;
  check("no shot while hull turning", earlyShots === 0 && st.tank.angle > 0 && st.tank.angle < 90, `angle=${st.tank.angle}`);
  run(st, 0.3, { ix: 1, iy: 0, firing: true });
  const brickHp = st.hpMap.get("objects:18:12");
  check("shot after alignment, bullet flies right",
    (st.bullets.length > 0 && (st.bullets[0]?.vx ?? 0) > 0) || (brickHp !== undefined && brickHp < 3),
    `bullets=${st.bullets.length} brickHp=${brickHp}`);
}

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
