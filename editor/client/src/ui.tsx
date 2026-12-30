// Интерфейс редактора: палитра тайлов, файлы, карты, настройки, диалог
// случайной карты. Мелкая правка панели/кнопки — только этот файл.
import { useEffect, useRef, useState } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { BUILTIN_ORDER, KIND_LABELS, type MapData, type Tile } from "./model";
import { isSandSlug, trackFamily } from "./autotile";
import { RANDOM_STYLES, type RandomStyle } from "./random";
import type { Layer } from "./tools";
import { SmoothSlider } from "./slider";
import { analyzeMap } from "./check";
import tilesAtlasUrl from "./assets/tiles_atlas.png";

const FIELDS = actionFields<typeof Actions>();

/** Правила боя важнее сырого HP в файле: бетон и ежи обычным снарядом не берутся. */
export function shellProof(tile: Tile): boolean {
  return tile.kind === "hedgehog" || tile.slug.startsWith("metal_block") || (tile.kind === "wall" && tile.hp >= 10);
}

export function TileThumb({ tile, size = 52 }: { tile: Tile; size?: number }) {
  if (tile.imageUrl) {
    return <img src={tile.imageUrl} alt={tile.name} width={size} height={size} className="rounded bg-[#4a5d2a] object-cover" style={{ width: size, height: size }} draggable={false} />;
  }
  const idx = tile.builtinKey ? BUILTIN_ORDER.indexOf(tile.builtinKey) : -1;
  if (idx >= 0) {
    return (
      <div
        role="img" aria-label={tile.name} className="shrink-0 rounded bg-[#4a5d2a]"
        style={{
          width: size, height: size,
          backgroundImage: `url(${tilesAtlasUrl})`,
          // Атлас 8×5 тайлов (896×560): 5-й ряд — варианты травы,
          // поэтому высота 500%, а не 400% (иначе превью нижнего ряда
          // тайлов показывало траву вместо колеи/танка).
          backgroundSize: "800% 500%",
          backgroundPosition: `${((idx % 8) / 7) * 100}% ${(Math.floor(idx / 8) / 4) * 100}%`,
        }}
      />
    );
  }
  return <div className="grid shrink-0 place-items-center rounded bg-[#5a2d24] text-lg" style={{ width: size, height: size }}>?</div>;
}

export function RandomDialog({ width, height, mapName, onClose, onGenerate }: {
  width: number; height: number; mapName: string;
  onClose: () => void;
  onGenerate: (style: RandomStyle, mode: "new" | "replace") => void;
}) {
  const [style, setStyle] = useState<RandomStyle>("meadow");
  const [confirmReplace, setConfirmReplace] = useState(false);
  return (
    <div className="fixed inset-0 z-[55] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Случайная карта">
      <div className="w-full max-w-md rounded-2xl bg-[#22261f] p-4 shadow-xl">
        <div className="mb-1 text-lg font-black">🎲 Случайная карта</div>
        <p className="mb-3 text-sm text-[#a9ad97]">
          Сгенерирую красивую проходимую карту {width}×{height} из твоих тайлов: дорога, колея, плиты,
          стены, ежи, турели, враги и бонус-молния. Каждый раз — новая.
        </p>
        <div className="mb-3 grid gap-2" role="radiogroup" aria-label="Стиль карты">
          {RANDOM_STYLES.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={style === s.id}
              onClick={() => { setStyle(s.id); setConfirmReplace(false); }}
              className={`min-h-11 rounded-lg px-3 py-2 text-left font-semibold ${style === s.id ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"}`}>
              {s.label} <span className="block text-xs font-normal opacity-80">{s.hint}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => onGenerate(style, "new")}
          className="mb-2 min-h-12 w-full rounded-lg bg-[#e0a32e] px-4 font-black text-black" aria-label="Сгенерировать новой картой">
          🎲 Сгенерировать новой картой
        </button>
        {confirmReplace ? (
          <button type="button" onClick={() => onGenerate(style, "replace")}
            className="mb-2 min-h-12 w-full rounded-lg bg-[#c8452c] px-4 font-black text-white" aria-label="Подтвердить замену текущей карты">
            Точно заменить «{mapName || "текущую карту"}»? (↩ Отмена вернёт)
          </button>
        ) : (
          <button type="button" onClick={() => setConfirmReplace(true)}
            className="mb-2 min-h-11 w-full rounded-lg bg-[#2a2f22] px-4 font-semibold" aria-label="Заменить текущую карту случайной">
            Заменить текущую карту…
          </button>
        )}
        <button type="button" onClick={onClose}
          className="min-h-11 w-full rounded-lg bg-[#2a2f22] px-4 font-semibold" aria-label="Отмена генерации">
          Отмена
        </button>
      </div>
    </div>
  );
}

export function TilesTab({ tiles, search, setSearch, selectedSlug, autoTurns, recentSlugs = [], onSelect, onEdit }: {
  tiles: Tile[]; search: string; setSearch: (v: string) => void;
  selectedSlug: string; autoTurns: boolean; recentSlugs?: string[];
  onSelect: (t: Tile) => void; onEdit: (t: Tile) => void;
}) {
  const [category, setCategory] = useState<"all" | "ground" | "walls" | "objects" | "decor">("all");
  const selected = tiles.find((t) => t.slug === selectedSlug);
  const visible = tiles.filter((t) => {
    if (category === "ground") return t.layer === "ground";
    if (category === "walls") return t.kind === "wall" || t.kind === "hedgehog";
    if (category === "objects") return t.layer === "objects" && t.kind !== "wall" && t.kind !== "hedgehog";
    if (category === "decor") return t.kind === "decor" || t.kind === "bonus";
    return true;
  });
  const recent = recentSlugs
    .map((slug) => tiles.find((t) => t.slug === slug))
    .filter((t): t is Tile => !!t)
    .slice(0, 6);
  const categories = [
    ["all", "Все"], ["ground", "🌱 Земля"], ["walls", "🧱 Стены"],
    ["objects", "🎯 Объекты"], ["decor", "✨ Декор"],
  ] as const;
  return (
    <div>
      <div className="relative mb-2">
        <input aria-label="Поиск тайла" placeholder="🔎 Поиск тайла…" value={search} onChange={(e) => setSearch(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-[#3a4033] bg-[#22261f] px-3 pr-11 outline-none focus:border-[#7a8c3f]" />
        {search && (
          <button type="button" aria-label="Очистить поиск тайла" onClick={() => setSearch("")}
            className="absolute right-1 top-1/2 grid min-h-9 min-w-9 -translate-y-1/2 place-items-center rounded-lg bg-[#2a2f22]">✕</button>
        )}
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Категории тайлов">
        {categories.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}
            className={`min-h-10 rounded-lg px-2.5 text-sm font-bold ${category === id ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"}`}>
            {label}
          </button>
        ))}
      </div>
      {recent.length > 0 && !search && category === "all" && (
        <div className="mb-2">
          <div className="mb-1 text-xs font-bold text-[#a9ad97]">Недавние</div>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((t) => (
              <button key={t.id} type="button" onClick={() => onSelect(t)} aria-label={`Недавний тайл ${t.name}`}
                className={`flex min-h-11 items-center gap-1.5 rounded-lg py-1 pl-1 pr-2 text-sm font-semibold ${t.slug === selectedSlug ? "bg-[#7a8c3f] text-white" : "bg-[#242922]"}`}>
                <TileThumb tile={t} size={32} />{t.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {selected && (
        <div className="mb-2 flex items-center gap-3 rounded-lg bg-[#2a2f22] p-2">
          <TileThumb tile={selected} size={44} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-bold">{selected.name}</div>
            <div className="text-[#a9ad97]">
              {KIND_LABELS[selected.kind] ?? selected.kind} · слой: {selected.layer === "ground" ? "земля" : "объекты"} ·{" "}
              {selected.passable ? "проходимый" : "⛔ непроходимый"}
              {shellProof(selected) ? " · 🛡 обычным снарядом не разрушается" : selected.destructible ? ` · 💥 HP ${selected.hp}` : ""}
              {trackFamily(selected.slug) ? (autoTurns ? " · лента: повороты, стыки и концы строятся сами по соседям" : " · лента: авто-повороты выключены, тайл ставится как выбран") : ""}
              {isSandSlug(selected.slug) ? (autoTurns
                ? (selected.slug === "sand_edge" ? " · в авто-режиме рисует песок с мягким краем; ручной край — при выключенном авто" : " · мягкий край к траве строится сам по соседям, ширина — ползунок «Растушёвка песка»")
                : " · авто-переходы выключены, тайл ставится вручную как выбран") : ""}
            </div>
          </div>
          <button type="button" onClick={() => onEdit(selected)} className="min-h-11 shrink-0 rounded-lg bg-[#3a4033] px-3 font-semibold" aria-label="Изменить свойства тайла">
            ✏ Свойства
          </button>
        </div>
      )}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-4">
        {visible.map((t) => (
          <button key={t.id} type="button" onClick={() => onSelect(t)} aria-pressed={t.slug === selectedSlug}
            aria-label={`Тайл ${t.name}`}
            className={`flex flex-col items-center gap-1 rounded-lg p-1.5 ${t.slug === selectedSlug ? "bg-[#7a8c3f] outline outline-2 outline-[#e0a32e]" : "bg-[#242922]"}`}>
            <TileThumb tile={t} size={52} />
            <span className="w-full text-center text-[11px] leading-tight">{t.name}</span>
            <span className="text-[10px] leading-none text-[#c9cdb4]">
              {!t.passable ? "⛔" : ""}{shellProof(t) ? " 🛡" : t.destructible ? ` 💥${t.hp}` : ""}
            </span>
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="py-6 text-center text-[#a9ad97]">В этой категории тайлов нет. Сбрось поиск или выбери «Все».</p>}
    </div>
  );
}

export function FilesTab({ tiles, selectedSlug, onSelect, onAdd, onSave, onDelete, onReplace, onRestore, busy }: {
  tiles: Tile[]; selectedSlug: string;
  onSelect: (t: Tile) => void;
  onAdd: (files: FileList | null) => void;
  onSave: (args: { id: number; name: string; layer: Layer; passable: boolean; destructible: boolean; hp: number; kind: string }) => void;
  onDelete: (id: number) => void;
  onReplace: (id: number, file: File | undefined) => void;
  onRestore: () => void;
  busy: boolean;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const editing = tiles.find((t) => t.id === editingId) ?? tiles.find((t) => t.slug === selectedSlug) ?? null;
  const [form, setForm] = useState<{ name: string; layer: Layer; passable: boolean; destructible: boolean; hp: number; kind: string } | null>(null);
  const formFor = useRef<number | null>(null);
  if (editing && formFor.current !== editing.id) {
    formFor.current = editing.id;
    setForm({ name: editing.name, layer: editing.layer === "ground" ? "ground" : "objects", passable: editing.passable, destructible: editing.destructible, hp: editing.hp, kind: editing.kind });
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <label className="grid min-h-11 flex-1 cursor-pointer place-items-center rounded-lg bg-[#7a8c3f] px-3 font-bold text-white">
          {busy ? "Загружаю…" : "➕ Добавить файлы тайлов"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden"
            aria-label="Добавить файлы тайлов"
            onChange={(e) => { onAdd(e.target.files); e.target.value = ""; }} />
        </label>
        <button type="button" onClick={onRestore} className="min-h-11 rounded-lg bg-[#2a2f22] px-3 font-semibold" aria-label="Восстановить встроенные тайлы">
          ↺ Встроенные
        </button>
      </div>
      <p className="text-xs text-[#a9ad97]">PNG/JPG, можно несколько сразу. Файлы сохраняются и не пропадут после перезагрузки.</p>

      {editing && form && (
        <form
          className="space-y-2 rounded-lg bg-[#242922] p-3"
          onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) onSave({ id: editing.id, ...form, name: form.name.trim() }); }}
        >
          <div className="flex items-center gap-3">
            <TileThumb tile={editing} size={48} />
            <div className="text-sm">
              <div className="font-bold">Редактировать файл</div>
              <div className="font-mono text-xs text-[#a9ad97]">{editing.slug}{editing.builtinKey ? " · встроенный" : " · свой файл"}</div>
            </div>
          </div>
          <label className="block text-sm">Название
            <input {...FIELDS.saveTile.name} aria-label="Название тайла" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 min-h-11 w-full rounded-lg border border-[#3a4033] bg-[#1d211a] px-3 outline-none" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm">Слой
              <select aria-label="Слой тайла" value={form.layer} onChange={(e) => setForm({ ...form, layer: e.target.value as Layer })}
                className="mt-1 min-h-11 w-full rounded-lg bg-[#1d211a] px-2">
                <option value="ground">🌱 Земля</option>
                <option value="objects">🧱 Объекты</option>
              </select>
            </label>
            <label className="block text-sm">Тип
              <select aria-label="Тип тайла" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}
                className="mt-1 min-h-11 w-full rounded-lg bg-[#1d211a] px-2">
                {Object.entries(KIND_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.passable} onChange={(e) => setForm({ ...form, passable: e.target.checked })} className="h-5 w-5" />
            Проходимый (танк может проехать)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.destructible} onChange={(e) => setForm({ ...form, destructible: e.target.checked })} className="h-5 w-5" />
            Разрушаемый снарядами
          </label>
          <label className="block text-sm">Прочность HP (попаданий до разрушения)
            <input {...FIELDS.saveTile.hp} aria-label="Прочность HP" value={form.hp}
              onChange={(e) => setForm({ ...form, hp: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
              className="mt-1 min-h-11 w-full rounded-lg border border-[#3a4033] bg-[#1d211a] px-3 outline-none" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="min-h-11 flex-1 rounded-lg bg-[#7a8c3f] px-3 font-bold text-white">💾 Сохранить</button>
            <label className="grid min-h-11 flex-1 cursor-pointer place-items-center rounded-lg bg-[#3a4033] px-3 font-semibold">
              🖼 Заменить картинку
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
                aria-label="Заменить картинку тайла"
                onChange={(e) => { onReplace(editing.id, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>
        </form>
      )}

      <ul className="space-y-1.5">
        {tiles.map((t) => (
          <li key={t.id} className={`flex items-center gap-2 rounded-lg p-1.5 ${t.slug === selectedSlug ? "bg-[#2f3a24]" : "bg-[#242922]"}`}>
            <button type="button" onClick={() => { onSelect(t); setEditingId(t.id); }} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={`Выбрать файл ${t.name}`}>
              <TileThumb tile={t} size={40} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{t.name}</span>
                <span className="block truncate font-mono text-[11px] text-[#a9ad97]">
                  {t.slug} · {KIND_LABELS[t.kind] ?? t.kind}{!t.passable ? " · ⛔" : ""}{t.destructible ? ` · HP ${t.hp}` : ""}
                </span>
              </span>
            </button>
            <button type="button" aria-label={`Редактировать ${t.name}`} onClick={() => { onSelect(t); setEditingId(t.id); }}
              className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">✏</button>
            {confirmDeleteId === t.id ? (
              <button type="button" aria-label={`Подтвердить удаление ${t.name}`}
                onClick={() => { onDelete(t.id); setConfirmDeleteId(null); if (editingId === t.id) setEditingId(null); }}
                className="min-h-11 rounded-lg bg-[#c8452c] px-2 text-sm font-bold text-white">Точно удалить?</button>
            ) : (
              <button type="button" aria-label={`Удалить ${t.name}`} onClick={() => setConfirmDeleteId(t.id)}
                className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">🗑</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MapsTab({ maps, selectedMapId, onOpen, onCreate, onDuplicate, onDelete, onExportJSON, onExportPNG, onImport }: {
  maps: { id: number; name: string; width: number; height: number; updatedAt: string }[];
  selectedMapId: number | null;
  onOpen: (id: number) => void;
  onCreate: (name: string, w: number, h: number) => void;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
  onExportJSON: () => void;
  onExportPNG: () => void;
  onImport: (file: File | undefined) => void;
}) {
  const [name, setName] = useState("Новая карта");
  const [w, setW] = useState(21);
  const [h, setH] = useState(14);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  return (
    <div className="space-y-3">
      <form className="space-y-2 rounded-lg bg-[#242922] p-3" onSubmit={(e) => { e.preventDefault(); onCreate(name.trim() || "Новая карта", w, h); }}>
        <div className="font-bold">➕ Новая карта</div>
        <input {...FIELDS.createMap.name} aria-label="Название новой карты" value={name} onChange={(e) => setName(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-[#3a4033] bg-[#1d211a] px-3 outline-none" />
        <div className="flex items-center gap-2 text-sm">
          <label>Ширина <input {...FIELDS.createMap.width} aria-label="Ширина новой карты" value={w}
            onChange={(e) => setW(Number(e.target.value.replace(/\D/g, "").slice(0, 2)))}
            className="min-h-11 w-20 rounded-lg bg-[#1d211a] px-2" /></label>
          <label>Высота <input {...FIELDS.createMap.height} aria-label="Высота новой карты" value={h}
            onChange={(e) => setH(Number(e.target.value.replace(/\D/g, "").slice(0, 2)))}
            className="min-h-11 w-20 rounded-lg bg-[#1d211a] px-2" /></label>
          <button type="submit" className="min-h-11 flex-1 rounded-lg bg-[#7a8c3f] font-bold text-white">Создать</button>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onExportJSON} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 font-semibold" aria-label="Экспорт карты JSON">⬇ Экспорт JSON</button>
        <button type="button" onClick={onExportPNG} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 font-semibold" aria-label="Экспорт карты PNG">⬇ Экспорт PNG</button>
        <label className="col-span-2 grid min-h-11 cursor-pointer place-items-center rounded-lg bg-[#2a2f22] px-2 font-semibold">
          ⬆ Импорт карты из JSON
          <input type="file" accept=".json,application/json" className="hidden" aria-label="Импорт карты из JSON"
            onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>

      <ul className="space-y-1.5">
        {maps.map((m) => (
          <li key={m.id} className={`flex items-center gap-2 rounded-lg p-2 ${m.id === selectedMapId ? "bg-[#2f3a24]" : "bg-[#242922]"}`}>
            <button type="button" onClick={() => onOpen(m.id)} className="min-w-0 flex-1 text-left" aria-label={`Открыть карту ${m.name}`}>
              <span className="block truncate font-semibold">{m.id === selectedMapId ? "▶ " : ""}{m.name}</span>
              <span className="block text-xs text-[#a9ad97]">
                {m.width}×{m.height} · {new Date(m.updatedAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            </button>
            <button type="button" aria-label={`Дублировать ${m.name}`} onClick={() => onDuplicate(m.id)} className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">⧉</button>
            {confirmDeleteId === m.id ? (
              <button type="button" aria-label={`Подтвердить удаление карты ${m.name}`}
                onClick={() => { onDelete(m.id); setConfirmDeleteId(null); }}
                className="min-h-11 rounded-lg bg-[#c8452c] px-2 text-sm font-bold text-white">Точно удалить?</button>
            ) : (
              <button type="button" aria-label={`Удалить карту ${m.name}`} onClick={() => setConfirmDeleteId(m.id)}
                className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">🗑</button>
            )}
          </li>
        ))}
      </ul>
      {maps.length === 0 && <p className="text-center text-[#a9ad97]">Карт пока нет — создай первую выше.</p>}
    </div>
  );
}

export function SettingsTab({ map, selectedTile, tilesBySlug, showGrid, setShowGrid, showCollision, setShowCollision, onResize, onSettings, onSpawnAngle, onClearLayer, onFillGround, onDeleteEntity, onRotateEntity, onLocate, onEditTile, autoSave, onToggleAutoSave }: {
  map: MapData; selectedTile: Tile | undefined; tilesBySlug: Map<string, Tile>;
  showGrid: boolean; setShowGrid: (v: boolean) => void;
  showCollision: boolean; setShowCollision: (v: boolean) => void;
  onResize: (w: number, h: number) => void;
  onSettings: (s: MapData["settings"]) => void;
  onSpawnAngle: (angle: number) => void;
  onClearLayer: (l: Layer) => void;
  onFillGround: () => void;
  onDeleteEntity: (id: string) => void;
  onRotateEntity: (id: string) => void;
  onLocate: (x: number, y: number) => void;
  onEditTile: () => void;
  autoSave: boolean;
  onToggleAutoSave: () => void;
}) {
  const [w, setW] = useState(map.width);
  const [h, setH] = useState(map.height);
  useEffect(() => { setW(map.width); setH(map.height); }, [map.width, map.height]);
  const s = map.settings;
  const check = analyzeMap(map, tilesBySlug);
  const slider = (label: string, key: keyof MapData["settings"], min: number, max: number, step: number, unit: string) => (
    <div className="block text-sm" key={key}>
      <span className="flex justify-between"><span>{label}</span><b>{Number(s[key].toFixed(2))}{unit}</b></span>
      <SmoothSlider label={label} min={min} max={max} step={step} value={s[key]}
        onChange={(value) => onSettings({ ...s, [key]: Number(value.toFixed(2)) })} />
    </div>
  );
  return (
    <div className="space-y-4">
      <section className="rounded-lg bg-[#242922] p-3" aria-label="Проверка карты">
        <div className="mb-1 flex items-center justify-between gap-2">
          <div className="font-bold">🩺 Проверка карты</div>
          <span className={`rounded-full px-2 py-1 text-xs font-black ${check.errors ? "bg-[#c8452c] text-white" : check.warnings ? "bg-[#e0a32e] text-black" : "bg-[#7a8c3f] text-white"}`}>
            {check.errors ? `Ошибок: ${check.errors}` : check.warnings ? `Предупреждений: ${check.warnings}` : "Всё хорошо"}
          </span>
        </div>
        <p className="text-xs text-[#a9ad97]">
          Достижимо от спавна: {check.reachableCells} из {check.passableCells} проходимых клеток.
          Разрушаемые стены проверка считает проходимыми — их можно прострелить.
        </p>
        {check.issues.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {check.issues.map((issue, i) => (
              <li key={`${issue.text}-${i}`} className="flex items-start gap-2 rounded-lg bg-[#1d211a] p-2 text-sm">
                <span aria-hidden="true">{issue.severity === "error" ? "⛔" : issue.severity === "warning" ? "⚠️" : "ℹ️"}</span>
                <span className="min-w-0 flex-1">{issue.text}</span>
                {issue.x !== undefined && issue.y !== undefined && (
                  <button type="button" onClick={() => onLocate(issue.x ?? 0, issue.y ?? 0)}
                    aria-label={`Показать на карте: ${issue.text}`}
                    className="min-h-10 shrink-0 rounded-lg bg-[#3a4033] px-2 text-xs font-bold">Показать</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-2 font-bold">📐 Размер карты</div>
        <div className="flex items-center gap-2 text-sm">
          <label>Ширина <input {...FIELDS.saveMap.width} aria-label="Ширина карты" value={w}
            onChange={(e) => setW(Number(e.target.value.replace(/\D/g, "").slice(0, 2)))}
            className="min-h-11 w-20 rounded-lg bg-[#1d211a] px-2" /></label>
          <label>Высота <input {...FIELDS.saveMap.height} aria-label="Высота карты" value={h}
            onChange={(e) => setH(Number(e.target.value.replace(/\D/g, "").slice(0, 2)))}
            className="min-h-11 w-20 rounded-lg bg-[#1d211a] px-2" /></label>
          <button type="button" onClick={() => { const c = (v: number) => Math.max(4, Math.min(80, v || 4)); setW(c(w)); setH(c(h)); onResize(c(w), c(h)); }} className="min-h-11 flex-1 rounded-lg bg-[#7a8c3f] font-bold text-white">Применить</button>
        </div>
        <p className="mt-1 text-xs text-[#a9ad97]">Сейчас {map.width}×{map.height}. Карта растёт и обрезается равномерно со всех сторон.</p>
        <button type="button" onClick={() => onResize(25, 19)} className="mt-2 min-h-11 w-full rounded-lg bg-[#1d211a] font-bold">Сделать 25×19</button>
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-1 font-bold">👁 Вид</div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="h-5 w-5" /> Сетка
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showCollision} onChange={(e) => setShowCollision(e.target.checked)} className="h-5 w-5" />
          Подсветка столкновений (непроходимые клетки)
        </label>
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-1 font-bold">🏁 Спавн танка</div>
        {map.spawn ? (
          <>
            <p className="text-sm text-[#a9ad97]">Клетка x:{Math.floor(map.spawn.x)} y:{Math.floor(map.spawn.y)}. Переставить — инструмент «Спавн».</p>
            <div className="block text-sm">
              <span className="flex justify-between"><span>Направление ствола</span><b>{Math.round(map.spawn.angle)}°</b></span>
              <SmoothSlider label="Направление спавна" min={0} max={359} step={1} value={map.spawn.angle}
                onChange={(value) => onSpawnAngle(Math.round(value))} />
            </div>
          </>
        ) : <p className="text-sm text-[#a9ad97]">Спавна нет — поставь инструментом «Спавн».</p>}
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-1 font-bold">🛡 Враги и турели ({map.entities.length})</div>
        {map.entities.length === 0 && <p className="text-sm text-[#a9ad97]">Пока никого. Ставь инструментами «Враг» и «Турель».</p>}
        <ul className="space-y-1">
          {map.entities.map((e) => (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{e.kind === "turret" ? "🎯 Турель" : "🛡 Враг"} · x:{Math.floor(e.x)} y:{Math.floor(e.y)} · {Math.round(e.angle)}°</span>
              <button type="button" aria-label={`Повернуть ${e.kind === "turret" ? "турель" : "врага"} x${Math.floor(e.x)} y${Math.floor(e.y)} на 45 градусов`}
                onClick={() => onRotateEntity(e.id)} className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">⟳</button>
              <button type="button" aria-label={`Убрать ${e.kind === "turret" ? "турель" : "врага"} x${Math.floor(e.x)} y${Math.floor(e.y)}`}
                onClick={() => onDeleteEntity(e.id)} className="min-h-11 min-w-11 rounded-lg bg-[#3a4033]">🗑</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-1 font-bold">🚜 Физика танка (бой, как в TankzorsPro)</div>
        {slider("Скорость танка", "speed", 0.5, 8, 0.05, " кл/с")}
        {slider("Скорость поворота корпуса", "turn", 60, 720, 5, "°/с")}
        {slider("Скорость снаряда", "bulletSpeed", 3, 25, 0.1, " кл/с")}
        <p className="text-xs text-[#a9ad97]">
          Кнопка «⚔ В бой» открывает первую карту: наш танк ездит по 4 направлениям
          (логика 60 кадров/с) и стреляет снарядом туда, куда смотрит. Камень — 5 попаданий,
          кирпич — 3; ежи и бетон обычным снарядом не берутся.
        </p>
      </section>

      <section className="rounded-lg bg-[#242922] p-3">
        <div className="mb-2 font-bold">🧹 Слои</div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onFillGround} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 text-sm font-semibold" aria-label="Залить землю выбранным тайлом">
            Залить землю «{selectedTile?.name ?? "тайл"}»
          </button>
          <button type="button" onClick={() => onClearLayer("objects")} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 text-sm font-semibold" aria-label="Очистить слой объектов">
            Очистить объекты
          </button>
          <button type="button" onClick={() => onClearLayer("ground")} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 text-sm font-semibold" aria-label="Очистить слой земли">
            Очистить землю
          </button>
          <button type="button" onClick={onEditTile} className="min-h-11 rounded-lg bg-[#2a2f22] px-2 text-sm font-semibold" aria-label="Свойства выбранного тайла">
            ✏ Свойства тайла
          </button>
        </div>
      </section>
      <section className="rounded-lg bg-[#242922] p-3" aria-label="Auto Save">
        <div className="mb-1 font-bold">💾 Auto Save</div>
        <p className="mb-2 text-xs text-[#a9ad97]">
          {autoSave
            ? "Включён: карта сама сохраняется после каждого изменения."
            : "Выключен: карта сохраняется только кнопкой «💾 Сохранить» сверху. Несохранённые изменения не дадут переключить карту, пока не сохранишь."}
        </p>
        <button type="button" onClick={onToggleAutoSave} aria-pressed={autoSave}
          aria-label={`Auto Save: ${autoSave ? "включён" : "выключен"}. ${autoSave ? "Выключить автоматическое сохранение" : "Включить автоматическое сохранение"}`}
          className={`min-h-12 w-full rounded-lg px-3 font-black ${autoSave ? "bg-[#7a8c3f] text-white" : "bg-[#5a2d24] text-[#ffb59d] outline outline-1 outline-[#c8452c]"}`}>
          💾 Auto Save: {autoSave ? "вкл" : "выкл"}
        </button>
      </section>
      <p className="text-xs leading-relaxed text-[#a9ad97]">
        Ластик стирает всё под пальцем: объекты, землю и фон первой карты, независимо от выбранного слоя.
        Кисть травы по стене тоже убирает стену целиком и оставляет чистую траву, без мусора под ней.
        Горячие клавиши: B кисть, E ластик, F заливка, H рука, R повернуть тайл, Ctrl+Z отмена.
        Двумя пальцами — зум и панорама. {autoSave ? "Карта сохраняется автоматически (Auto Save вкл)." : "Auto Save выключен — сохраняй кнопкой «💾 Сохранить»."}
      </p>
    </div>
  );
}
