// «В бой» — примитивный тест первой карты: только наш танк.
// Танк ездит (джойстик / WASD / стрелки) и стреляет (кнопка ОГОНЬ /
// пробел) туда, куда смотрит. Стены получают урон по HP тайла
// (камень 5, кирпич 3) и разрушаются; ежи и монолитный люк снаряд
// останавливают и не разрушаются; бетон/металл обычным снарядом не
// берётся (как в TankzorsPro — только ракетой, которой тут пока нет).
// Турели и враги с карты стоят на месте как часть карты: не ездят,
// не стреляют, но снаряд их останавливает и ломает по HP.
// Больше ничего: ни оружия на выбор, ни бонусов, ни ИИ. Сначала
// проверяем, что танк ездит по тайлам, стреляет точно и не двоится.
// Сама логика — в battle.ts (её гоняет tools/test_battle.ts), здесь
// только ввод, цикл и отрисовка.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MapData, Tile } from "./model";
import { tileForSlug } from "./autotile";
import { createBattle, stepBattle } from "./battle";
import { drawCell, drawGrassBackdrop, drawGroundCell, drawHpBar, drawTurret, fillGrassCloth, type Images } from "./render";
import tankSkinUrl from "./assets/tank_skin1.png";
import tankSilverUrl from "./assets/tank_silver.png";
import tankGreenUrl from "./assets/tank_green.png";
import { HudVisual, hudPx, type HudConfig, type HudId } from "./hud";

const STEP = 1 / 60; // fixed 60 Hz logic, render every frame

// Tank skin choice in the test: the old 16-frame skin, or Maks's
// silver / green tanks (white background cut to transparency,
// barrel pointing right, pivot at the sprite centre — drawn rotated
// to the hull angle). Persisted, switchable mid-battle.
type TankSkin = "classic" | "silver" | "green";
const SKINS: { id: TankSkin; label: string }[] = [
  { id: "classic", label: "Прежний" },
  { id: "silver", label: "Серебристый" },
  { id: "green", label: "Зелёный" },
];

export function BattleMode({ map, tilesBySlug, images, hud, onExit }: {
  map: MapData;
  tilesBySlug: Map<string, Tile>;
  images: Images;
  hud: HudConfig;
  onExit: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [destroyed, setDestroyed] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const setPausedBoth = (v: boolean) => { pausedRef.current = v; setPaused(v); };
  const [wrapSize, setWrapSize] = useState({ w: 800, h: 420 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); setWrapSize({ w: Math.max(50, r.width), h: Math.max(50, r.height) }); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Позиция/размер/прозрачность элемента HUD из редактора интерфейса.
  const hudStyle = (id: HudId): CSSProperties => {
    const el = hud[id];
    const { w, h } = hudPx(id, el, wrapSize.h, wrapSize.w);
    return {
      position: "absolute", left: `${el.x}%`, top: `${el.y}%`,
      width: w, height: h, transform: "translate(-50%, -50%)",
      opacity: el.opacity / 100,
      fontSize: Math.max(11, w * 0.16),
    };
  };
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [restartTick, setRestartTick] = useState(0);
  const [skin, setSkin] = useState<TankSkin>(() => {
    const v = localStorage.getItem("redaktor-tank-skin");
    return v === "classic" || v === "green" ? v : "silver";
  });
  // The draw loop reads the skin through a ref so switching skins
  // never restarts the battle.
  const skinRef = useRef(skin);
  skinRef.current = skin;
  const input = useRef({ x: 0, y: 0, fire: false });
  // A quick tap on ОГОНЬ / space queues one shot even if the finger
  // lifts before the next logic step; holding keeps firing.
  const fireQueued = useRef(false);
  const firePointer = useRef(false);
  // A short tap on an arrow/WASD nudges the tank for a moment instead
  // of being lost between logic steps; holding drives as usual.
  const dirLatch = useRef({ x: 0, y: 0, until: 0 });
  const keys = useRef<Set<string>>(new Set());
  // Input handlers also run one logic tick (shared clock/accumulator,
  // so no extra logic time): a tap fires/moves immediately even if
  // the webview throttles requestAnimationFrame between frames.
  const tickRef = useRef<(() => void) | null>(null);
  const pickSkin = (s: TankSkin) => {
    setSkin(s);
    localStorage.setItem("redaktor-tank-skin", s);
    tickRef.current?.();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const st = createBattle(map);
    const W = st.width, H = st.height;
    let lastDestroyed = 0;
    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const step = (dt: number) => {
      let ix = input.current.x, iy = input.current.y;
      const k = keys.current;
      if (k.has("a") || k.has("arrowleft")) ix -= 1;
      if (k.has("d") || k.has("arrowright")) ix += 1;
      if (k.has("w") || k.has("arrowup")) iy -= 1;
      if (k.has("s") || k.has("arrowdown")) iy += 1;
      if (ix === 0 && iy === 0 && performance.now() < dirLatch.current.until) {
        ix = dirLatch.current.x; iy = dirLatch.current.y;
      }
      const firing = input.current.fire || fireQueued.current || k.has(" ") || k.has("f");
      if (stepBattle(st, tilesBySlug, { ix, iy, firing }, dt)) {
        fireQueued.current = false;
      }
      if (st.destroyed !== lastDestroyed) {
        lastDestroyed = st.destroyed;
        setDestroyed(st.destroyed);
      }
    };

    const draw = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // backdrop after camera is known below
      const tank = st.tank;
      const cell = Math.max(30, Math.min(76, Math.min(rect.width / 13, rect.height / 9)));
      const camX = Math.max(0, Math.min(Math.max(0, W * cell - rect.width), tank.x * cell - rect.width / 2));
      const camY = Math.max(0, Math.min(Math.max(0, H * cell - rect.height), tank.y * cell - rect.height / 2));
      const ox = W * cell < rect.width ? (rect.width - W * cell) / 2 : -camX;
      const oy = H * cell < rect.height ? (rect.height - H * cell) / 2 : -camY;
      drawGrassBackdrop(ctx, images, ox, oy, rect.width, rect.height, cell);
      const x0 = Math.max(0, Math.floor(-ox / cell)), x1 = Math.min(W - 1, Math.ceil((rect.width - ox) / cell));
      const y0 = Math.max(0, Math.floor(-oy / cell)), y1 = Math.min(H - 1, Math.ceil((rect.height - oy) / cell));
      // Grass as one cloth over the whole map (no tile seams at any
      // camera zoom), then ground contents, then objects — nothing
      // is drawn twice. A custom grass picture stays per-cell.
      const clothDrawn = !tilesBySlug.get("grass")?.imageUrl;
      if (clothDrawn) fillGrassCloth(ctx, images, ox, oy, W * cell, H * cell, cell, ox, oy);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        drawGroundCell(ctx, st.ground[y * W + x] ?? null, ox + x * cell, oy + y * cell, cell, tilesBySlug, images, x, y, clothDrawn);
      }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const o = st.objects[y * W + x];
        if (o) drawCell(ctx, o, ox + x * cell, oy + y * cell, cell, tilesBySlug, images, x, y);
        for (const layer of ["objects", "ground"] as const) {
          const hp = st.hpMap.get(`${layer}:${x}:${y}`);
          const cellObj = layer === "objects" ? o : st.ground[y * W + x];
          if (hp !== undefined && cellObj) {
            const t = tileForSlug(cellObj.t, tilesBySlug);
            const frac = t ? 1 - hp / Math.max(1, t.hp) : 0.5;
            ctx.save();
            ctx.strokeStyle = `rgba(20,16,10,${0.35 + frac * 0.5})`;
            ctx.lineWidth = Math.max(1, cell / 28);
            const px = ox + x * cell, py = oy + y * cell;
            ctx.beginPath();
            ctx.moveTo(px + cell * 0.15, py + cell * 0.1); ctx.lineTo(px + cell * 0.45, py + cell * 0.45); ctx.lineTo(px + cell * 0.3, py + cell * 0.8);
            ctx.moveTo(px + cell * 0.85, py + cell * 0.2); ctx.lineTo(px + cell * 0.55, py + cell * 0.55); ctx.lineTo(px + cell * 0.75, py + cell * 0.9);
            if (frac > 0.5) { ctx.moveTo(px + cell * 0.1, py + cell * 0.6); ctx.lineTo(px + cell * 0.9, py + cell * 0.4); }
            ctx.stroke();
            ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(px + 3, py + 3, cell - 6, 5);
            ctx.fillStyle = "#e0a32e"; ctx.fillRect(px + 3, py + 3, (cell - 6) * (1 - frac), 5);
            ctx.restore();
          }
        }
      }
      for (const f of st.targets) {
        const px = ox + f.x * cell, py = oy + f.y * cell;
        if (f.kind === "turret") {
          drawTurret(ctx, px, py, cell, f.angle, tilesBySlug, images);
          drawHpBar(ctx, px, py, cell, f.hp / f.maxHp);
        } else {
          ctx.save();
          ctx.translate(px, py); ctx.rotate((f.angle * Math.PI) / 180);
          drawCell(ctx, { t: "tank_2", rot: 0, flip: false }, -cell / 2, -cell / 2, cell, tilesBySlug, images);
          ctx.restore();
          if (f.hp < f.maxHp) {
            ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(px - cell * 0.4, py - cell * 0.62, cell * 0.8, 5);
            ctx.fillStyle = "#c8452c"; ctx.fillRect(px - cell * 0.4, py - cell * 0.62, cell * 0.8 * (f.hp / f.maxHp), 5);
          }
        }
      }
      // our tank, once, from Maks's 16-frame skin (frame 0 = down, clockwise);
      // a soft glow underneath so the dark tank reads on the dark hatch
      const px = ox + tank.x * cell, py = oy + tank.y * cell;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(px, py, cell * 0.58, cell * 0.58, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,215,106,0.28)";
      ctx.fill();
      ctx.restore();
      const skinImg = skinRef.current === "silver" ? images.tankSilver
        : skinRef.current === "green" ? images.tankGreen : null;
      if (skinImg) {
        // Silver/green sprite: barrel points right in the picture,
        // pivot at its centre; hull spans ~0.82 cell at 1.4 cells.
        const size = cell * 1.4;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(((tank.angle - 90) * Math.PI) / 180);
        ctx.drawImage(skinImg, -size / 2, -size / 2, size, size);
        ctx.restore();
      } else if (images.tank) {
        const frame = ((Math.round((tank.angle + 180) / 22.5) % 16) + 16) % 16;
        const size = cell * 1.05;
        ctx.drawImage(images.tank, frame * 96 + 1, 1, 94, 94, px - size / 2, py - size / 2, size, size);
      } else {
        ctx.save(); ctx.translate(px, py); ctx.rotate((tank.angle * Math.PI) / 180);
        ctx.fillStyle = "#5c6e35"; ctx.fillRect(-cell * 0.3, -cell * 0.38, cell * 0.6, cell * 0.76);
        ctx.fillStyle = "#2c2f2a"; ctx.fillRect(-3, -cell * 0.65, 6, cell * 0.35);
        ctx.restore();
      }
      for (const b of st.bullets) {
        ctx.beginPath();
        ctx.arc(ox + b.x * cell, oy + b.y * cell, Math.max(2.5, cell * 0.07), 0, Math.PI * 2);
        ctx.fillStyle = "#ffd76a";
        ctx.fill();
      }
      for (const p of st.particles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.color;
        ctx.fillRect(ox + p.x * cell - 2, oy + p.y * cell - 2, 4, 4);
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (pausedRef.current) { last = now; acc = 0; draw(); return; }
      acc += Math.min(0.25, (now - last) / 1000);
      last = now;
      let steps = 0;
      while (acc >= STEP && steps < 5) { step(STEP); acc -= STEP; steps++; }
      if (steps === 5) acc = 0;
      draw();
    };
    const frame = (now: number) => {
      tick(now);
      raf = requestAnimationFrame(frame);
    };
    tickRef.current = () => tick(performance.now());
    tick(performance.now());
    raf = requestAnimationFrame(frame);
    // Fallback driver: some webviews throttle requestAnimationFrame
    // (background tab, headless), which would freeze the tank. The
    // interval shares the same clock/accumulator, so when rAF runs
    // normally it adds no extra logic time.
    const timer = window.setInterval(() => tick(performance.now()), 100);
    return () => { cancelAnimationFrame(raf); window.clearInterval(timer); tickRef.current = null; };
    // restartTick re-creates the battle from the untouched map copy;
    // map/tiles/images are read once on purpose so a background refetch
    // never resets the fight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartTick]);

  useEffect(() => {
    // e.code, not e.key: WASD must work on a Russian layout too
    // (physical W/A/S/D produce ц/ф/ы/в), and Space is " " or "Space"
    // depending on the browser.
    const norm = (e: KeyboardEvent) =>
      e.code === "Space" ? " "
        : e.code.startsWith("Key") ? e.code.slice(3).toLowerCase()
        : e.key.toLowerCase();
    const down = (e: KeyboardEvent) => {
      const key = norm(e);
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) e.preventDefault();
      if (key === "escape") onExit();
      if (key === "p" && !e.repeat) setPausedBoth(!pausedRef.current);
      if ((key === " " || key === "f") && !e.repeat) fireQueued.current = true;
      const latch =
        key === "a" || key === "arrowleft" ? { x: -1, y: 0 }
        : key === "d" || key === "arrowright" ? { x: 1, y: 0 }
        : key === "w" || key === "arrowup" ? { x: 0, y: -1 }
        : key === "s" || key === "arrowdown" ? { x: 0, y: 1 }
        : null;
      if (latch) dirLatch.current = { ...latch, until: performance.now() + 100 };
      keys.current.add(key);
      tickRef.current?.();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(norm(e));
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [onExit]);

  const joyRef = useRef<HTMLDivElement>(null);
  const joyPointer = useRef<number | null>(null);
  const joyMove = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = (clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    input.current.x = dx; input.current.y = dy;
    const travel = hudPx("joystick", hud.joystick, wrapSize.h, wrapSize.w).w * 0.27;
    setKnob({ x: dx * travel, y: dy * travel });
    tickRef.current?.();
  };
  const joyEnd = () => { joyPointer.current = null; input.current.x = 0; input.current.y = 0; setKnob({ x: 0, y: 0 }); };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#101208] text-[#e8ead9]">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-safe pb-2">
        <button type="button" onClick={onExit} className="min-h-11 rounded-lg bg-[#2a2f22] px-4 font-semibold" aria-label="Выйти из боя в редактор">
          ← Редактор
        </button>
        <button
          type="button"
          className="min-h-11 rounded-lg bg-[#2a2f22] px-4 font-semibold"
          aria-label="Заново"
          onClick={() => { setDestroyed(0); input.current = { x: 0, y: 0, fire: false }; fireQueued.current = false; firePointer.current = false; dirLatch.current.until = 0; keys.current.clear(); setKnob({ x: 0, y: 0 }); setRestartTick((v) => v + 1); }}
        >
          ↻ Заново
        </button>
        <div className="ml-auto text-sm font-semibold" role="status" aria-label={`Разрушено объектов: ${destroyed}`}>
          💥 Разрушено: {destroyed}
        </div>
      </div>
      <div className="flex items-stretch gap-2 px-3 pb-2" role="group" aria-label="Скин танка">
        <span className="flex shrink-0 items-center text-sm font-semibold text-white/70">Скин:</span>
        {SKINS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={skin === s.id}
            aria-label={`Скин танка: ${s.label}`}
            onClick={() => pickSkin(s.id)}
            className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-sm font-semibold ${
              skin === s.id ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22] text-[#e8ead9]"
            }`}
          >
            {s.id === "classic" ? (
              // old skin sheet: 16 frames, frame 12 faces right
              <span className="relative h-9 w-9 shrink-0 overflow-hidden" aria-hidden="true">
                <img src={tankSkinUrl} alt="" className="absolute top-0 h-9 max-w-none" style={{ width: 36 * 16, left: -36 * 12 }} />
              </span>
            ) : (
              <img
                src={s.id === "silver" ? tankSilverUrl : tankGreenUrl}
                alt=""
                aria-hidden="true"
                className="h-9 w-14 shrink-0 object-cover"
              />
            )}
            {s.label}
          </button>
        ))}
      </div>
      <div ref={wrapRef} className="relative min-h-0 flex-1 touch-none select-none">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label="Бой: наш танк на первой карте" />
        {hud.joystick.visible && (
          <div
            ref={joyRef}
            role="application"
            aria-label="Джойстик движения танка"
            className="touch-none select-none"
            style={hudStyle("joystick")}
            onPointerDown={(e) => { joyPointer.current = e.pointerId; (e.target as HTMLElement).setPointerCapture(e.pointerId); joyMove(e.clientX, e.clientY); }}
            onPointerMove={(e) => { if (joyPointer.current === e.pointerId) joyMove(e.clientX, e.clientY); }}
            onPointerUp={joyEnd}
            onPointerCancel={joyEnd}
          >
            <HudVisual id="joystick" knob={knob} />
          </div>
        )}
        {hud.fire.visible && (
          <button
            type="button"
            aria-label="Огонь"
            className="touch-none select-none"
            style={hudStyle("fire")}
            onPointerDown={(e) => { e.preventDefault(); firePointer.current = true; input.current.fire = true; fireQueued.current = true; tickRef.current?.(); }}
            onClick={() => {
              if (firePointer.current) firePointer.current = false;
              else { fireQueued.current = true; tickRef.current?.(); }
            }}
            onPointerUp={() => { input.current.fire = false; }}
            onPointerLeave={() => { input.current.fire = false; }}
            onPointerCancel={() => { input.current.fire = false; }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <HudVisual id="fire" />
          </button>
        )}
        {hud.panel.visible && (
          <div className="pointer-events-none select-none" style={hudStyle("panel")} aria-label={`Панель: разрушено ${destroyed}`}>
            <HudVisual id="panel" destroyed={destroyed} />
          </div>
        )}
        {hud.pause.visible && (
          <button
            type="button"
            aria-label={paused ? "Продолжить бой" : "Пауза"}
            aria-pressed={paused}
            className="touch-none select-none"
            style={hudStyle("pause")}
            onClick={() => setPausedBoth(!pausedRef.current)}
          >
            <HudVisual id="pause" paused={paused} />
          </button>
        )}
        {paused && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/45">
            <div className="text-center">
              <div className="mb-3 text-3xl font-black text-white">⏸ Пауза</div>
              <button type="button" onClick={() => setPausedBoth(false)}
                className="min-h-12 rounded-lg bg-[#7a8c3f] px-6 text-lg font-black text-white" aria-label="Продолжить бой">
                ▶ Продолжить
              </button>
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-2 left-1/2 hidden -translate-x-1/2 text-xs text-white/60 md:block">
          WASD / стрелки — движение, пробел — огонь, Esc — выход
        </div>
      </div>
    </div>
  );
}
