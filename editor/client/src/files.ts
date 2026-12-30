// Файлы: экспорт/импорт карты (JSON, PNG), чтение картинок тайлов.
// Мелкая правка экспорта/загрузки файлов — только этот файл.
import type { MapData, Tile } from "./model";
import { refImage, setRef } from "./ref";
import { baseTrackSlug, isExactCellSlug, isSandSlug, trackFamily } from "./autotile";
import { drawCell, drawGroundCell, fillGrassCloth, type Images } from "./render";

/** PNG in the sample picture's own pixels, for a 1:1 comparison. */
export function exportRefPNG(map: MapData, name: string, tilesBySlug: Map<string, Tile>, images: Images) {
  const ref = map.ref;
  if (!ref) return;
  setRef(ref);
  const img = refImage(ref.src);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.translate(ref.x, ref.y);
  const clothDrawn = !tilesBySlug.get("grass")?.imageUrl;
  if (clothDrawn) fillGrassCloth(ctx, images, 0, 0, map.width * ref.cell, map.height * ref.cell, ref.cell, 0, 0);
  for (let i = 0; i < map.width * map.height; i++) {
    const px = (i % map.width) * ref.cell, py = Math.floor(i / map.width) * ref.cell;
    drawGroundCell(ctx, map.ground[i] ?? null, px, py, ref.cell, tilesBySlug, images, i % map.width, Math.floor(i / map.width), clothDrawn);
    const o = map.objects[i];
    if (o && !o.hidden) drawCell(ctx, o, px, py, ref.cell, tilesBySlug, images, i % map.width, Math.floor(i / map.width));
  }
  // second pass: the grass under a neighbour must not bleed over picture pieces
  for (let i = 0; i < map.width * map.height; i++) {
    const g = map.ground[i];
    if (g?.t.startsWith("ref:") && (!map.objects[i] || map.objects[i]?.hidden)) drawCell(ctx, g, (i % map.width) * ref.cell, Math.floor(i / map.width) * ref.cell, ref.cell, tilesBySlug, images);
  }
  canvas.toBlob((b) => { if (b) download(`${name || "map"}-1x1.png`, b); }, "image/png");
}

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function fileToBase64(file: File): Promise<{ dataBase64: string; contentType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve({ dataBase64: result.split(",")[1] ?? "", contentType: file.type || "image/png" });
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

export function exportMapJSON(map: MapData, mapName: string, tiles: Tile[]) {
  const used = new Set<string>();
  for (const c of [...map.ground, ...map.objects]) {
    if (c && !isExactCellSlug(c.t)) {
      const fam = trackFamily(c.t);
      used.add(fam ? baseTrackSlug(fam) : isSandSlug(c.t) ? "sand" : c.t);
    }
  }
  const payload = {
    app: "redaktor-kart", name: mapName, ...map,
    tiles: tiles.filter((t) => used.has(t.slug)).map(({ imageUrl: _u, id: _i, ...rest }) => rest),
  };
  download(`${mapName || "map"}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
}

export function exportMapPNG(
  map: MapData, mapName: string, tilesBySlug: Map<string, Tile>, images: Images,
  onDone: () => void,
) {
  const cell = map.width > 40 || map.height > 40 ? 56 : 112;
  const canvas = document.createElement("canvas");
  canvas.width = map.width * cell;
  canvas.height = map.height * cell;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#3d4a26"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const clothDrawn = !tilesBySlug.get("grass")?.imageUrl;
  if (clothDrawn) fillGrassCloth(ctx, images, 0, 0, canvas.width, canvas.height, cell, 0, 0);
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    drawGroundCell(ctx, map.ground[y * map.width + x] ?? null, x * cell, y * cell, cell, tilesBySlug, images, x, y, clothDrawn);
  }
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    const o = map.objects[y * map.width + x];
    if (o) drawCell(ctx, o, x * cell, y * cell, cell, tilesBySlug, images, x, y);
  }
  canvas.toBlob((blob) => {
    if (blob) { download(`${mapName || "map"}.png`, blob); onDone(); }
  }, "image/png");
}
