'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import {
  BS_MONTHS_EN,
  bsPartsToAdIsoDate,
  dateToBsParts,
  formatBsDate,
  getDaysInBsMonth,
  todayBsParts,
} from '@/lib/email/nepali-date';

export interface NepaliDatePickerProps {
  /** Gregorian YYYY-MM-DD value stored internally */
  value: string;
  onChange: (adIsoDate: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
}

const SHORT_WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function NepaliDatePicker({
  value,
  onChange,
  placeholder = 'Select Nepali date (BS)',
  allowClear = true,
  className = '',
}: NepaliDatePickerProps) {
  const initialBs = useMemo(() => dateToBsParts(value) || todayBsParts(), [value]);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialBs.year);
  const [viewMonth, setViewMonth] = useState(initialBs.month); // 1..12

  const selectedBs = useMemo(() => (value ? dateToBsParts(value) : null), [value]);

  const calendarCells = useMemo(() => {
    const daysCount = getDaysInBsMonth(viewYear, viewMonth);
    const firstAd = bsPartsToAdIsoDate(viewYear, viewMonth, 1);
    const firstParts = firstAd ? dateToBsParts(firstAd) : null;
    const startWeekday = firstParts?.weekday ?? 0;

    const cells: Array<{ day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ day: null });
    for (let d = 1; d <= daysCount; d++) cells.push({ day: d });
    return cells;
  }, [viewYear, viewMonth]);

  const handleOpen = () => {
    const base = dateToBsParts(value) || todayBsParts();
    setViewYear(base.year);
    setViewMonth(base.month);
    setOpen((v) => !v);
  };

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => Math.max(2075, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => Math.min(2095, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDay = (day: number) => {
    const ad = bsPartsToAdIsoDate(viewYear, viewMonth, day);
    if (ad) {
      onChange(ad);
      setOpen(false);
    }
  };

  const selectToday = () => {
    const t = todayBsParts();
    const ad = bsPartsToAdIsoDate(t.year, t.month, t.day);
    if (ad) {
      onChange(ad);
      setOpen(false);
    }
  };

  const displayLabel = value ? formatBsDate(value, { includeWeekday: true }) : '';

  return (
    <div className={`relative ${className}`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={handleOpen}
          className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs hover:border-[#12326B] focus:outline-none focus:ring-2 focus:ring-[#12326B]/20"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Calendar size={13} className="text-[#12326B] shrink-0" />
            <span className={displayLabel ? 'text-slate-900 font-medium truncate' : 'text-slate-400 truncate'}>
              {displayLabel || placeholder}
            </span>
          </span>
        </button>
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Clear date"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 mt-1.5 z-50 w-[268px] rounded-xl border border-slate-200 bg-white shadow-xl p-3">
          <div className="flex items-center justify-between gap-1 mb-2">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-700"
              aria-label="Previous Nepali month"
            >
              <ChevronLeft size={15} />
            </button>
            <div className="flex items-center gap-1">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="text-xs font-bold text-[#0D2350] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
              >
                {BS_MONTHS_EN.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="text-xs font-bold text-[#0D2350] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
              >
                {Array.from({ length: 16 }, (_, i) => 2078 + i).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-700"
              aria-label="Next Nepali month"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-slate-400 mb-1">
            {SHORT_WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {calendarCells.map((cell, idx) => {
              if (!cell.day) return <div key={`empty-${idx}`} />;
              const isSelected =
                selectedBs &&
                selectedBs.year === viewYear &&
                selectedBs.month === viewMonth &&
                selectedBs.day === cell.day;
              return (
                <button
                  key={cell.day}
                  type="button"
                  onClick={() => selectDay(cell.day!)}
                  className={`py-1.5 text-xs rounded-md font-medium transition-colors ${
                    isSelected
                      ? 'bg-[#F26B1D] text-white font-bold'
                      : 'text-slate-700 hover:bg-blue-50 hover:text-[#0D2350]'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={selectToday}
              className="text-[11px] font-semibold text-[#12326B] hover:underline"
            >
              Today (BS)
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 12-hour AM/PM time selector (Nepal Standard Time).
 * Stores & emits 24-hour "HH:MM" internally so downstream scheduling & calendar links stay unambiguous,
 * while displaying strictly 12-hour AM/PM (e.g. 8:00 PM) to the user.
 */
export function Time12hPicker({
  value,
  onChange,
  className = '',
}: {
  /** Internal 24-hour "HH:MM" (e.g. "20:00" or "07:30") */
  value: string;
  onChange: (hhmm24: string) => void;
  className?: string;
}) {
  const parsed = useMemo(() => {
    const m = (value || '19:00').match(/^(\d{1,2}):(\d{2})/);
    const h24 = m ? Math.min(23, Math.max(0, Number(m[1]))) : 19;
    const min = m ? Math.min(59, Math.max(0, Number(m[2]))) : 0;
    const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return { h12, min, ampm };
  }, [value]);

  const emit = (h12: number, min: number, ampm: 'AM' | 'PM') => {
    let h24 = h12 % 12;
    if (ampm === 'PM') h24 += 12;
    onChange(`${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  };

  return (
    <div className={`inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs ${className}`}>
      <Clock size={13} className="text-[#12326B] shrink-0" />
      <select
        aria-label="Hour"
        value={parsed.h12}
        onChange={(e) => emit(Number(e.target.value), parsed.min, parsed.ampm)}
        className="bg-transparent font-semibold text-slate-800 focus:outline-none"
      >
        {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="text-slate-400 font-bold">:</span>
      <select
        aria-label="Minute"
        value={parsed.min}
        onChange={(e) => emit(parsed.h12, Number(e.target.value), parsed.ampm)}
        className="bg-transparent font-semibold text-slate-800 focus:outline-none"
      >
        {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => (
          <option key={m} value={m}>
            {String(m).padStart(2, '0')}
          </option>
        ))}
      </select>
      <select
        aria-label="AM or PM"
        value={parsed.ampm}
        onChange={(e) => emit(parsed.h12, parsed.min, e.target.value as 'AM' | 'PM')}
        className="bg-slate-100 rounded px-1.5 py-0.5 font-bold text-[#0D2350] focus:outline-none"
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}
