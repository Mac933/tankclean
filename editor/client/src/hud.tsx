// Редактор игрового интерфейса (HUD): джойстик, огонь, оружие,
// панель справа сверху и пауза. Настройки хранятся в localStorage,
// превью рисуется поверх карты, элементы таскаются пальцем.
// Та же раскладка применяется в бое («В бой»): джойстик, огонь,
// пауза и панель стоят там, где их поставил Maks. Кнопки оружия —
// пока только превью для будущей игры (в тесте боя оружия нет).
import { useRef, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { SmoothSlider } from "./slider";

export type HudId = "joystick" | "fire" | "weapons" | "panel" | "pause";
export interface HudElement {
  /** Центр элемента, % ширины/высоты экрана. */
  x: number; y: number;
  /** Размер, % от базового. */
  size: number;
  /** Непрозрачность, %. */
  opacity: number;
  visible: boolean;
}
export type HudConfig = Record<HudId, HudElement>;

export const HUD_LABELS: Record<HudId, string> = {
  joystick: "🕹 Джойстик",
  fire: "🔥 Кнопка огня",
  weapons: "🚀 Кнопки оружия",
  panel: "📊 Панель справа сверху",
  pause: "⏸ Пауза",
};
export const HUD_IDS = Object.keys(HUD_LABELS) as HudId[];

// Базовые размеры в px на экране телефона в альбомной ориентации.
const BASE: Record<HudId, { w: number; h: number }> = {
  joystick: { w: 132, h: 132 },
  fire: { w: 104, h: 104 },
  weapons: { w: 58, h: 196 },
  panel: { w: 118, h: 92 },
  pause: { w: 54, h: 54 },
};

// Раскладка по умолчанию: джойстик слева внизу полупрозрачный,
// огонь крупный справа под большим пальцем, оружие колонкой у
// правого края, панель компактно справа сверху, пауза сверху по
// центру и неяркая — карта в центре ничем не перекрыта.
export const HUD_DEFAULT: HudConfig = {
  joystick: { x: 12, y: 76, size: 100, opacity: 55, visible: true },
  fire: { x: 84, y: 74, size: 115, opacity: 88, visible: true },
  weapons: { x: 94.5, y: 62, size: 85, opacity: 75, visible: true },
  panel: { x: 89.5, y: 13, size: 90, opacity: 82, visible: true },
  pause: { x: 50, y: 9, size: 95, opacity: 60, visible: true },
};

export const HUD_PRESETS: { id: string; label: string; hint: string; config: HudConfig }[] = [
  { id: "classic", label: "🎮 Классика", hint: "джойстик слева, огонь крупный справа", config: HUD_DEFAULT },
  {
    id: "compact", label: "🪶 Компакт", hint: "всё меньше и прозрачнее, карта открыта",
    config: {
      joystick: { x: 11, y: 80, size: 78, opacity: 40, visible: true },
      fire: { x: 88, y: 78, size: 85, opacity: 65, visible: true },
      weapons: { x: 95, y: 58, size: 68, opacity: 55, visible: true },
      panel: { x: 91, y: 11, size: 72, opacity: 65, visible: true },
      pause: { x: 50, y: 7, size: 75, opacity: 45, visible: true },
    },
  },
  {
    id: "big", label: "🦍 Крупные кнопки", hint: "максимум под пальцы",
    config: {
      joystick: { x: 15, y: 72, size: 125, opacity: 65, visible: true },
      fire: { x: 82, y: 70, size: 145, opacity: 95, visible: true },
      weapons: { x: 94, y: 58, size: 105, opacity: 85, visible: true },
      panel: { x: 89, y: 15, size: 105, opacity: 90, visible: true },
      pause: { x: 50, y: 10, size: 115, opacity: 75, visible: true },
    },
  },
  {
    id: "lefty", label: "🤚 Левша", hint: "зеркально: джойстик справа, огонь слева",
    config: {
      joystick: { x: 88, y: 76, size: 100, opacity: 55, visible: true },
      fire: { x: 16, y: 74, size: 115, opacity: 88, visible: true },
      weapons: { x: 5.5, y: 62, size: 85, opacity: 75, visible: true },
      panel: { x: 10.5, y: 13, size: 90, opacity: 82, visible: true },
      pause: { x: 50, y: 9, size: 95, opacity: 60, visible: true },
    },
  },
  {
    id: "minimal", label: "🌿 Минимум", hint: "только джойстик, огонь и пауза",
    config: {
      joystick: { x: 12, y: 76, size: 95, opacity: 45, visible: true },
      fire: { x: 87, y: 76, size: 110, opacity: 80, visible: true },
      weapons: { x: 94.5, y: 62, size: 85, opacity: 75, visible: false },
      panel: { x: 89.5, y: 13, size: 90, opacity: 82, visible: false },
      pause: { x: 50, y: 9, size: 85, opacity: 50, visible: true },
    },
  },
];

const STORAGE_KEY = "redaktor-hud-v1";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function clampHudElement(el: HudElement): HudElement {
  return {
    x: clamp(Number.isFinite(el.x) ? el.x : 50, 2, 98),
    y: clamp(Number.isFinite(el.y) ? el.y : 50, 3, 97),
    size: clamp(Number.isFinite(el.size) ? el.size : 100, 40, 180),
    opacity: clamp(Number.isFinite(el.opacity) ? el.opacity : 80, 15, 100),
    visible: el.visible !== false,
  };
}

export function loadHud(): HudConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(HUD_DEFAULT);
    const parsed = JSON.parse(raw) as Partial<Record<HudId, Partial<HudElement>>>;
    const out = structuredClone(HUD_DEFAULT);
    for (const id of HUD_IDS) {
      if (parsed[id]) out[id] = clampHudElement({ ...out[id], ...parsed[id] });
    }
    return out;
  } catch {
    return structuredClone(HUD_DEFAULT);
  }
}

export function saveHud(config: HudConfig) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch { /* переполнено — молча */ }
}

/** Пиксельный размер элемента в контейнере w×h (превью или бой). */
export function hudPx(id: HudId, el: HudElement, containerH: number, containerW?: number) {
  // База рассчитана на телефон лёжа (~420px высоты). В портрете
  // высота большая, а ширина маленькая — там масштаб задаёт ширина,
  // иначе панель и джойстик уезжают за края.
  const effH = containerW ? Math.min(containerH, containerW * 0.66) : containerH;
  const k = clamp(effH / 420, 0.5, 1.15) * (el.size / 100);
  return { w: BASE[id].w * k, h: BASE[id].h * k, k };
}

function elementStyle(id: HudId, el: HudElement, containerH: number, containerW?: number): CSSProperties {
  const { w, h } = hudPx(id, el, containerH, containerW);
  return {
    position: "absolute",
    left: `${el.x}%`, top: `${el.y}%`,
    width: w, height: h,
    transform: "translate(-50%, -50%)",
    opacity: el.opacity / 100,
  };
}

/** Внешний вид элемента; в бое джойстик/огонь/пауза получают свои обработчики снаружи. */
export function HudVisual({ id, destroyed = 0, knob = { x: 0, y: 0 }, paused = false }: {
  id: HudId; destroyed?: number; knob?: { x: number; y: number }; paused?: boolean;
}) {
  if (id === "joystick") {
    return (
      <div className="grid h-full w-full place-items-center rounded-full border-2 border-white/35 bg-black/40 shadow-lg">
        <div
          className="rounded-full bg-[#7a8c3f]/90 shadow-lg"
          style={{ width: "44%", height: "44%", transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>
    );
  }
  if (id === "fire") {
    return (
      <div className="grid h-full w-full place-items-center rounded-full border-2 border-white/35 bg-[#c8452c]/90 shadow-lg">
        <div className="text-center font-black leading-none text-white">
          <div style={{ fontSize: "1.5em" }}>🔥</div>
          <div className="mt-0.5 text-[0.72em] tracking-wide">ОГОНЬ</div>
        </div>
      </div>
    );
  }
  if (id === "weapons") {
    const btns: [string, string][] = [["🚀", "0"], ["💣", "0"], ["🔧", "0"]];
    return (
      <div className="flex h-full w-full flex-col items-center justify-between">
        {btns.map(([icon, count]) => (
          <div key={icon} className="relative grid place-items-center rounded-full border-2 border-white/35 bg-black/45 shadow"
            style={{ width: "92%", aspectRatio: "1" }}>
            <span style={{ fontSize: "1.15em" }}>{icon}</span>
            <span className="absolute bottom-[6%] left-[12%] text-[0.62em] font-bold text-white">{count}</span>
          </div>
        ))}
      </div>
    );
  }
  if (id === "panel") {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-[0.18em] rounded-lg bg-black/70 px-[0.55em] font-bold text-white shadow-lg">
        <div className="flex items-center justify-between"><span className="text-[#8fce3a]">▰▰▰▰▰</span><span>❤</span></div>
        <div className="flex items-center justify-between"><span>💥</span><span>{destroyed}</span></div>
        <div className="flex items-center justify-between"><span>⭐</span><span>0</span></div>
        <div className="flex items-center justify-between"><span>🪙</span><span>100</span></div>
      </div>
    );
  }
  return (
    <div className="grid h-full w-full place-items-center rounded-xl border border-white/30 bg-black/45 font-black text-white shadow">
      <span style={{ fontSize: "1.25em" }}>{paused ? "▶" : "⏸"}</span>
    </div>
  );
}

/**
 * Превью интерфейса поверх карты: элементы таскаются пальцем/мышью,
 * выбранный подсвечен. Контейнер — родитель с position:relative.
 */
export function HudPreview({ config, selected, onSelect, onChange, containerH, containerW }: {
  config: HudConfig;
  selected: HudId;
  onSelect: (id: HudId) => void;
  onChange: (config: HudConfig) => void;
  containerH: number;
  containerW: number;
}) {
  const drag = useRef<{ id: HudId; pointerId: number; dx: number; dy: number } | null>(null);

  const down = (id: HudId) => (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(id);
    const parent = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const el = config[id];
    drag.current = {
      id, pointerId: e.pointerId,
      dx: e.clientX - (parent.left + (el.x / 100) * parent.width),
      dy: e.clientY - (parent.top + (el.y / 100) * parent.height),
    };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* уже отпущен */ }
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const parent = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    if (parent.width === 0 || parent.height === 0) return;
    const px = hudPx(d.id, config[d.id], parent.height, parent.width);
    const halfX = (px.w / 2 / parent.width) * 100;
    const halfY = (px.h / 2 / parent.height) * 100;
    const x = clamp(((e.clientX - d.dx - parent.left) / parent.width) * 100, halfX, 100 - halfX);
    const y = clamp(((e.clientY - d.dy - parent.top) / parent.height) * 100, halfY, 100 - halfY);
    onChange({ ...config, [d.id]: clampHudElement({ ...config[d.id], x, y }) });
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === e.pointerId) drag.current = null;
  };

  return (
    <div className="absolute inset-0 z-20" aria-label="Превью игрового интерфейса поверх карты">
      {HUD_IDS.filter((id) => config[id].visible).map((id) => {
        const el = config[id];
        const isSel = id === selected;
        return (
          <div
            key={id}
            role="button"
            tabIndex={0}
            aria-label={`${HUD_LABELS[id]}: перетащи пальцем, чтобы переместить`}
            className="touch-none select-none"
            style={{
              ...elementStyle(id, el, containerH, containerW),
              fontSize: Math.max(11, hudPx(id, el, containerH, containerW).w * 0.16),
              cursor: "grab",
              outline: isSel ? "2px dashed #e0a32e" : undefined,
              outlineOffset: 3,
              borderRadius: id === "panel" || id === "pause" ? 12 : 999,
            }}
            onPointerDown={down(id)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 5 : 1;
              const d = e.key === "ArrowLeft" ? { x: -step, y: 0 }
                : e.key === "ArrowRight" ? { x: step, y: 0 }
                : e.key === "ArrowUp" ? { x: 0, y: -step }
                : e.key === "ArrowDown" ? { x: 0, y: step } : null;
              if (d) {
                e.preventDefault();
                onSelect(id);
                onChange({ ...config, [id]: clampHudElement({ ...el, x: el.x + d.x, y: el.y + d.y }) });
              }
            }}
          >
            <HudVisual id={id} />
            {isSel && (
              <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#e0a32e] px-1.5 py-0.5 text-[11px] font-black text-black">
                {HUD_LABELS[id]}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Slider({ label, value, min, max, unit, onChange }: {
  label: string; value: number; min: number; max: number; unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="block text-sm">
      <span className="flex justify-between"><span>{label}</span><b>{Math.round(value)}{unit}</b></span>
      <SmoothSlider label={label} min={min} max={max} step={0.5} value={value} onChange={onChange} />
    </div>
  );
}

/** Панель раздела «Интерфейс»: пресеты, выбор элемента, ползунки, сброс. */
export function HudTab({ config, selected, onSelect, onChange, onNotice }: {
  config: HudConfig;
  selected: HudId;
  onSelect: (id: HudId) => void;
  onChange: (config: HudConfig) => void;
  onNotice: (msg: string) => void;
}) {
  const el = config[selected];
  const patch = (p: Partial<HudElement>) =>
    onChange({ ...config, [selected]: clampHudElement({ ...el, ...p }) });

  const download = () => {
    const blob = new Blob([JSON.stringify({ hud: config }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "interface.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotice("Настройки интерфейса скачаны (interface.json)");
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-[#a9ad97]">
        Таскай элементы пальцем прямо по карте. Настройки сохраняются сами и
        применяются в бое «⚔ В бой» (джойстик, огонь, пауза, панель).
        Кнопки оружия — превью для будущей игры.
      </p>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-2 font-bold">🎛 Пресеты</div>
        <div className="grid grid-cols-2 gap-2">
          {HUD_PRESETS.map((p) => (
            <button key={p.id} type="button"
              onClick={() => { onChange(structuredClone(p.config)); onNotice(`Пресет «${p.label.replace(/^\S+\s/, "")}» применён`); }}
              aria-label={`Пресет интерфейса: ${p.label}. ${p.hint}`}
              className="min-h-11 rounded-lg bg-[#2a2f22] px-2 py-1.5 text-left font-semibold">
              {p.label}
              <span className="block text-[11px] font-normal leading-tight text-[#a9ad97]">{p.hint}</span>
            </button>
          ))}
          <button type="button"
            onClick={() => { onChange(structuredClone(HUD_DEFAULT)); onNotice("Интерфейс сброшен к классике"); }}
            aria-label="Сбросить интерфейс к настройкам по умолчанию"
            className="min-h-11 rounded-lg bg-[#5a2d24] px-2 py-1.5 text-left font-bold text-white">
            ↺ Сброс
            <span className="block text-[11px] font-normal leading-tight opacity-80">вернуть раскладку по умолчанию</span>
          </button>
        </div>
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-2 font-bold">🧩 Элемент</div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Элемент интерфейса">
          {HUD_IDS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={selected === id}
              onClick={() => onSelect(id)}
              className={`min-h-11 rounded-lg px-2 text-left text-sm font-semibold ${selected === id ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"} ${config[id].visible ? "" : "opacity-50"}`}>
              {HUD_LABELS[id]}{config[id].visible ? "" : " · скрыт"}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-1">
          <div className="font-bold">{HUD_LABELS[selected]}</div>
          <Slider label="Размер элемента" value={el.size} min={40} max={180} unit="%" onChange={(v) => patch({ size: v })} />
          <Slider label="Непрозрачность" value={el.opacity} min={15} max={100} unit="%" onChange={(v) => patch({ opacity: v })} />
          <Slider label="Позиция слева направо" value={el.x} min={2} max={98} unit="%" onChange={(v) => patch({ x: v })} />
          <Slider label="Позиция сверху вниз" value={el.y} min={3} max={97} unit="%" onChange={(v) => patch({ y: v })} />
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={el.visible} onChange={(e) => patch({ visible: e.target.checked })} className="h-5 w-5" />
            Показывать на экране
          </label>
          <button type="button"
            onClick={() => { patch({ ...HUD_DEFAULT[selected] }); onNotice(`${HUD_LABELS[selected]} — на месте по умолчанию`); }}
            aria-label={`Вернуть ${HUD_LABELS[selected]} на место по умолчанию`}
            className="min-h-11 w-full rounded-lg bg-[#2a2f22] px-3 font-semibold">
            ↺ Этот элемент — по умолчанию
          </button>
        </div>
      </section>

      <button type="button" onClick={download}
        aria-label="Скачать настройки интерфейса JSON"
        className="min-h-11 w-full rounded-lg bg-[#2a2f22] px-3 font-semibold">
        ⬇ Скачать настройки интерфейса (JSON)
      </button>
      <p className="text-xs leading-relaxed text-[#a9ad97]">
        Совет: джойстик и огонь лучше держать полупрозрачными — под пальцами
        видна карта. Пауза сверху по центру не спорит с панелью справа.
      </p>
    </div>
  );
}
