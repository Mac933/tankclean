import type { MapData } from "./model";
import { fillFromRef, refImage, type RefImage } from "./ref";
import { SmoothSlider } from "./slider";

export function RefPanel({ map, onChange, opacity, setOpacity, stamp, setStamp, onExport }: {
  map: MapData; onChange: (m: MapData) => void;
  opacity: number; setOpacity: (v: number) => void;
  stamp: boolean; setStamp: (v: boolean) => void; onExport: () => void;
}) {
  const ref = map.ref;
  const load = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const img = refImage(src, () => onChange({ ...map, ref: { src, x: 0, y: 0, cell: img.naturalWidth / map.width } }));
    };
    reader.readAsDataURL(file);
  };
  const field = (label: string, key: "x" | "y" | "cell", r: RefImage) => (
    <label className="flex items-center gap-1 text-sm">
      <span className="w-24">{label}</span>
      {[-1, -0.1].map((d) => <button key={d} type="button" className="min-h-11 rounded bg-[#1d211a] px-2" onClick={() => onChange({ ...map, ref: { ...r, [key]: +(r[key] + d).toFixed(2) } })}>{d}</button>)}
      <input type="number" step="0.1" value={r[key]} aria-label={label} className="min-h-11 w-20 rounded bg-[#1d211a] px-1"
        onChange={(e) => { const v = Number(e.target.value); if (key !== "cell" || v >= 8) onChange({ ...map, ref: { ...r, [key]: v } }); }} />
      {[0.1, 1].map((d) => <button key={d} type="button" className="min-h-11 rounded bg-[#1d211a] px-2" onClick={() => onChange({ ...map, ref: { ...r, [key]: +(r[key] + d).toFixed(2) } })}>+{d}</button>)}
    </label>
  );
  const btn = "min-h-11 w-full rounded-lg bg-[#7a8c3f] font-bold text-white";
  return (
    <section className="mb-4 space-y-2 rounded-lg bg-[#242922] p-3">
      <div className="font-bold">🖼 Картинка-образец</div>
      <input type="file" accept="image/*" aria-label="Загрузить образец" onChange={(e) => load(e.target.files?.[0])} />
      {ref && (<>
        <p className="text-xs text-[#a9ad97]">Подгони сетку: размер клетки и положение левого верхнего угла (в пикселях картинки).</p>
        {field("Клетка, px", "cell", ref)}{field("Сдвиг X", "x", ref)}{field("Сдвиг Y", "y", ref)}
        <div className="block text-sm">
          <span className="flex justify-between"><span>Прозрачность образца</span><b>{Math.round(opacity * 100)}%</b></span>
          <SmoothSlider label="Прозрачность образца" min={0} max={1} step={0.01} value={opacity} onChange={setOpacity} />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={stamp} onChange={(e) => setStamp(e.target.checked)} className="h-5 w-5" /> Кисть рисует кусок образца</label>
        <button type="button" className={btn} onClick={() => onChange(fillFromRef(map))}>Перенести всю картинку</button>
        <button type="button" className={btn} onClick={onExport}>PNG 1:1 с образцом</button>
      </>)}
    </section>
  );
}
