// Оболочка редактора карт: состояние, загрузка/сохранение, палец и мышь
// (рисование, панорама, щипок), масштаб, компоновка экрана.
// Логика по областям — в маленьких модулях рядом:
//   model.ts    типы и разбор карты        autotile.ts колея/дорога, авто-концы
//   render.ts   отрисовка + кэш клеток     tools.ts    кисть/ластик/заливка/пипетка
//   random.ts   случайная карта            files.ts    экспорт/импорт файлов
//   ui.tsx      панели тайлов/файлов/карт  game.tsx    бой: танк ездит и стреляет
// Мелкая правка трогает один модуль, а не весь редактор.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type MutableRefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { api } from "./api";
import {
  emptyMap, parseMap, resizeMap,
  type MapData, type Tile,
} from "./model";
import { clampSandFeather, normalizeMapTracks, SAND_FEATHER_DEFAULT } from "./autotile";
import { createMapCache, drawEditorMap, pinchView, previewTransform, TRANSPARENT_SLUGS, type EditorView, type Images } from "./render";
import { applyToolAt, TOOLS, type Layer, type Tool } from "./tools";
import { generateRandomMap, RANDOM_STYLES, type RandomStyle } from "./random";
import { exportMapJSON, exportMapPNG, fileToBase64 } from "./files";
import { RefPanel } from "./refpanel";
import { refCell } from "./ref";
import { exportRefPNG } from "./files";
import { FilesTab, MapsTab, RandomDialog, SettingsTab, TilesTab } from "./ui";
import { BattleMode } from "./game";
import { HudPreview, HudTab, loadHud, saveHud, type HudConfig, type HudId } from "./hud";
import { SmoothSlider } from "./slider";
import { analyzeMap } from "./check";
import tilesAtlasUrl from "./assets/tiles_atlas.png";
import autotilesAtlasUrl from "./assets/autotiles_atlas.png";
import exactMapUrl from "./assets/exact_map.webp";
import exactGroundUrl from "./assets/exact_ground.webp";
import grassFieldUrl from "./assets/grass_field.webp";
import originalObjectsUrl from "./assets/original_objects.png";
import tankSkinUrl from "./assets/tank_skin1.png";
import tankSilverUrl from "./assets/tank_silver.png";
import tankGreenUrl from "./assets/tank_green.png";

setFailureNoticeText(() => "Что-то пошло не так. Попробуй ещё раз.");

type Tab = "tiles" | "files" | "maps" | "hud" | "settings";

export function App() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState("");
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3500);
  }, []);

  const stateQuery = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const tiles = useMemo(() => stateQuery.data?.tiles ?? [], [stateQuery.data]);
  const maps = useMemo(() => stateQuery.data?.maps ?? [], [stateQuery.data]);
  // Stable identity while tile content is unchanged: every autosave
  // refetches state and would otherwise hand the renderer a brand-new
  // Map, marking the map cache "incompatible" and forcing a full
  // rebuild — mid-pinch, if the save landed while fingers were down.
  const tilesBySlugRef = useRef<Map<string, Tile>>(new Map());
  const tilesBySlug = useMemo(() => {
    const prev = tilesBySlugRef.current;
    const same = prev.size === tiles.length && tiles.every((t) => {
      const p = prev.get(t.slug);
      return !!p && p.name === t.name && p.imageUrl === t.imageUrl && p.layer === t.layer
        && p.passable === t.passable && p.destructible === t.destructible && p.hp === t.hp && p.kind === t.kind;
    });
    if (same) return prev;
    const next = new Map(tiles.map((t) => [t.slug, t]));
    tilesBySlugRef.current = next;
    return next;
  }, [tiles]);

  const [selectedMapId, setSelectedMapId] = useState<number | null>(() => {
    const v = Number(localStorage.getItem("redaktor-map-id"));
    return v > 0 ? v : null;
  });
  useEffect(() => {
    // Don't bounce a just-created map back to the first one while the maps
    // list is still stale/refetching.
    if (stateQuery.isFetching) return;
    if (maps.length > 0 && (selectedMapId === null || !maps.some((m) => m.id === selectedMapId))) {
      setSelectedMapId(maps[0]?.id ?? null);
    }
  }, [maps, selectedMapId, stateQuery.isFetching]);
  useEffect(() => {
    if (selectedMapId) localStorage.setItem("redaktor-map-id", String(selectedMapId));
  }, [selectedMapId]);

  const mapQuery = useQuery({
    queryKey: ["map", selectedMapId],
    queryFn: () => api.getMap({ id: selectedMapId ?? 0 }),
    enabled: selectedMapId !== null,
  });

  const [mapData, setMapData] = useState<MapData | null>(null);
  const [mapName, setMapName] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const loadedIdRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  // «Auto Save»: on = карта сама сохраняется после каждого изменения;
  // off = только кнопкой «Сохранить» (эксперименты не перезаписывают
  // карту). Переключатель — внизу «⚙ Ещё» и внизу вкладки «Настройки».
  // Persisted; по умолчанию включён, как было всегда.
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem("redaktor-autosave") !== "0");
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  const editRevisionRef = useRef(0);
  const mapRef = useRef<MapData | null>(null);
  mapRef.current = mapData;
  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    editRevisionRef.current += 1;
    setSaveStatus(autoSaveRef.current ? "Есть изменения…" : "● Не сохранено · Auto Save выкл");
  }, []);

  const [tool, setTool] = useState<Tool>("brush");
  const [refOpacity, setRefOpacity] = useState(0);
  const [stamp, setStamp] = useState(false);
  const [layer, setLayer] = useState<Layer>("objects");
  const [selectedSlug, setSelectedSlug] = useState<string>("stone");
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState(false);
  // «Авто-повороты»: on = track/road turns, T-junctions, ends and the
  // soft sand edge are derived from neighbours automatically; off =
  // ribbon/sand tiles are placed exactly as chosen in the palette
  // (with rot/flip) and neighbours are never rebuilt, so Maks can add
  // anything by hand. Persisted.
  const [autoTurns, setAutoTurns] = useState<boolean>(() => localStorage.getItem("redaktor-auto-turns") !== "0");
  const autoTurnsRef = useRef(autoTurns);
  autoTurnsRef.current = autoTurns;
  // «Растушёвка песка»: width of the soft sand-to-grass edge, px of a
  // 112px tile. Changing it re-derives the current map's sand edges
  // live (auto on); persisted.
  const [sandFeather, setSandFeather] = useState<number>(() => {
    const v = Number(localStorage.getItem("redaktor-sand-feather"));
    return v > 0 ? clampSandFeather(v) : SAND_FEATHER_DEFAULT;
  });
  const sandFeatherRef = useRef(sandFeather);
  sandFeatherRef.current = sandFeather;
  // «Детализация травы»: 0 = гладкое полотно прежней яркой травы,
  // 100 = максимум мелких травинок поверх него (render.ts). Трава —
  // одно полотно без стыков между клетками при любом значении.
  // Persisted; applies to the editor, battle and PNG export alike.
  const [grassQuality, setGrassQuality] = useState<number>(() => {
    const v = Number(localStorage.getItem("redaktor-grass-quality"));
    return Number.isFinite(v) && v >= 0 && v <= 100 && localStorage.getItem("redaktor-grass-quality") !== null ? v : 70;
  });
  const changeGrassQuality = useCallback((v: number) => {
    const q = Math.max(0, Math.min(100, Math.round(v)));
    setGrassQuality(q);
    localStorage.setItem("redaktor-grass-quality", String(q));
  }, []);
  const [brushSize, setBrushSize] = useState(1);
  const [toolsOpen, setToolsOpen] = useState(() => window.innerWidth >= 1024);
  const [recentSlugs, setRecentSlugs] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("redaktor-recent-tiles") ?? "[]") as unknown;
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(0, 6) : [];
    } catch { return []; }
  });
  const rememberTile = useCallback((slug: string) => {
    setRecentSlugs((prev) => {
      const next = [slug, ...prev.filter((v) => v !== slug)].slice(0, 6);
      try { localStorage.setItem("redaktor-recent-tiles", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [tab, setTab] = useState<Tab>("tiles");
  // Нижняя панель сворачивается в одну полоску вкладок — карте весь экран.
  const [panelOpen, setPanelOpen] = useState(true);
  // «Интерфейс»: раскладка игрового HUD (джойстик/огонь/оружие/
  // панель/пауза), превью поверх карты, применяется и в бое.
  const [hud, setHud] = useState<HudConfig>(() => loadHud());
  const [hudSelected, setHudSelected] = useState<HudId>("joystick");
  const changeHud = useCallback((next: HudConfig) => { setHud(next); saveHud(next); }, []);
  const [search, setSearch] = useState("");
  // Сетка при запуске редактора выключена (включается в настройках).
  const [showGrid, setShowGrid] = useState(false);
  const [showCollision, setShowCollision] = useState(false);
  const [battleOpen, setBattleOpen] = useState(false);
  // «В бой» always opens the first (physical) map: if another map is
  // open, switch to it first and start the battle once it has loaded.
  const [pendingBattle, setPendingBattle] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);

  const undoRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);
  const [, setHistoryTick] = useState(0);

  // ---- images ----
  const [imgTick, setImgTick] = useState(0);
  const imagesRef: MutableRefObject<Images> = useRef<Images>({
    atlas: null, grass: null, autotiles: null, exact: null, exactGround: null, originalObjects: null, tank: null, tankSilver: null, tankGreen: null, grassQuality: 70, uploads: new Map(),
    ensureUpload: (url: string): HTMLImageElement => {
      const cache = imagesRef.current.uploads;
      let img = cache.get(url);
      if (!img) {
        img = new Image();
        img.onload = () => setImgTick((v) => v + 1);
        img.src = url;
        cache.set(url, img);
      }
      return img;
    },
  });
  const loadedImagesRef = useRef(new Set<string>());
  const loadImage = useCallback((url: string, key: "atlas" | "grass" | "autotiles" | "exact" | "exactGround" | "originalObjects" | "tank" | "tankSilver" | "tankGreen") => {
    if (loadedImagesRef.current.has(key)) return;
    loadedImagesRef.current.add(key);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => { imagesRef.current[key] = img; setImgTick((v) => v + 1); };
    img.src = url;
  }, []);
  useEffect(() => {
    // Только то, что нужно редактору сразу. Точные картинки первой
    // карты и скины боя подгружаются по необходимости ниже: старт
    // редактора не тянет лишние мегабайты.
    loadImage(tilesAtlasUrl, "atlas");
    loadImage(grassFieldUrl, "grass");
    loadImage(autotilesAtlasUrl, "autotiles");
    loadImage(tankSkinUrl, "tank");
  }, [loadImage]);
  useEffect(() => {
    if (battleOpen) {
      loadImage(tankSilverUrl, "tankSilver");
      loadImage(tankGreenUrl, "tankGreen");
      loadImage(originalObjectsUrl, "originalObjects");
    }
    if (!mapData) return;
    let needsExact = false, needsExactGround = false, needsOriginal = mapData.entities.some((e) => e.kind === "turret");
    for (const cell of [...mapData.ground, ...mapData.objects]) {
      if (!cell) continue;
      if (cell.t.startsWith("exact:")) needsExact = true;
      if (cell.t.startsWith("exactg:")) needsExactGround = true;
      if (cell.t.startsWith("hatch:")) needsOriginal = true;
    }
    if (needsExact) loadImage(exactMapUrl, "exact");
    if (needsExactGround) loadImage(exactGroundUrl, "exactGround");
    if (needsOriginal) loadImage(originalObjectsUrl, "originalObjects");
  }, [battleOpen, mapData, loadImage]);

  // ---- view ----
  const rootRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [wrapSize, setWrapSize] = useState({ w: 800, h: 500 });
  const wrapSizeRef = useRef(wrapSize);
  // Canvas layout rect, cached outside gestures: reading it per
  // pointermove forces synchronous layout, and during a pinch the
  // rect includes the preview transform, which would corrupt the
  // finger-to-cell mapping. Refreshed on resize and finger-down.
  const canvasRectRef = useRef<{ left: number; top: number; width: number; height: number; clientW: number; clientH: number } | null>(null);
  const gestureActiveRef = useRef(false);
  const [view, setView] = useState({ scale: 36, ox: 0, oy: 0 });
  const viewRef = useRef(view);
  // True while a pinch/pan/wheel gesture is in flight: the canvas
  // blits the ready map cache stretched (render.ts fastView) instead
  // of rebuilding the whole map on every finger movement — that
  // rebuild-per-move is what froze the editor solid on zoom.
  const [viewFast, setViewFast] = useState(false);
  const viewFastTimer = useRef<number | null>(null);
  const beginFastView = useCallback(() => {
    if (viewFastTimer.current !== null) { window.clearTimeout(viewFastTimer.current); viewFastTimer.current = null; }
    setViewFast(true);
  }, []);
  const endFastViewSoon = useCallback((delay = 0) => {
    if (viewFastTimer.current !== null) window.clearTimeout(viewFastTimer.current);
    if (delay <= 0) { viewFastTimer.current = null; setViewFast(false); return; }
    viewFastTimer.current = window.setTimeout(() => { viewFastTimer.current = null; setViewFast(false); }, delay);
  }, []);
  // Coalesce view updates to one React render per animation frame.
  // Touch screens fire pointermove faster than the editor can render;
  // applying every raw event queued renders faster than they drained
  // and the whole UI stopped responding until the queue emptied.
  const pendingViewRef = useRef<{ scale: number; ox: number; oy: number } | null>(null);
  const viewFrameRef = useRef<number | null>(null);
  const scheduleView = useCallback((updater: (v: { scale: number; ox: number; oy: number }) => { scale: number; ox: number; oy: number }) => {
    const next = updater(pendingViewRef.current ?? viewRef.current);
    pendingViewRef.current = next;
    viewRef.current = next;
    if (viewFrameRef.current === null) {
      viewFrameRef.current = requestAnimationFrame(() => {
        viewFrameRef.current = null;
        const pending = pendingViewRef.current;
        pendingViewRef.current = null;
        if (pending) setView(pending);
      });
    }
  }, []);
  const setViewNow = useCallback((next: { scale: number; ox: number; oy: number }) => {
    if (viewFrameRef.current !== null) { cancelAnimationFrame(viewFrameRef.current); viewFrameRef.current = null; }
    pendingViewRef.current = null;
    viewRef.current = next;
    setView(next);
  }, []);
  // ---- gesture preview: pinch/pan/wheel move ONLY a CSS transform ----
  // The canvas bitmap keeps showing the view the gesture started at
  // (`base`); each finger move writes one transform that stretches
  // that bitmap to the target view (render.ts previewTransform).
  // No React render, no canvas repaint, no layout read per move —
  // the compositor does the work, so the gesture cannot queue up
  // behind the editor's render cost. The view state commits once,
  // when the gesture ends, and the settled crisp redraw happens in
  // that same frame (draw layout-effect clears the transform).
  const previewRef = useRef<{ base: EditorView; current: EditorView } | null>(null);
  const commitPendingRef = useRef(false);
  const wheelTimerRef = useRef<number | null>(null);
  const beginPreview = useCallback(() => {
    if (previewRef.current) return;
    const base = viewRef.current;
    // A coalesced view (zoom buttons) may not be painted yet: paint
    // it now so the bitmap really shows `base` before stretching it.
    if (viewFrameRef.current !== null) {
      cancelAnimationFrame(viewFrameRef.current);
      viewFrameRef.current = null;
      pendingViewRef.current = null;
      setView(base);
    }
    previewRef.current = { base, current: base };
    const canvas = canvasRef.current;
    if (canvas) canvas.style.willChange = "transform";
    beginFastView();
  }, [beginFastView]);
  const updatePreview = useCallback((next: EditorView) => {
    const preview = previewRef.current;
    if (!preview) { scheduleView(() => next); return; }
    preview.current = next;
    viewRef.current = next;
    const canvas = canvasRef.current;
    if (canvas) {
      const { k, tx, ty } = previewTransform(preview.base, next);
      canvas.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    }
  }, [scheduleView]);
  const commitPreview = useCallback(() => {
    if (wheelTimerRef.current !== null) { window.clearTimeout(wheelTimerRef.current); wheelTimerRef.current = null; }
    const preview = previewRef.current;
    if (!preview) return;
    previewRef.current = null;
    commitPendingRef.current = true;
    setViewNow(preview.current);
    endFastViewSoon(0);
  }, [setViewNow, endFastViewSoon]);
  useEffect(() => () => {
    if (viewFrameRef.current !== null) cancelAnimationFrame(viewFrameRef.current);
    if (viewFastTimer.current !== null) window.clearTimeout(viewFastTimer.current);
    if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
  }, []);

  // The wrap div only exists after the loading screen, so this effect must
  // re-run when the editor UI mounts — otherwise wrapSize stays at the
  // 800x500 default, the canvas bitmap is squeezed into the phone screen,
  // and touches land on different cells than the ones drawn under the finger.
  const editorReady = !stateQuery.isPending && !stateQuery.error;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(50, r.width), h = Math.max(50, r.height);
      wrapSizeRef.current = { w, h };
      const canvas = canvasRef.current;
      if (canvas && !previewRef.current) {
        const cr = canvas.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          canvasRectRef.current = {
            left: cr.left, top: cr.top, width: cr.width, height: cr.height,
            clientW: canvas.clientWidth, clientH: canvas.clientHeight,
          };
        }
      }
      setWrapSize((prev) => (Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [editorReady]);

  // Keep a usable part of the map on screen: panning/zooming can push the
  // map past the edges, but never so far that it disappears entirely.
  const clampView = useCallback((v: EditorView): EditorView => {
    const map = mapRef.current;
    if (!map) return v;
    // Cached size, never a layout read: this runs per finger move.
    const vw = canvasRectRef.current?.clientW || wrapSizeRef.current.w;
    const vh = canvasRectRef.current?.clientH || wrapSizeRef.current.h;
    const mw = map.width * v.scale, mh = map.height * v.scale;
    const keepX = Math.min(120, vw * 0.45, mw);
    const keepY = Math.min(120, vh * 0.45, mh);
    return {
      scale: v.scale,
      ox: Math.max(-(mw - keepX), Math.min(vw - keepX, v.ox)),
      oy: Math.max(-(mh - keepY), Math.min(vh - keepY, v.oy)),
    };
  }, []);

  const fitView = useCallback((map: MapData, w?: number, h?: number) => {
    commitPreview();
    // Measure the real on-screen box at call time, never a stale state size.
    const rect = wrapRef.current?.getBoundingClientRect();
    const width = w ?? (rect && rect.width > 50 ? rect.width : wrapSizeRef.current.w);
    const height = h ?? (rect && rect.height > 50 ? rect.height : wrapSizeRef.current.h);
    const scale = Math.max(10, Math.min(width / map.width, height / map.height));
    endFastViewSoon(0);
    setViewNow({ scale, ox: (width - map.width * scale) / 2, oy: (height - map.height * scale) / 2 });
  }, [commitPreview, setViewNow, endFastViewSoon]);

  const zoomBy = useCallback((factor: number) => {
    commitPreview();
    const cx = (canvasRectRef.current?.clientW || wrapSizeRef.current.w) / 2;
    const cy = (canvasRectRef.current?.clientH || wrapSizeRef.current.h) / 2;
    beginFastView();
    scheduleView((v) => {
      const scale = Math.max(8, Math.min(160, v.scale * factor));
      const wx = (cx - v.ox) / v.scale, wy = (cy - v.oy) / v.scale;
      return clampView({ scale, ox: cx - wx * scale, oy: cy - wy * scale });
    });
    endFastViewSoon(180);
  }, [commitPreview, clampView, beginFastView, scheduleView, endFastViewSoon]);

  // load map into local state when switching
  useEffect(() => {
    const m = mapQuery.data?.map;
    if (!m || loadedIdRef.current === m.id) return;
    const parsed = parseMap(m.data, autoTurnsRef.current, sandFeatherRef.current);
    if (!parsed) return;
    loadedIdRef.current = m.id;
    dirtyRef.current = false;
    editRevisionRef.current += 1;
    undoRef.current = []; redoRef.current = [];
    // The physical first map opens looking like the original picture:
    // no collision highlight forced on (it stays available in settings).
    setMapData(parsed);
    setMapName(m.name);
    setSaveStatus("");
    fitView(parsed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapQuery.data]);

  // ---- mutations ----
  type SaveArgs = {
    id: number; name: string; width: number; height: number; data: string;
    revision: number; manual?: boolean;
  };
  const saveMutation = useMutation({
    mutationFn: ({ revision: _revision, manual: _manual, ...payload }: SaveArgs) => api.saveMap(payload),
    onSuccess: (_data, args) => {
      const time = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      if (loadedIdRef.current === args.id && args.revision === editRevisionRef.current) {
        dirtyRef.current = false;
        setSaveStatus(`✓ Сохранено ${time}`);
      } else if (loadedIdRef.current === args.id) {
        setSaveStatus("Есть изменения…");
      }
      if (args.manual) showNotice(`Карта сохранена ✓ ${time}`);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (_error, args) => {
      if (loadedIdRef.current === args.id) setSaveStatus("Ошибка сохранения!");
      if (args.manual) showNotice("Не удалось сохранить карту");
    },
  });
  const saveRef = useRef(saveMutation.mutate);
  saveRef.current = saveMutation.mutate;
  const savePendingRef = useRef(false);
  savePendingRef.current = saveMutation.isPending;

  const currentSaveArgs = useCallback((manual = false): SaveArgs | null => {
    const map = mapRef.current;
    if (!map || loadedIdRef.current === null) return null;
    return {
      id: loadedIdRef.current,
      name: mapName.trim() || "Без названия",
      width: map.width,
      height: map.height,
      data: JSON.stringify(map),
      revision: editRevisionRef.current,
      manual,
    };
  }, [mapName]);

  const queueSave = useCallback((manual = false) => {
    const args = currentSaveArgs(manual);
    if (!args) return false;
    setSaveStatus("Сохраняю…");
    saveRef.current(args);
    return true;
  }, [currentSaveArgs]);

  const saveNow = useCallback(() => { queueSave(true); }, [queueSave]);
  const flushSave = useCallback(() => {
    if (autoSaveRef.current && dirtyRef.current) queueSave(false);
  }, [queueSave]);

  const toggleAutoSave = useCallback(() => {
    const next = !autoSaveRef.current;
    setAutoSave(next);
    localStorage.setItem("redaktor-autosave", next ? "1" : "0");
    if (next) {
      showNotice("💾 Auto Save включён — карта сохраняется сама");
      // несохранённое сохранится сразу: эффект автосейва ниже
      // перезапустится от смены autoSave и запишет текущую карту
      if (dirtyRef.current) setSaveStatus("Есть изменения…");
    } else {
      showNotice("💾 Auto Save выключен — сохраняй кнопкой «Сохранить»");
      if (dirtyRef.current) setSaveStatus("● Не сохранено · Auto Save выкл");
    }
  }, [showNotice]);

  // С выключенным Auto Save переключение карты не должно молча
  // терять несохранённые изменения.
  const blockedByUnsaved = useCallback(() => {
    if (dirtyRef.current && !autoSaveRef.current) {
      showNotice("● Есть несохранённые изменения — нажми «Сохранить» или включи Auto Save");
      return true;
    }
    return false;
  }, [showNotice]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current && !savePendingRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // «В бой»: battle on the first (physical) map with our tank.
  // If another map is open, flush its unsaved edits, switch to the
  // first map and open the battle as soon as it loads. If the first
  // map was deleted, battle on the currently open map instead.
  const physicalMap = maps.find((m) => m.name === "Первая карта (физическая)");
  useEffect(() => {
    if (!pendingBattle) return;
    if (mapQuery.error) {
      setPendingBattle(false);
      showNotice("Не удалось загрузить первую карту");
      return;
    }
    if (mapData && physicalMap && loadedIdRef.current === physicalMap.id) {
      setPendingBattle(false);
      setBattleOpen(true);
    }
  }, [pendingBattle, mapData, physicalMap, mapQuery.error, showNotice]);
  const openBattle = useCallback(() => {
    if (!physicalMap) {
      if (mapRef.current) setBattleOpen(true);
      return;
    }
    if (loadedIdRef.current === physicalMap.id && mapRef.current) {
      setBattleOpen(true);
      return;
    }
    if (blockedByUnsaved()) return;
    flushSave();
    setPendingBattle(true);
    if (selectedMapId !== physicalMap.id) {
      loadedIdRef.current = null;
      setSelectedMapId(physicalMap.id);
    }
  }, [physicalMap, selectedMapId, flushSave, blockedByUnsaved]);

  useEffect(() => {
    if (!autoSave || !mapData || !dirtyRef.current || loadedIdRef.current === null) return;
    // Захватываем id и данные именно этой карты: если Maks быстро
    // переключится, таймер не запишет старую карту поверх новой.
    const args: SaveArgs = {
      id: loadedIdRef.current,
      name: mapName.trim() || "Без названия",
      width: mapData.width,
      height: mapData.height,
      data: JSON.stringify(mapData),
      revision: editRevisionRef.current,
    };
    // Never save mid-gesture: the save's state refetch and status
    // render used to land in the middle of a pinch. Defer until the
    // fingers are up; the args still describe exactly this map.
    let t = 0;
    const fire = () => {
      if (gestureActiveRef.current) { t = window.setTimeout(fire, 400); return; }
      setSaveStatus("Сохраняю…");
      saveRef.current(args);
    };
    t = window.setTimeout(fire, 700);
    return () => window.clearTimeout(t);
  }, [mapData, mapName, autoSave]);

  const createMutation = useMutation({
    mutationFn: (args: { name: string; width: number; height: number; data: string }) => api.createMap(args),
    onSuccess: async ({ id }) => { await queryClient.invalidateQueries({ queryKey: ["state"] }); loadedIdRef.current = null; setSelectedMapId(id); showNotice("Карта создана"); },
    onError: () => showNotice("Не удалось создать карту"),
  });
  const deleteMapMutation = useMutation({
    mutationFn: (id: number) => api.deleteMap({ id }),
    onSuccess: () => { loadedIdRef.current = null; queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice("Карта удалена"); },
    onError: () => showNotice("Не удалось удалить карту"),
  });
  const duplicateMutation = useMutation({
    mutationFn: (id: number) => api.duplicateMap({ id }),
    onSuccess: async ({ id }) => { await queryClient.invalidateQueries({ queryKey: ["state"] }); loadedIdRef.current = null; setSelectedMapId(id); showNotice("Карта скопирована"); },
    onError: () => showNotice("Не удалось скопировать"),
  });
  const saveTileMutation = useMutation({
    mutationFn: (args: { id: number; name: string; layer: Layer; passable: boolean; destructible: boolean; hp: number; kind: Tile["kind"] }) =>
      api.saveTile({ ...args, kind: args.kind as "ground" | "wall" | "hedgehog" | "turret" | "spawn" | "enemy" | "bonus" | "decor" }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice("Тайл сохранён"); },
    onError: () => showNotice("Не удалось сохранить тайл"),
  });
  const deleteTileMutation = useMutation({
    mutationFn: (id: number) => api.deleteTile({ id }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice("Файл тайла удалён"); },
    onError: () => showNotice("Не удалось удалить файл"),
  });
  const uploadMutation = useMutation({
    mutationFn: (files: { name: string; dataBase64: string; contentType: string }[]) => api.uploadTiles({ files }),
    onSuccess: ({ added }) => { queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice(`Добавлено файлов: ${added}`); },
    onError: (e) => showNotice(e instanceof Error ? e.message : "Не удалось добавить файлы"),
  });
  const replaceMutation = useMutation({
    mutationFn: (args: { id: number; file: { name: string; dataBase64: string; contentType: string } }) => api.replaceTileImage(args),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice("Картинка тайла заменена"); },
    onError: (e) => showNotice(e instanceof Error ? e.message : "Не удалось заменить картинку"),
  });
  const restoreMutation = useMutation({
    mutationFn: () => api.restoreBuiltins({}),
    onSuccess: ({ added }) => { queryClient.invalidateQueries({ queryKey: ["state"] }); showNotice(added ? `Восстановлено тайлов: ${added}` : "Все встроенные тайлы на месте"); },
    onError: () => showNotice("Не удалось восстановить"),
  });

  // ---- editing helpers ----
  const pushHistory = useCallback(() => {
    const cur = mapRef.current;
    if (!cur) return;
    undoRef.current.push(JSON.stringify(cur));
    if (undoRef.current.length > 60) undoRef.current.shift();
    redoRef.current = [];
    setHistoryTick((v) => v + 1);
  }, []);

  const applyMap = useCallback((next: MapData, history = true) => {
    if (history) pushHistory();
    markDirty();
    // Колея/дорога — ленты, песок — пятно с мягким краем: с включёнными
    // авто-поворотами после каждого мазка/стирания соседние клетки сами
    // перестраиваются (прямая/угол/T/крест/конец, край песка) и
    // стыкуются встык. С выключенными — ничего само не меняется:
    // тайлы стоят ровно как поставлены.
    setMapData(autoTurnsRef.current ? normalizeMapTracks(next, sandFeatherRef.current) : next);
  }, [pushHistory, markDirty]);

  const toggleAutoTurns = useCallback(() => {
    const next = !autoTurnsRef.current;
    setAutoTurns(next);
    localStorage.setItem("redaktor-auto-turns", next ? "1" : "0");
    if (next) {
      // Turning auto-turns back on re-derives turns, ends and sand
      // edges from neighbours right away, manual cells included:
      // auto on means everything ribbon/sand is automatic.
      const cur = mapRef.current;
      if (cur) {
        pushHistory();
        markDirty();
        setMapData(normalizeMapTracks(cur, sandFeatherRef.current));
      }
      showNotice("🔀 Авто-повороты включены — повороты, концы и края песка дорисовываются сами");
    } else {
      showNotice("✋ Авто-повороты выключены — тайлы ставятся вручную, как выбраны");
    }
  }, [pushHistory, showNotice, markDirty]);

  const sandFrameRef = useRef<number | null>(null);
  const changeSandFeather = useCallback((v: number) => {
    const feather = clampSandFeather(v);
    setSandFeather(feather);
    localStorage.setItem("redaktor-sand-feather", String(feather));
    // Live preview, but coalesced to one map rebuild per frame: the
    // thumb itself is local to SmoothSlider and never waits for this.
    if (sandFrameRef.current !== null) cancelAnimationFrame(sandFrameRef.current);
    sandFrameRef.current = requestAnimationFrame(() => {
      sandFrameRef.current = null;
      const cur = mapRef.current;
      if (cur && autoTurnsRef.current) {
        markDirty();
        setMapData(normalizeMapTracks(cur, feather));
      }
    });
  }, [markDirty]);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    const cur = mapRef.current;
    if (!prev || !cur) return;
    redoRef.current.push(JSON.stringify(cur));
    markDirty();
    setMapData(parseMap(prev, false)); // undo restores the snapshot exactly
    setHistoryTick((v) => v + 1);
  }, [markDirty]);
  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    const cur = mapRef.current;
    if (!next || !cur) return;
    undoRef.current.push(JSON.stringify(cur));
    markDirty();
    setMapData(parseMap(next, false)); // redo restores the snapshot exactly
    setHistoryTick((v) => v + 1);
  }, [markDirty]);

  const selectedTile = tilesBySlug.get(selectedSlug);
  const mapCheck = useMemo(
    () => (mapData ? analyzeMap(mapData, tilesBySlug) : null),
    [mapData, tilesBySlug],
  );

  // Если выбранный файл тайла удалили, кисть не должна молча рисовать
  // невидимый неизвестный slug: возвращаемся к камню/первому тайлу.
  useEffect(() => {
    if (tiles.length === 0 || tilesBySlug.has(selectedSlug)) return;
    const fallback = tilesBySlug.get("stone") ?? tiles[0];
    if (fallback) {
      setSelectedSlug(fallback.slug);
      showNotice(`Выбранный тайл удалён — теперь кисть: ${fallback.name}`);
    }
  }, [tiles, tilesBySlug, selectedSlug, showNotice]);

  const selectTile = useCallback((t: Tile) => {
    setSelectedSlug(t.slug);
    rememberTile(t.slug);
    setLayer(t.layer === "ground" && !TRANSPARENT_SLUGS.has(t.slug) ? "ground" : "objects");
    setTool((current) => (current === "pan" || current === "picker" ? "brush" : current));
  }, [rememberTile]);

  const openMap = useCallback((id: number) => {
    if (id === loadedIdRef.current) return;
    if (blockedByUnsaved()) return;
    flushSave();
    loadedIdRef.current = null;
    setSelectedMapId(id);
  }, [flushSave, blockedByUnsaved]);

  const locateCell = useCallback((x: number, y: number) => {
    const map = mapRef.current;
    if (!map) return;
    const cx = Math.max(0, Math.min(map.width - 1, x));
    const cy = Math.max(0, Math.min(map.height - 1, y));
    setHover({ x: cx, y: cy });
    commitPreview();
    beginFastView();
    scheduleView((v) => {
      const scale = Math.max(v.scale, 42);
      const width = canvasRectRef.current?.clientW || wrapSizeRef.current.w;
      const height = canvasRectRef.current?.clientH || wrapSizeRef.current.h;
      return clampView({ scale, ox: width / 2 - (cx + 0.5) * scale, oy: height / 2 - (cy + 0.5) * scale });
    });
    endFastViewSoon(180);
  }, [clampView, commitPreview, beginFastView, scheduleView, endFastViewSoon]);

  const strokeHistoryPushed = useRef(false);
  const applyAt = useCallback((cx: number, cy: number, isStart: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    if ((tool === "brush" || tool === "fill") && !tilesBySlug.has(selectedSlug)) {
      showNotice("Выбранный тайл удалён — выбери другой в палитре");
      return;
    }
    if (stamp && map.ref && tool === "brush") {
      if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) return;
      const ground = [...map.ground], objects = [...map.objects];
      for (let y = cy; y < Math.min(map.height, cy + brushSize); y++) for (let x = cx; x < Math.min(map.width, cx + brushSize); x++) {
        const i = y * map.width + x, o = objects[i];
        ground[i] = refCell(x, y);
        if (o) objects[i] = { ...o, hidden: true };
      }
      applyMap({ ...map, ground, objects }, isStart || !strokeHistoryPushed.current);
      strokeHistoryPushed.current = true;
      return;
    }
    const result = applyToolAt(map, cx, cy, isStart, {
      tool, layer, selectedSlug, rot, flip, brushSize,
      autoTurns: autoTurnsRef.current, tilesBySlug,
    });
    if (result.pick) {
      setSelectedSlug(result.pick.slug);
      rememberTile(result.pick.slug);
      setRot(result.pick.rot);
      setFlip(result.pick.flip);
      setLayer(result.pick.layer);
    }
    if (result.notice) showNotice(result.notice);
    if (result.map) {
      // One history entry per stroke, pushed at its first real change
      // (a stroke may start on cells it does not change).
      applyMap(result.map, isStart || !strokeHistoryPushed.current);
      strokeHistoryPushed.current = true;
    }
  }, [tool, layer, selectedSlug, rot, flip, brushSize, tilesBySlug, applyMap, showNotice, stamp, rememberTile]);

  // ---- canvas pointer ----
  // One gesture state machine for mouse and touch:
  //  - "Рука" (or middle/right mouse) drags the map exactly 1:1 with the finger;
  //  - a second finger at any tool switches to pinch: zoom around the
  //    midpoint between the fingers while the map follows them, and the
  //    stroke the first finger may have started is rolled back, so moving
  //    the map with two fingers never paints or erases;
  //  - after a pinch, the remaining finger does not resume painting.
  // Pinch/pan movement writes only the preview CSS transform (see
  // beginPreview): no React render, no repaint, no layout read.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const painting = useRef(false);
  const lastCell = useRef<{ x: number; y: number } | null>(null);
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const panDrag = useRef<{ id: number; x: number; y: number } | null>(null);
  const strokeUndoLen = useRef<number | null>(null);
  // Map object as it was before the current stroke: pinch rollback
  // restores this exact reference, so the renderer sees the same
  // ground/objects arrays it already cached — no repaint at all.
  // (The old rollback re-parsed the undo JSON: every cell got a new
  // object identity and the whole map repainted cell-by-cell at the
  // exact moment the second finger landed.)
  const preStrokeRef = useRef<{ map: MapData; dirty: boolean } | null>(null);

  const refreshCanvasRect = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || previewRef.current) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    canvasRectRef.current = {
      left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      clientW: canvas.clientWidth, clientH: canvas.clientHeight,
    };
  }, []);

  // Convert a touch/mouse point into canvas CSS pixels — the same space the
  // map is drawn in (view.scale/ox/oy), via the cached layout rect:
  // no layout read per move, and the preview transform never leaks
  // into the mapping. Points outside the canvas (second finger on
  // the toolbar/palette) extrapolate correctly.
  const toCanvasPx = (clientX: number, clientY: number) => {
    if (!canvasRectRef.current) refreshCanvasRect();
    const rect = canvasRectRef.current;
    if (!rect) return null;
    return {
      px: (clientX - rect.left) * (rect.clientW / rect.width),
      py: (clientY - rect.top) * (rect.clientH / rect.height),
    };
  };

  const cellFromEvent = (e: RPointerEvent) => {
    const p = toCanvasPx(e.clientX, e.clientY);
    if (!p) return null;
    const v = viewRef.current;
    return { cx: Math.floor((p.px - v.ox) / v.scale), cy: Math.floor((p.py - v.oy) / v.scale), px: p.px, py: p.py };
  };

  const onPointerDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    // A wheel-zoom preview may still be floating: settle it before a
    // new gesture starts from the painted bitmap.
    if (pointers.current.size === 0) commitPreview();
    refreshCanvasRect();
    // Self-heal a lost touch: if an earlier finger's pointerup/cancel
    // never arrived (browser took the gesture, app was backgrounded),
    // its entry would stay in the map forever — every new touch then
    // looked like a second/third finger and the editor ignored
    // everything. A finger we no longer hold capture for is gone.
    for (const id of [...pointers.current.keys()]) {
      if (id !== e.pointerId && typeof canvas.hasPointerCapture === "function" && !canvas.hasPointerCapture(id)) {
        pointers.current.delete(id);
      }
    }
    if (pointers.current.size === 0) {
      pinch.current = null;
      panDrag.current = null;
      painting.current = false;
      lastCell.current = null;
      preStrokeRef.current = null;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* already released */ }
    const p = toCanvasPx(e.clientX, e.clientY);
    if (!p) return;
    pointers.current.set(e.pointerId, { x: p.px, y: p.py });
    gestureActiveRef.current = true;
    // While a canvas gesture is live, no element may claim the next
    // finger for scrolling/zooming: the map strip is thin, the second
    // finger easily lands on the toolbar or palette, and the browser
    // taking that touch froze the whole editor. theme.css turns
    // touch-action off everywhere under .gesture-lock.
    rootRef.current?.classList.add("gesture-lock");
    if (pointers.current.size === 2) {
      // Second finger: this is a map move, not drawing. Roll back
      // whatever the first finger painted/erased in this stroke by
      // restoring the exact pre-stroke map object (zero repaint).
      if (painting.current && preStrokeRef.current && mapRef.current !== preStrokeRef.current.map) {
        if (strokeUndoLen.current !== null && undoRef.current.length > strokeUndoLen.current) {
          undoRef.current.length = strokeUndoLen.current;
          setHistoryTick((v) => v + 1);
        }
        dirtyRef.current = preStrokeRef.current.dirty;
        if (!preStrokeRef.current.dirty) setSaveStatus("");
        setMapData(preStrokeRef.current.map);
      }
      painting.current = false;
      lastCell.current = null;
      panDrag.current = null;
      beginPreview();
      const pts = [...pointers.current.values()];
      const a = pts[0] ?? { x: 0, y: 0 }, b = pts[1] ?? { x: 0, y: 0 };
      pinch.current = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (pointers.current.size > 2) return;
    if (tool === "pan" || e.button === 1 || e.button === 2) {
      beginPreview();
      panDrag.current = { id: e.pointerId, x: p.px, y: p.py };
      return;
    }
    const pos = cellFromEvent(e);
    if (!pos) return;
    strokeUndoLen.current = undoRef.current.length;
    strokeHistoryPushed.current = false;
    if (mapRef.current) preStrokeRef.current = { map: mapRef.current, dirty: dirtyRef.current };
    painting.current = true;
    lastCell.current = { x: pos.cx, y: pos.cy };
    applyAt(pos.cx, pos.cy, true);
  };

  const onPointerMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = toCanvasPx(e.clientX, e.clientY);
    if (!p) return;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: p.px, y: p.py });

    if (pointers.current.size >= 2 && pinch.current) {
      const pts = [...pointers.current.values()].slice(0, 2);
      const a = pts[0] ?? { x: 0, y: 0 }, b = pts[1] ?? { x: 0, y: 0 };
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const prevPinch = pinch.current;
      pinch.current = { dist, cx, cy };
      // Transform-only update: no render, no repaint per move.
      updatePreview(clampView(pinchView(viewRef.current, prevPinch, dist, cx, cy)));
      return;
    }

    if (panDrag.current && panDrag.current.id === e.pointerId) {
      const dx = p.px - panDrag.current.x, dy = p.py - panDrag.current.y;
      panDrag.current = { id: e.pointerId, x: p.px, y: p.py };
      if (dx !== 0 || dy !== 0) {
        const v = viewRef.current;
        updatePreview(clampView({ ...v, ox: v.ox + dx, oy: v.oy + dy }));
      }
      return;
    }

    const pos = cellFromEvent(e);
    if (pos && e.pointerType === "mouse") {
      setHover((h) => (h && h.x === pos.cx && h.y === pos.cy ? h : { x: pos.cx, y: pos.cy }));
    }
    if (!painting.current || !pos) return;
    const last = lastCell.current;
    if (last && (last.x !== pos.cx || last.y !== pos.cy)) {
      // interpolate so fast strokes have no gaps
      const steps = Math.max(Math.abs(pos.cx - last.x), Math.abs(pos.cy - last.y));
      for (let i = 1; i <= steps; i++) {
        applyAt(Math.round(last.x + ((pos.cx - last.x) * i) / steps), Math.round(last.y + ((pos.cy - last.y) * i) / steps), false);
      }
      lastCell.current = { x: pos.cx, y: pos.cy };
    }
  };

  const onPointerUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const wasPinch = pinch.current !== null;
    pointers.current.delete(e.pointerId);
    if (panDrag.current?.id === e.pointerId) panDrag.current = null;
    if (pointers.current.size >= 2) {
      // A third finger lifted: rebase the pinch on the two fingers
      // that remain, from exactly where they are — no jump.
      const pts = [...pointers.current.values()].slice(0, 2);
      const a = pts[0] ?? { x: 0, y: 0 }, b = pts[1] ?? { x: 0, y: 0 };
      pinch.current = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    pinch.current = null;
    if (pointers.current.size === 1 && wasPinch && tool === "pan") {
      // Continue dragging with the finger that stayed down, from exactly
      // where it is — the preview transform stays up, no jump.
      const [id, pt] = [...pointers.current.entries()][0] ?? [0, { x: 0, y: 0 }];
      panDrag.current = { id, x: pt.x, y: pt.y };
      return;
    }
    if (pointers.current.size === 0) {
      painting.current = false;
      lastCell.current = null;
      strokeUndoLen.current = null;
      preStrokeRef.current = null;
      gestureActiveRef.current = false;
      rootRef.current?.classList.remove("gesture-lock");
    }
    // Gesture over (or back to one non-pan finger that must not paint):
    // commit the preview view once — one settled crisp redraw at the
    // final zoom, transform cleared in that same frame. A cancel
    // (browser took the touch) lands here too and simply commits
    // where the fingers left the map.
    commitPreview();
  };

  // lostpointercapture also fires right after a normal pointerup —
  // by then the id is already removed and this is a no-op. If the id
  // is still tracked, capture was taken away mid-gesture: treat it
  // as the finger lifting, so no stale finger blocks the editor.
  const onLostPointerCapture = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.has(e.pointerId)) onPointerUp(e);
  };

  // Backgrounding the app / switching windows mid-gesture can swallow
  // pointerup entirely. Reset the gesture state so the editor never
  // wakes up believing fingers are still down.
  useEffect(() => {
    const resetGesture = () => {
      pointers.current.clear();
      pinch.current = null;
      panDrag.current = null;
      painting.current = false;
      lastCell.current = null;
      strokeUndoLen.current = null;
      preStrokeRef.current = null;
      gestureActiveRef.current = false;
      rootRef.current?.classList.remove("gesture-lock");
      commitPreview();
    };
    const onVisibility = () => { if (document.hidden) resetGesture(); };
    window.addEventListener("blur", resetGesture);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", resetGesture);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [commitPreview]);

  // Second finger anywhere on screen: the map strip is thin, so a
  // pinch finger easily lands on the toolbar or palette. If a canvas
  // gesture is already live, that touch belongs to the pinch — claim
  // it before the button/palette sees it (capture phase), track its
  // moves/ups on the window if pointer capture to the canvas failed.
  const pointerHandlersRef = useRef({ down: onPointerDown, move: onPointerMove, up: onPointerUp });
  pointerHandlersRef.current = { down: onPointerDown, move: onPointerMove, up: onPointerUp };
  useEffect(() => {
    const asCanvasEvent = (e: PointerEvent) => e as unknown as RPointerEvent<HTMLCanvasElement>;
    const onDown = (e: PointerEvent) => {
      if (pointers.current.size === 0 || pointers.current.has(e.pointerId)) return;
      if (e.target === canvasRef.current) return; // React handler owns it
      e.preventDefault();
      e.stopPropagation();
      pointerHandlersRef.current.down(asCanvasEvent(e));
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId) || e.target === canvasRef.current) return;
      pointerHandlersRef.current.move(asCanvasEvent(e));
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId) || e.target === canvasRef.current) return;
      pointerHandlersRef.current.up(asCanvasEvent(e));
    };
    // iOS Safari's proprietary pinch: never let it zoom the page.
    const onGestureStart = (e: Event) => e.preventDefault();
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("pointermove", onMove, { capture: true });
    window.addEventListener("pointerup", onUp, { capture: true });
    window.addEventListener("pointercancel", onUp, { capture: true });
    document.addEventListener("gesturestart", onGestureStart);
    return () => {
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointermove", onMove, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
      window.removeEventListener("pointercancel", onUp, { capture: true });
      document.removeEventListener("gesturestart", onGestureStart);
    };
  }, []);

  // wheel zoom (canvas mounts only after the map loads, so re-run then)
  const hasMap = mapData !== null;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (pointers.current.size > 0) return; // fingers own the view
      refreshCanvasRect();
      const p = toCanvasPx(e.clientX, e.clientY);
      if (!p) return;
      beginPreview();
      const v = viewRef.current;
      const scale = Math.max(8, Math.min(160, v.scale * (e.deltaY < 0 ? 1.12 : 0.89)));
      const wx = (p.px - v.ox) / v.scale, wy = (p.py - v.oy) / v.scale;
      updatePreview(clampView({ scale, ox: p.px - wx * scale, oy: p.py - wy * scale }));
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => { wheelTimerRef.current = null; commitPreview(); }, 160);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMap, clampView, beginPreview, updatePreview, commitPreview, refreshCanvasRect]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || battleOpen) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if (e.key.toLowerCase() === "r") setRot((r) => (r + 90) % 360);
      else if (e.key.toLowerCase() === "b") setTool("brush");
      else if (e.key.toLowerCase() === "e") setTool("eraser");
      else if (e.key.toLowerCase() === "f") setTool("fill");
      else if (e.key.toLowerCase() === "h") setTool("pan");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, battleOpen]);

  // ---- draw editor canvas (cached: gesture = CSS transform, stroke = dirty cells) ----
  // Layout effect: when a gesture commits, the crisp redraw and the
  // preview-transform removal land in the same frame — no flash of
  // the stretched bitmap over the settled view.
  const mapCacheRef = useRef(createMapCache());
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const map = mapData;
    if (!canvas || !map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Draw in the canvas's real CSS pixel size (what the finger touches),
    // scaled by DPR only for sharpness. Never draw in a remembered size:
    // a stale size stretches the bitmap and shifts every cell away from
    // the touch point.
    const cw = canvas.clientWidth || wrapSize.w;
    const ch = canvas.clientHeight || wrapSize.h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    imagesRef.current.grassQuality = grassQuality;
    drawEditorMap(ctx, mapCacheRef.current, {
      map, view, cw, ch, dpr, layer, showCollision, showGrid, hover,
      tilesBySlug, images: imagesRef.current, imgTick, refOpacity,
      fastView: viewFast,
    });
    if (commitPendingRef.current && !previewRef.current) {
      commitPendingRef.current = false;
      canvas.style.transform = "";
      canvas.style.willChange = "";
    }
  }, [mapData, view, viewFast, wrapSize, layer, showCollision, showGrid, hover, tilesBySlug, imgTick, refOpacity, grassQuality]);

  // ---- file helpers ----
  const addTileFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const out: { name: string; dataBase64: string; contentType: string }[] = [];
    for (const f of Array.from(files).slice(0, 40)) {
      if (!f.type.startsWith("image/")) { showNotice(`«${f.name}» — не картинка, пропущен`); continue; }
      if (f.size > 5_000_000) { showNotice(`«${f.name}» больше 5 МБ, пропущен`); continue; }
      out.push({ name: f.name, ...(await fileToBase64(f)) });
    }
    if (out.length) uploadMutation.mutate(out);
  };

  const makeRandom = (style: RandomStyle, mode: "new" | "replace") => {
    const base = mapRef.current;
    const generated = generateRandomMap(style, base?.width ?? 21, base?.height ?? 14, new Set(tiles.map((t) => t.slug)), sandFeatherRef.current);
    setRandomOpen(false);
    if (mode === "replace" && base) {
      applyMap(generated);
      fitView(generated);
      showNotice("Случайная карта готова — ↩ Отмена вернёт прежнюю");
    } else {
      if (blockedByUnsaved()) return;
      flushSave();
      const label = RANDOM_STYLES.find((s) => s.id === style)?.label.replace(/^\S+\s/, "") ?? "Случайная";
      createMutation.mutate({
        name: `Случайная: ${label} ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`,
        width: generated.width, height: generated.height, data: JSON.stringify(generated),
      });
    }
  };

  const exportJSON = () => {
    if (!mapData) return;
    exportMapJSON(mapData, mapName, tiles);
    showNotice("JSON карты скачан");
  };

  const exportPNG = () => {
    if (!mapData) return;
    exportMapPNG(mapData, mapName, tilesBySlug, imagesRef.current,
      () => showNotice("PNG карты скачан"));
  };

  const importJSON = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as Record<string, unknown>;
      const parsed = parseMap(JSON.stringify(raw.map ?? raw), autoTurnsRef.current, sandFeatherRef.current);
      if (!parsed) { showNotice("Не понял формат файла карты"); return; }
      if (blockedByUnsaved()) return;
      flushSave();
      createMutation.mutate({
        name: typeof raw.name === "string" ? raw.name.slice(0, 80) : file.name.replace(/\.json$/i, ""),
        width: parsed.width, height: parsed.height, data: JSON.stringify(parsed),
      });
    } catch { showNotice("Файл не читается как JSON карты"); }
  };

  const filteredTiles = useMemo(() => {
    const q = search.toLowerCase();
    return q ? tiles.filter((t) => t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q)) : tiles;
  }, [tiles, search]);

  if (stateQuery.isPending) return <div className="grid h-dvh place-items-center bg-[#171a15] text-[#e8ead9]">Загружаю редактор…</div>;
  if (stateQuery.error) return <div className="grid h-dvh place-items-center bg-[#171a15] p-6 text-center text-[#e8ead9]">Не удалось загрузить редактор. Проверь соединение и обнови страницу.</div>;

  return (
    <div ref={rootRef} className="editor-root flex h-dvh flex-col overflow-hidden bg-[#171a15] text-[#e8ead9]">
      {/* Компактная шапка: карта видна на телефоне сразу, а не после
          экрана кнопок. «В бой» и сохранение всегда под рукой. */}
      <header className="px-2 pb-1 pt-safe sm:px-3">
        <div className="flex items-center gap-1.5">
          <input {...FIELDS.saveMap.name}
            aria-label="Название карты" value={mapName}
            onChange={(e) => { setMapName(e.target.value); markDirty(); }}
            className="min-h-11 min-w-[76px] flex-1 rounded-lg border border-[#3a4033] bg-[#22261f] px-2 text-sm font-bold outline-none focus:border-[#7a8c3f] sm:w-44 sm:flex-none sm:px-3 sm:text-base"
          />
          {physicalMap && physicalMap.id !== selectedMapId && (
            <button type="button" onClick={() => openMap(physicalMap.id)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-[#8f5a2b] px-2 font-black text-white shadow sm:px-4"
              aria-label="Открыть первую карту (физическую)" title="Первая карта (физическая)">
              🧱<span className="hidden sm:inline"> Первая (физическая)</span>
            </button>
          )}
          <button type="button" onClick={() => setRandomOpen(true)} disabled={!mapData}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-[#4b5d8f] px-2 font-black text-white shadow disabled:opacity-50 sm:px-4"
            aria-label="Случайная карта" title="Случайная карта">
            🎲<span className="hidden sm:inline"> Случайная карта</span>
          </button>
          <button type="button" onClick={openBattle} disabled={pendingBattle || (!mapData && !physicalMap)}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-[#c8452c] px-2 text-sm font-black text-white shadow disabled:opacity-50 sm:px-5 sm:text-base"
            aria-label="В бой: первая карта, наш танк ездит и стреляет">
            {pendingBattle ? "Загружаю…" : "⚔ В бой"}
          </button>
          <button type="button" onClick={saveNow} disabled={!mapData || saveMutation.isPending}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-[#e0a32e] px-2 text-sm font-black text-black shadow disabled:opacity-50 sm:px-4 sm:text-base ${!autoSave ? "outline outline-2 outline-white" : ""}`}
            aria-label="Сохранить карту">
            {saveMutation.isPending ? "Сохраняю…" : <>💾 <span className="hidden sm:inline">Сохранить карту</span><span className="sm:hidden">Сохранить</span></>}
          </button>
        </div>
      </header>

      {/* Инструменты: основные всегда видны сеткой, редкие настройки —
          под «Ещё» на телефоне и открыты на широком экране. */}
      <div className="px-2 pb-1.5 sm:px-3" role="toolbar" aria-label="Инструменты">
        <div className="grid grid-cols-8 gap-1 sm:gap-1.5">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTool(t.id)} aria-pressed={tool === t.id}
              aria-label={`${t.icon} ${t.label}`}
              className={`flex min-h-11 flex-col items-center justify-center whitespace-nowrap rounded-lg px-0.5 font-semibold sm:flex-row sm:gap-1 sm:px-1 sm:text-base ${tool === t.id ? "bg-[#e0a32e] text-black" : "bg-[#2a2f22]"}`}>
              <span className="text-base leading-none sm:text-base">{t.icon}</span>
              <span className="text-[9px] leading-tight min-[420px]:text-[10px] sm:text-base">{t.label}</span>
            </button>
          ))}
        </div>
        <div className="mt-1 flex items-center gap-1 sm:mt-1.5 sm:gap-1.5">
          {(["ground", "objects"] as Layer[]).map((l) => (
            <button key={l} type="button" onClick={() => setLayer(l)} aria-pressed={layer === l}
              aria-label={l === "ground" ? "🌱 Земля" : "🧱 Объекты"}
              className={`min-h-11 min-w-0 flex-[1.35] overflow-hidden whitespace-nowrap rounded-lg px-0.5 text-[13px] font-semibold sm:flex-none sm:px-3 sm:text-base ${layer === l ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"}`}>
              {l === "ground" ? <><span className="hidden sm:inline">🌱 </span>Земля</> : <><span className="hidden sm:inline">🧱 </span>Объекты</>}
            </button>
          ))}
          <button type="button" aria-label="Отменить" title="Отменить" onClick={undo} disabled={undoRef.current.length === 0}
            className="grid min-h-11 min-w-8 shrink-0 place-items-center rounded-lg bg-[#2a2f22] text-lg font-bold disabled:opacity-35 sm:min-w-11">↩</button>
          <button type="button" aria-label="Повторить" title="Повторить" onClick={redo} disabled={redoRef.current.length === 0}
            className="grid min-h-11 min-w-8 shrink-0 place-items-center rounded-lg bg-[#2a2f22] text-lg font-bold disabled:opacity-35 sm:min-w-11">↪</button>
          <button type="button" aria-label="Вписать карту" title="Вписать карту" onClick={() => mapData && fitView(mapData)}
            className="grid min-h-11 min-w-8 shrink-0 place-items-center rounded-lg bg-[#2a2f22] text-lg font-bold sm:min-w-11">⛶</button>
          <button type="button" onClick={() => { setTab("settings"); if (window.innerWidth < 1024) setToolsOpen(false); }}
            aria-label={`Проверка карты${mapCheck && (mapCheck.errors || mapCheck.warnings) ? `: ошибок ${mapCheck.errors}, предупреждений ${mapCheck.warnings}` : ": проблем нет"}`}
            title="Проверка карты"
            className="relative grid min-h-11 min-w-8 shrink-0 place-items-center rounded-lg bg-[#2a2f22] text-lg sm:min-w-11">
            🩺
            {mapCheck && (mapCheck.errors + mapCheck.warnings) > 0 && (
              <span className={`absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-black ${mapCheck.errors ? "bg-[#c8452c] text-white" : "bg-[#e0a32e] text-black"}`}>
                {mapCheck.errors + mapCheck.warnings}
              </span>
            )}
          </button>
          <button type="button" aria-expanded={toolsOpen} aria-label={toolsOpen ? "Скрыть дополнительные инструменты" : "Показать дополнительные инструменты"}
            onClick={() => setToolsOpen((v) => !v)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-2 text-sm font-bold sm:px-3 sm:text-base ${toolsOpen ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"}`}>
            ⚙ {toolsOpen ? "Скрыть" : "Ещё"}
          </button>
        </div>

        {toolsOpen && (
          <div className="mt-1.5 grid grid-cols-2 items-center gap-1.5 rounded-lg bg-[#1d211a] p-2 lg:flex lg:flex-wrap lg:gap-x-3 lg:gap-y-1">
            <button type="button" aria-label="Повернуть тайл на 90 градусов" onClick={() => setRot((r) => (r + 90) % 360)}
              className="min-h-11 rounded-lg bg-[#2a2f22] px-3 font-semibold">⟳ Поворот {rot}°</button>
            <button type="button" aria-label="Отразить тайл" aria-pressed={flip} onClick={() => setFlip((f) => !f)}
              className={`min-h-11 rounded-lg px-3 font-semibold ${flip ? "bg-[#e0a32e] text-black" : "bg-[#2a2f22]"}`}>⇋ Зеркало</button>
            <button type="button" onClick={toggleAutoTurns} aria-pressed={autoTurns}
              aria-label={`Авто-повороты колеи, дороги и края песка: ${autoTurns ? "включены" : "выключены"}. ${autoTurns ? "Выключить и ставить тайлы вручную" : "Включить автоматические повороты и переходы песка"}`}
              className={`col-span-2 min-h-11 whitespace-nowrap rounded-lg px-3 font-black lg:col-span-1 ${autoTurns ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22] text-[#a9ad97] outline outline-1 outline-[#3a4033]"}`}>
              {autoTurns ? "🔀 Авто-повороты/песок: вкл" : "✋ Авто-повороты/песок: выкл"}
            </button>
            <label className="col-span-2 flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold lg:min-w-[270px]">
              <span className="shrink-0">Растушёвка песка</span>
              <SmoothSlider label="Растушёвка песка" min={10} max={100} step={1}
                value={sandFeather} onChange={changeSandFeather} className="min-w-24 flex-1" color="#e0a32e" />
              <span className="min-w-7 text-xs text-[#a9ad97]">{sandFeather}</span>
            </label>
            <label className="col-span-2 flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold lg:min-w-[270px]">
              <span className="shrink-0">🌱 Детализация травы</span>
              <SmoothSlider label="Детализация травы" min={0} max={100} step={1}
                value={grassQuality} onChange={changeGrassQuality} className="min-w-24 flex-1" color="#8fce3a" />
              <span className="min-w-9 text-xs text-[#a9ad97]">{grassQuality}%</span>
            </label>
            <label className="flex items-center gap-1 text-sm font-semibold">
              Размер кисти
              <select aria-label="Размер кисти" value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))}
                className="min-h-11 rounded-lg bg-[#2a2f22] px-2">
                <option value={1}>1×1</option><option value={2}>2×2</option><option value={3}>3×3</option>
              </select>
            </label>
            <div className="flex gap-1.5">
              <button type="button" aria-label="Масштаб минус" title="Масштаб минус" onClick={() => zoomBy(0.8)}
                className="min-h-11 flex-1 rounded-lg bg-[#2a2f22] px-2 font-semibold lg:flex-none lg:px-3">−<span className="hidden lg:inline"> Масштаб</span></button>
              <button type="button" aria-label="Масштаб плюс" title="Масштаб плюс" onClick={() => zoomBy(1.25)}
                className="min-h-11 flex-1 rounded-lg bg-[#2a2f22] px-2 font-semibold lg:flex-none lg:px-3">+<span className="hidden lg:inline"> Масштаб</span></button>
            </div>
            {hover && mapData && hover.x >= 0 && hover.y >= 0 && hover.x < mapData.width && hover.y < mapData.height && (
              <span className="font-mono text-xs text-[#a9ad97]">x:{hover.x} y:{hover.y}</span>
            )}
            <button type="button" onClick={toggleAutoSave} aria-pressed={autoSave}
              aria-label={`Auto Save: ${autoSave ? "включён" : "выключен"}. ${autoSave ? "Выключить: сохранять только кнопкой Сохранить" : "Включить автоматическое сохранение карты"}`}
              className={`col-span-2 min-h-12 whitespace-nowrap rounded-lg px-3 font-black lg:col-span-full ${autoSave ? "bg-[#7a8c3f] text-white" : "bg-[#5a2d24] text-[#ffb59d] outline outline-1 outline-[#c8452c]"}`}>
              💾 Auto Save: {autoSave ? "вкл" : "выкл"}
            </button>
          </div>
        )}
      </div>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* canvas */}
        <div ref={wrapRef} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden">
          {mapData ? (
            <canvas
              ref={canvasRef} className="absolute inset-0 h-full w-full touch-none"
              style={{ cursor: tool === "pan" ? "grab" : "crosshair", transformOrigin: "0 0" }}
              role="img" aria-label="Холст карты"
              onPointerDown={onPointerDown} onPointerMove={onPointerMove}
              onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
              onLostPointerCapture={onLostPointerCapture}
              onPointerLeave={() => setHover(null)}
              onContextMenu={(e) => e.preventDefault()}
            />
          ) : (
            <div className="grid h-full place-items-center text-[#a9ad97]">Загружаю карту…</div>
          )}
          <span role="status" className={`pointer-events-none absolute left-1.5 top-1.5 z-10 max-w-[75%] truncate rounded-full px-2 py-0.5 text-[11px] font-bold ${saveStatus.includes("Не сохранено") || saveStatus.includes("Ошибка") ? "bg-[#c8452c]/90 text-white" : !autoSave ? "bg-[#e0a32e]/90 text-black" : "bg-black/45 text-[#d7deb9]"}`}>
            {saveStatus || (mapData ? `${mapData.width}×${mapData.height} · Auto Save ${autoSave ? "вкл" : "выкл"}` : "")}
          </span>
          {tab === "hud" && mapData && (
            <HudPreview config={hud} selected={hudSelected} onSelect={setHudSelected}
              onChange={changeHud} containerH={wrapSize.h} containerW={wrapSize.w} />
          )}
        </div>

        {/* side panel */}
        <aside className={`flex ${panelOpen ? (toolsOpen ? "h-[20dvh]" : "h-[26dvh]") : "h-auto"} shrink-0 flex-col border-t border-[#3a4033] bg-[#1d211a] pb-safe lg:h-auto lg:w-[370px] lg:border-l lg:border-t-0`}>
          <div className="flex gap-1 p-1.5 sm:p-2" role="tablist" aria-label="Панели редактора">
            {([["tiles", "🎨", "Тайлы"], ["files", "📁", "Файлы"], ["maps", "🗺", "Карты"], ["hud", "🎮", "Интерфейс"], ["settings", "⚙", "Настройки"]] as [Tab, string, string][]).map(([id, icon, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} aria-label={`${icon} ${label}`} onClick={() => { setTab(id); setPanelOpen(true); if (window.innerWidth < 1024) setToolsOpen(false); }}
                className={`min-h-11 min-w-0 flex-1 overflow-hidden whitespace-nowrap rounded-lg px-0 text-[10px] font-bold min-[420px]:text-xs ${tab === id ? "bg-[#7a8c3f] text-white" : "bg-[#2a2f22]"}`}>
                <span className="hidden min-[420px]:inline lg:hidden">{icon} </span>{label}
              </button>
            ))}
            <button type="button" aria-expanded={panelOpen}
              aria-label={panelOpen ? "Свернуть панель — карте весь экран" : "Развернуть панель"}
              title={panelOpen ? "Свернуть панель — карте весь экран" : "Развернуть панель"}
              onClick={() => {
                setPanelOpen((v) => !v);
                // карта вписывается в новый размер рабочего экрана
                window.setTimeout(() => { const m = mapRef.current; if (m) fitView(m); }, 60);
              }}
              className="grid min-h-11 min-w-8 shrink-0 place-items-center rounded-lg bg-[#2a2f22] text-base font-black lg:hidden">
              {panelOpen ? "▼" : "▲"}
            </button>
          </div>
          <div className={`min-h-0 flex-1 overflow-y-auto px-3 pb-4 ${panelOpen ? "" : "hidden lg:block"}`}>
            {tab === "tiles" && (
              <TilesTab
                tiles={filteredTiles} search={search} setSearch={setSearch}
                selectedSlug={selectedSlug} autoTurns={autoTurns} recentSlugs={recentSlugs}
                onSelect={selectTile}
                onEdit={(t) => { setSelectedSlug(t.slug); setTab("files"); }}
              />
            )}
            {tab === "files" && (
              <FilesTab
                tiles={tiles} selectedSlug={selectedSlug}
                onSelect={(t) => { setSelectedSlug(t.slug); rememberTile(t.slug); }}
                onAdd={addTileFiles}
                onSave={(args) => saveTileMutation.mutate(args)}
                onDelete={(id) => deleteTileMutation.mutate(id)}
                onReplace={async (id, file) => {
                  if (file) replaceMutation.mutate({ id, file: { name: file.name, ...(await fileToBase64(file)) } });
                }}
                onRestore={() => restoreMutation.mutate()}
                busy={uploadMutation.isPending}
              />
            )}
            {tab === "maps" && (
              <MapsTab
                maps={maps} selectedMapId={selectedMapId}
                onOpen={openMap}
                onCreate={(name, w, h) => { if (blockedByUnsaved()) return; flushSave(); createMutation.mutate({ name, width: w, height: h, data: JSON.stringify(emptyMap(w, h)) }); }}
                onDuplicate={async (id) => {
                  if (id === loadedIdRef.current && dirtyRef.current) {
                    const args = currentSaveArgs();
                    if (args) {
                      try { await saveMutation.mutateAsync(args); } catch { showNotice("Сначала не удалось сохранить карту"); return; }
                    }
                  }
                  duplicateMutation.mutate(id);
                }}
                onDelete={(id) => {
                  if (id === loadedIdRef.current) {
                    dirtyRef.current = false;
                    editRevisionRef.current += 1;
                    loadedIdRef.current = null;
                    setMapData(null);
                    setMapName("");
                    setSelectedMapId(null);
                  } else {
                    flushSave();
                  }
                  deleteMapMutation.mutate(id);
                }}
                onExportJSON={exportJSON} onExportPNG={exportPNG}
                onImport={importJSON}
              />
            )}
            {tab === "hud" && (
              <HudTab config={hud} selected={hudSelected} onSelect={setHudSelected}
                onChange={changeHud} onNotice={showNotice} />
            )}
            {tab === "settings" && mapData && (
              <SettingsTab
                map={mapData} selectedTile={selectedTile} tilesBySlug={tilesBySlug}
                showGrid={showGrid} setShowGrid={setShowGrid}
                showCollision={showCollision} setShowCollision={setShowCollision}
                onResize={(w, h) => { const r = resizeMap(mapData, w, h, autoTurns, sandFeather); applyMap(r); fitView(r); }}
                onSettings={(settings) => applyMap({ ...mapData, settings }, false)}
                onSpawnAngle={(angle) => mapData.spawn && applyMap({ ...mapData, spawn: { ...mapData.spawn, angle } }, false)}
                onClearLayer={(l) => applyMap(l === "ground"
                  ? { ...mapData, ground: new Array(mapData.width * mapData.height).fill(null) }
                  : { ...mapData, objects: new Array(mapData.width * mapData.height).fill(null) })}
                onFillGround={() => applyMap({ ...mapData, ground: mapData.ground.map(() => ({ t: selectedSlug, rot, flip })) })}
                onDeleteEntity={(id) => applyMap({ ...mapData, entities: mapData.entities.filter((e) => e.id !== id) })}
                onRotateEntity={(id) => applyMap({
                  ...mapData,
                  entities: mapData.entities.map((e) => e.id === id ? { ...e, angle: (e.angle + 45) % 360 } : e),
                })}
                onLocate={locateCell}
                onEditTile={() => setTab("files")}
                autoSave={autoSave} onToggleAutoSave={toggleAutoSave}
              />
            )}
            {tab === "settings" && mapData && (
              <RefPanel map={mapData} onChange={(m) => applyMap(m)} opacity={refOpacity} setOpacity={setRefOpacity}
                stamp={stamp} setStamp={setStamp}
                onExport={() => exportRefPNG(mapData, mapName, tilesBySlug, imagesRef.current)} />
            )}

          </div>
        </aside>
      </main>

      {notice && (
        <div role="status" className="fixed bottom-6 left-1/2 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-2xl bg-[#e0a32e] px-4 py-2 text-center font-bold text-black shadow-lg">
          {notice}
        </div>
      )}

      {randomOpen && mapData && (
        <RandomDialog
          width={mapData.width} height={mapData.height} mapName={mapName}
          onClose={() => setRandomOpen(false)}
          onGenerate={makeRandom}
        />
      )}

      {battleOpen && mapData && (
        <BattleMode map={mapData} tilesBySlug={tilesBySlug} images={imagesRef.current} hud={hud} onExit={() => setBattleOpen(false)} />
      )}
    </div>
  );
}

