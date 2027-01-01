"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import NepaliDate, { dateConfigMap } from "nepali-date-converter";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCalendar } from "@/context/CalendarContext";
import { bsToIso, formatBsDate, isoFromParts, todayISO } from "@/lib/nepaliDate";

interface DateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  className?: string;
  required?: boolean;
}

const BS_MONTHS = [
  "Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Aswin",
  "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra",
];
const BS_WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const BS_YEARS = Object.keys(dateConfigMap).map(Number).sort((a, b) => a - b);
const POPUP_WIDTH = 292;
const POPUP_HEIGHT = 344;

function isoToBsParts(value?: string | null) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  try {
    const bs = new NepaliDate(new Date(y, m - 1, d)).getBS();
    return { year: bs.year, month: bs.month, date: bs.date };
  } catch {
    return null;
  }
}

function bsToIsoDate(year: number, month: number, day: number) {
  try {
    const ad = new NepaliDate(year, month, day).getAD();
    return isoFromParts(ad.year, ad.month, ad.date);
  } catch {
    return "";
  }
}

function bsMonthLength(year: number, month: number) {
  try {
    const start = new NepaliDate(year, month, 1).toJsDate().getTime();
    const next = month === 11 ? new NepaliDate(year + 1, 0, 1) : new NepaliDate(year, month + 1, 1);
    return Math.round((next.toJsDate().getTime() - start) / 86400000);
  } catch {
    return 30;
  }
}

function bsFirstWeekday(year: number, month: number) {
  try {
    return new NepaliDate(year, month, 1).getDay();
  } catch {
    return 0;
  }
}

function currentBsView(value: string) {
  const fromValue = isoToBsParts(value);
  if (fromValue) return fromValue;
  const now = new NepaliDate().getBS();
  return { year: now.year, month: now.month, date: now.date };
}

export default function DateInput({ value, onChange, className, required }: DateInputProps) {
  const { calendarType } = useCalendar();
  const [bsText, setBsText] = useState(value ? formatBsDate(value) : "");
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => currentBsView(value).year);
  const [viewMonth, setViewMonth] = useState(() => currentBsView(value).month);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBsText(value ? formatBsDate(value) : "");
  }, [value, calendarType]);

  const updatePosition = useCallback(() => {
    const el = inputRef.current || wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - POPUP_WIDTH - 8);
    const openBelow = window.innerHeight - rect.bottom >= POPUP_HEIGHT + 8;
    const top = openBelow ? rect.bottom + 6 : Math.max(8, rect.top - POPUP_HEIGHT - 6);
    setPos({ top, left });
  }, []);

  const openCalendar = useCallback(() => {
    const view = currentBsView(value);
    setViewYear(view.year);
    setViewMonth(view.month);
    setOpen(true);
    updatePosition();
  }, [value, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition]);

  if (calendarType === "ad") {
    return (
      <input
        type="date"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={className}
      />
    );
  }

  const todayIso = todayISO();
  const daysInMonth = bsMonthLength(viewYear, viewMonth);
  const firstWeekday = bsFirstWeekday(viewYear, viewMonth);
  const yearOptions = BS_YEARS.includes(viewYear)
    ? BS_YEARS
    : [...BS_YEARS, viewYear].sort((a, b) => a - b);

  const shiftMonth = (delta: number) => {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  };

  const pickDate = (iso: string) => {
    if (!iso) return;
    onChange(iso);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        required={required}
        inputMode="numeric"
        placeholder="YYYY/MM/DD B.S."
        value={bsText}
        onClick={() => {
          if (!open) openCalendar();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setBsText(next);
          const iso = bsToIso(next);
          if (iso) onChange(iso);
        }}
        onBlur={() => {
          if (value) setBsText(formatBsDate(value));
        }}
        className={cn(className, "pr-8")}
      />
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openCalendar())}
        aria-label="Open calendar"
        className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-brand-400 hover:text-brand-700"
      >
        <CalendarDays className="w-4 h-4" />
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popupRef}
          style={{ top: pos.top, left: pos.left, width: POPUP_WIDTH }}
          className="fixed z-[1000] rounded-xl border border-brand-200 bg-white p-3 shadow-xl"
        >
          <div className="flex items-center justify-between gap-1 mb-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="p-1.5 rounded-lg text-brand-600 hover:bg-brand-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Month"
                className="text-sm font-semibold text-brand-900 bg-transparent rounded-md px-1.5 py-1 hover:bg-brand-100 focus:outline-none cursor-pointer"
              >
                {BS_MONTHS.map((name, idx) => (
                  <option key={name} value={idx}>{name}</option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Year"
                className="text-sm font-semibold text-brand-900 bg-transparent rounded-md px-1.5 py-1 hover:bg-brand-100 focus:outline-none cursor-pointer"
              >
                {yearOptions.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="p-1.5 rounded-lg text-brand-600 hover:bg-brand-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {BS_WEEKDAYS.map((day) => (
              <div key={day} className="py-1 text-center text-[11px] font-medium text-brand-400">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = bsToIsoDate(viewYear, viewMonth, day);
              const selected = iso === value;
              const isToday = iso === todayIso;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => pickDate(iso)}
                  className={cn(
                    "mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-sm transition-colors",
                    selected
                      ? "bg-brand-900 font-semibold text-white"
                      : isToday
                        ? "border border-brand-400 font-semibold text-brand-900 hover:bg-brand-100"
                        : "text-brand-700 hover:bg-brand-100"
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-2 pt-2 border-t border-brand-100 flex items-center justify-between">
            <span className="text-xs text-brand-400">{formatBsDate(todayIso)}</span>
            <button
              type="button"
              onClick={() => pickDate(todayIso)}
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              Today
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
