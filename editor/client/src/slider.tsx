// Плавный ползунок редактора: палец двигает ручку сразу, а тяжёлое
// обновление карты/панели уходит родителю не чаще одного раза за кадр
// и обязательно финальным значением при отпускании.
import { useEffect, useRef, useState, type CSSProperties } from "react";

export function SmoothSlider({ label, value, min, max, step = 1, onChange, className = "w-full", color = "#8fce3a" }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  className?: string;
  color?: string;
}) {
  const [local, setLocal] = useState(value);
  const dragging = useRef(false);
  const pending = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!dragging.current) setLocal(value);
  }, [value]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  const flush = () => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      onChangeRef.current(next);
    }
  };

  const schedule = (next: number) => {
    pending.current = next;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      flush();
    });
  };

  const fill = max > min ? ((local - min) / (max - min)) * 100 : 0;
  const style = {
    "--slider-color": color,
    "--slider-fill": `${Math.max(0, Math.min(100, fill))}%`,
  } as CSSProperties;

  return (
    <input
      aria-label={label}
      type="range"
      min={min}
      max={max}
      step={step}
      value={local}
      style={style}
      className={`editor-slider ${className}`}
      onPointerDown={() => { dragging.current = true; }}
      onPointerUp={() => { dragging.current = false; flush(); }}
      onPointerCancel={() => { dragging.current = false; flush(); }}
      onInput={(e) => {
        const next = Number(e.currentTarget.value);
        setLocal(next);
        schedule(next);
      }}
      onKeyUp={flush}
      onBlur={() => { dragging.current = false; flush(); }}
    />
  );
}
