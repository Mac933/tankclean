// Проверка пути щипка/панорамы редактора (bun tools/test_pinch.ts):
// математика превью-трансформа и шага щипка из render.ts, на которой
// стоит жест в App.tsx (движение пальцев = только CSS-трансформ,
// коммит вида один раз в конце жеста).
import { pinchView, previewTransform, type EditorView } from "../client/src/render";

let failures = 0;
function check(name: string, cond: boolean, extra = "") {
  if (cond) console.log(`PASS ${name}`);
  else { failures++; console.log(`FAIL ${name} ${extra}`); }
}
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

// Точка карты (wx,wy) на экране при виде v.
const screen = (v: EditorView, wx: number, wy: number) => ({ x: v.ox + wx * v.scale, y: v.oy + wy * v.scale });

// 1. Превью-трансформ: битмап, нарисованный при base, после
//    translate(tx,ty) scale(k) показывает карту ровно как вид current.
{
  const base: EditorView = { scale: 14, ox: 20, oy: 8 };
  const current: EditorView = { scale: 56, ox: -300, oy: -140 };
  const { k, tx, ty } = previewTransform(base, current);
  let ok = true;
  for (const [wx, wy] of [[0, 0], [12.5, 9.5], [24, 18], [3.25, 17.75]] as const) {
    const inBitmap = screen(base, wx, wy);
    const transformed = { x: tx + k * inBitmap.x, y: ty + k * inBitmap.y };
    const direct = screen(current, wx, wy);
    if (!near(transformed.x, direct.x) || !near(transformed.y, direct.y)) ok = false;
  }
  check("preview transform == direct draw at target view", ok);
}

// Симуляция жеста как в App: base фиксирован, current обновляется
// шагами pinchView, трансформ считается от base.
function simulatePinch(base: EditorView, steps: { dist: number; cx: number; cy: number }[]) {
  let current = base;
  let prev = steps[0]!;
  for (const s of steps.slice(1)) {
    current = pinchView(current, prev, s.dist, s.cx, s.cy);
    prev = s;
  }
  return current;
}

// 2. Щипок наружу: масштаб растёт пропорционально расстоянию пальцев,
//    точка карты под серединой пальцев не уезжает.
{
  const base: EditorView = { scale: 14, ox: 20, oy: 8 };
  const steps = [
    { dist: 80, cx: 195, cy: 90 },
    { dist: 120, cx: 197, cy: 91 },
    { dist: 200, cx: 200, cy: 95 },
    { dist: 320, cx: 205, cy: 100 },
  ];
  const end = simulatePinch(base, steps);
  check("pinch out scale x4", near(end.scale, 56, 1e-9), `scale=${end.scale}`);
  const wx = (steps[0]!.cx - base.ox) / base.scale;
  const wy = (steps[0]!.cy - base.oy) / base.scale;
  const under = screen(end, wx, wy);
  check("world point stays under midpoint", near(under.x, 205) && near(under.y, 100), JSON.stringify(under));
  const { k, tx, ty } = previewTransform(base, end);
  const inBitmap = screen(base, wx, wy);
  check("transformed bitmap point == midpoint", near(tx + k * inBitmap.x, 205) && near(ty + k * inBitmap.y, 100));
}

// 3. Щипок внутрь и пределы масштаба 8..160.
{
  const base: EditorView = { scale: 100, ox: 0, oy: 0 };
  const end = simulatePinch(base, [
    { dist: 300, cx: 100, cy: 100 },
    { dist: 15, cx: 100, cy: 100 },
  ]);
  check("pinch in clamps at 8", end.scale === 8, `scale=${end.scale}`);
  const end2 = simulatePinch(base, [
    { dist: 50, cx: 100, cy: 100 },
    { dist: 500, cx: 100, cy: 100 },
  ]);
  check("pinch out clamps at 160", end2.scale === 160, `scale=${end2.scale}`);
}

// 4. Повторный щипок после коммита: новый base = закоммиченный вид,
//    трансформ в начале жеста тождественный (нет прыжка).
{
  const first = simulatePinch({ scale: 14, ox: 20, oy: 8 }, [
    { dist: 80, cx: 195, cy: 90 },
    { dist: 240, cx: 195, cy: 90 },
  ]);
  const { k, tx, ty } = previewTransform(first, first);
  check("repeat pinch starts at identity transform", k === 1 && tx === 0 && ty === 0);
  const second = simulatePinch(first, [
    { dist: 100, cx: 150, cy: 80 },
    { dist: 150, cx: 150, cy: 80 },
  ]);
  check("repeat pinch zooms from committed view", near(second.scale, first.scale * 1.5));
}

// 5. Отмена жеста (pointercancel): коммитится текущий вид, карта
//    остаётся там, где её оставили пальцы, трансформ снимается —
//    экранная точка карты до и после коммита одна и та же.
{
  const base: EditorView = { scale: 14, ox: 20, oy: 8 };
  const mid = simulatePinch(base, [
    { dist: 80, cx: 195, cy: 90 },
    { dist: 160, cx: 210, cy: 95 },
  ]);
  const { k, tx, ty } = previewTransform(base, mid);
  const wx = 10, wy = 7;
  const inBitmap = screen(base, wx, wy);
  const during = { x: tx + k * inBitmap.x, y: ty + k * inBitmap.y };
  const afterCommit = screen(mid, wx, wy);
  check("cancel commit keeps map in place", near(during.x, afterCommit.x) && near(during.y, afterCommit.y));
}

// 6. Третий палец: после подъёма одного щипок перебазируется на
//    оставшуюся пару — первый шаг после перебазирования без прыжка
//    (dist/середина берутся от текущих позиций, шаг с тем же dist
//    и серединой вид не меняет).
{
  const v: EditorView = { scale: 42, ox: -120, oy: -60 };
  const rebased = { dist: 140, cx: 180, cy: 85 };
  const same = pinchView(v, rebased, rebased.dist, rebased.cx, rebased.cy);
  check("third-finger rebase is jump-free", near(same.scale, v.scale) && near(same.ox, v.ox) && near(same.oy, v.oy));
}

// 7. Панорама одним пальцем: вид сдвигается ровно на дельту пальца,
//    трансформ от base даёт тот же сдвиг битмапа.
{
  const base: EditorView = { scale: 28, ox: 10, oy: 5 };
  const panned: EditorView = { ...base, ox: base.ox - 63, oy: base.oy + 41 };
  const { k, tx, ty } = previewTransform(base, panned);
  check("pan transform is pure translation", k === 1 && tx === -63 && ty === 41);
}

if (failures > 0) {
  console.log(`${failures} FAILURES`);
  process.exit(1);
}
console.log("ALL PASS");
