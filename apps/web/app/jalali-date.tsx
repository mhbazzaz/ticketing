"use client";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  formatJalali,
  isoFromJalali,
  jalaliFromIso,
  jalaliMonths,
  jalaliWeekdays,
  monthLength,
  todayIso,
  weekdaySaturdayFirst,
} from "./jalali";

export function JalaliDate({
  name,
  label,
  required = false,
  defaultValue = "",
}: {
  name: string;
  label: string;
  required?: boolean;
  defaultValue?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0, width: 292 });
  const selected = value ? jalaliFromIso(value) : jalaliFromIso(todayIso());
  const [cursor, setCursor] = useState({
    jy: selected?.jy ?? 1404,
    jm: selected?.jm ?? 1,
  });
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const field = root.current?.querySelector(".jalali-field");
      if (!(field instanceof HTMLElement)) return;
      const rect = field.getBoundingClientRect();
      const width = Math.min(292, window.innerWidth - 24);
      const left = Math.min(
        Math.max(12, rect.right - width),
        window.innerWidth - width - 12,
      );
      const height = pop.current?.offsetHeight || 360;
      const below = rect.bottom + 6;
      const above = rect.top - 6 - height;
      let top = below;
      if (below + height > window.innerHeight - 12 && above >= 12) top = above;
      else if (below + height > window.innerHeight - 12)
        top = Math.max(12, window.innerHeight - height - 12);
      setBox({ top, left, width });
    };
    place();
    const frame = requestAnimationFrame(place);
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!root.current?.contains(target) && !pop.current?.contains(target))
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, cursor.jy, cursor.jm]);
  const first = isoFromJalali(cursor.jy, cursor.jm, 1);
  const pad = weekdaySaturdayFirst(first);
  const days = monthLength(cursor.jy, cursor.jm);
  const today = todayIso();
  function shift(delta: number) {
    setCursor((c) => {
      const next = c.jm + delta;
      if (next < 1) return { jy: c.jy - 1, jm: 12 };
      if (next > 12) return { jy: c.jy + 1, jm: 1 };
      return { jy: c.jy, jm: next };
    });
  }
  return (
    <div className="jalali" ref={root}>
      <input type="hidden" name={name} value={value} required={required} />
      <button
        type="button"
        className="jalali-field"
        id={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          const current = value ? jalaliFromIso(value) : jalaliFromIso(today);
          if (current) setCursor({ jy: current.jy, jm: current.jm });
          setOpen((v) => !v);
        }}
      >
        <CalendarDays />
        <span>{value ? formatJalali(value, true) : "انتخاب تاریخ"}</span>
      </button>
      {value && !required && (
        <button
          type="button"
          className="jalali-clear"
          aria-label={"پاک کردن " + label}
          onClick={() => setValue("")}
        >
          <X />
        </button>
      )}
      {open &&
        createPortal(
          <div
            className="jalali-pop"
            role="dialog"
            aria-label={label}
            ref={pop}
            style={{ top: box.top, left: box.left, width: box.width }}
          >
            <div className="jalali-nav">
              <button
                type="button"
                aria-label="ماه بعد"
                onClick={() => shift(1)}
              >
                <ChevronLeft />
              </button>
              <strong>
                {jalaliMonths[cursor.jm - 1]}{" "}
                {cursor.jy.toLocaleString("fa-IR", { useGrouping: false })}
              </strong>
              <button
                type="button"
                aria-label="ماه قبل"
                onClick={() => shift(-1)}
              >
                <ChevronRight />
              </button>
            </div>
            <div className="jalali-week">
              {jalaliWeekdays.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="jalali-grid">
              {Array.from({ length: pad }, (_, i) => (
                <span key={"p" + i} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const jd = i + 1;
                const iso = isoFromJalali(cursor.jy, cursor.jm, jd);
                return (
                  <button
                    type="button"
                    key={iso}
                    className={
                      (iso === value ? "picked " : "") +
                      (iso === today ? "today" : "")
                    }
                    onClick={() => {
                      setValue(iso);
                      setOpen(false);
                    }}
                  >
                    {jd.toLocaleString("fa-IR", { useGrouping: false })}
                  </button>
                );
              })}
            </div>
          </div>,
          root.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}
