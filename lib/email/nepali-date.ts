import NepaliDateImport from 'nepali-date-converter';
const NepaliDate: any = (NepaliDateImport as any)?.default || NepaliDateImport;

export const BS_MONTHS_EN = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

export const BS_MONTHS_NE = [
  'वैशाख',
  'जेठ',
  'असार',
  'साउन',
  'भदौ',
  'असोज',
  'कार्तिक',
  'मंसिर',
  'पौष',
  'माघ',
  'फागुन',
  'चैत',
] as const;

export const WEEKDAYS_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const WEEKDAYS_NE = [
  'आइतबार',
  'सोमबार',
  'मंगलबार',
  'बुधबार',
  'बिहीबार',
  'शुक्रबार',
  'शनिबार',
] as const;

const NEPALI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const KATHMANDU_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

export function toNepaliDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => NEPALI_DIGITS[Number(d)] ?? d);
}

export interface BsDateParts {
  year: number;
  /** 1-based BS month (1 = Baisakh .. 12 = Chaitra) */
  month: number;
  /** 1-based BS day */
  day: number;
  /** 0 = Sunday .. 6 = Saturday */
  weekday: number;
}

function parseToDate(input: Date | string | number | null | undefined): Date | null {
  if (input == null || input === '') return null;
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? input : null;
  }
  if (typeof input === 'number') {
    const d = new Date(input);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const s = String(input).trim();
  if (!s) return null;
  // Date-only YYYY-MM-DD: anchor at 12:00 PM Nepal time so timezone offsets never shift the day
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T12:00:00+05:45`);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Extracts Gregorian calendar parts in Asia/Kathmandu (UTC+05:45),
 * completely independent of the host OS/server timezone.
 */
export function toKathmanduAdParts(input: Date | string | number | null | undefined): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
} | null {
  const d = parseToDate(input);
  if (!d) return null;
  const shifted = new Date(d.getTime() + KATHMANDU_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

/**
 * Converts a Gregorian Date / ISO timestamp / YYYY-MM-DD into Bikram Sambat parts
 * using Nepal Standard Time (Asia/Kathmandu, UTC+05:45).
 */
export function dateToBsParts(input: Date | string | number | null | undefined): BsDateParts | null {
  const kt = toKathmanduAdParts(input);
  if (!kt) return null;
  try {
    // Pass UTC noon of the Kathmandu Gregorian date so nepali-date-converter never drifts across midnight
    const anchor = new Date(Date.UTC(kt.year, kt.month - 1, kt.day, 12, 0, 0));
    const nd = new NepaliDate(anchor);
    return {
      year: nd.getYear(),
      month: nd.getMonth() + 1,
      day: nd.getDate(),
      weekday: kt.weekday,
    };
  } catch {
    return null;
  }
}

/**
 * Converts Bikram Sambat (year, 1-based month, day) to Gregorian YYYY-MM-DD (in Nepal time).
 */
export function bsPartsToAdIsoDate(bsYear: number, bsMonth1to12: number, bsDay: number): string | null {
  if (!Number.isInteger(bsYear) || !Number.isInteger(bsMonth1to12) || !Number.isInteger(bsDay)) return null;
  if (bsMonth1to12 < 1 || bsMonth1to12 > 12 || bsDay < 1 || bsDay > 32) return null;
  try {
    const nd = new NepaliDate(bsYear, bsMonth1to12 - 1, bsDay);
    // Validate round-trip (rejects invalid day like 32 in a 30-day BS month)
    if (nd.getYear() !== bsYear || nd.getMonth() !== bsMonth1to12 - 1 || nd.getDate() !== bsDay) {
      return null;
    }
    const jsDate = nd.toJsDate();
    // toJsDate() returns midnight in Nepal time (which is previous day 18:15 UTC);
    // adding KATHMANDU_OFFSET_MS (+05:45) + 12h lands squarely on the exact Gregorian date.
    const kt = toKathmanduAdParts(new Date(jsDate.getTime() + 6 * 3600 * 1000));
    if (!kt) return null;
    const mm = String(kt.month).padStart(2, '0');
    const dd = String(kt.day).padStart(2, '0');
    return `${kt.year}-${mm}-${dd}`;
  } catch {
    return null;
  }
}

/**
 * Returns the exact number of days (29..32) in a given Bikram Sambat month.
 */
export function getDaysInBsMonth(bsYear: number, bsMonth1to12: number): number {
  for (let d = 32; d >= 28; d--) {
    if (bsPartsToAdIsoDate(bsYear, bsMonth1to12, d)) return d;
  }
  return 30;
}

/**
 * Formats a date in Bikram Sambat, e.g.:
 * - English: `Poush 9, 2083 (Thursday)`
 * - Nepali:  `पौष ९ गते, २०८३ (बिहीबार)`
 */
export function formatBsDate(
  input: Date | string | number | null | undefined,
  opts?: { script?: 'en' | 'ne'; includeWeekday?: boolean; fallback?: string }
): string {
  const fallback = opts?.fallback ?? '';
  if (input == null || input === '') return fallback;
  const bs = dateToBsParts(input);
  if (!bs) return typeof input === 'string' ? input : fallback;

  const includeWeekday = opts?.includeWeekday !== false;
  if (opts?.script === 'ne') {
    const m = BS_MONTHS_NE[bs.month - 1] || '';
    const d = toNepaliDigits(bs.day);
    const y = toNepaliDigits(bs.year);
    const w = WEEKDAYS_NE[bs.weekday] || '';
    return includeWeekday ? `${m} ${d} गते, ${y} (${w})` : `${m} ${d} गते, ${y}`;
  }

  const m = BS_MONTHS_EN[bs.month - 1] || '';
  const w = WEEKDAYS_EN[bs.weekday] || '';
  return includeWeekday ? `${m} ${bs.day}, ${bs.year} (${w})` : `${m} ${bs.day}, ${bs.year}`;
}

/**
 * Formats a 24-hour time string (e.g. "20:00", "07:30", "19:00 NPT") to human-friendly 12-hour AM/PM ("8:00 PM", "7:30 AM").
 */
export function format24hTimeTo12h(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  // Already contains AM/PM — normalize spacing and remove trailing NPT
  const ampmMatch = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)(?:\s*npt)?$/i);
  if (ampmMatch) {
    const h = Number(ampmMatch[1]);
    const min = ampmMatch[2];
    const period = ampmMatch[3].toUpperCase();
    if (h >= 1 && h <= 12) return `${h}:${min} ${period}`;
  }
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*npt)?$/i);
  if (!m) return s.replace(/\s*NPT$/i, '').trim();
  const h24 = Number(m[1]);
  const min = m[2];
  if (!Number.isInteger(h24) || h24 < 0 || h24 > 23) return s;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${min} ${period}`;
}

/**
 * Formats a timestamp's time component in Asia/Kathmandu using 12-hour AM/PM format (e.g., "8:00 PM").
 */
export function formatKathmanduTime12h(input: Date | string | number | null | undefined): string {
  const kt = toKathmanduAdParts(input);
  if (!kt) return '';
  const period = kt.hour >= 12 ? 'PM' : 'AM';
  const h12 = kt.hour % 12 === 0 ? 12 : kt.hour % 12;
  const min = String(kt.minute).padStart(2, '0');
  return `${h12}:${min} ${period}`;
}

/**
 * Formats a full timestamp in Bikram Sambat + 12-hour AM/PM Nepal time:
 * e.g. `Poush 9, 2083 (Thursday), 8:00 PM`
 */
export function formatBsDateTime(
  input: Date | string | number | null | undefined,
  opts?: { script?: 'en' | 'ne'; includeWeekday?: boolean; fallback?: string }
): string {
  const fallback = opts?.fallback ?? 'Never';
  if (input == null || input === '') return fallback;
  const datePart = formatBsDate(input, { script: opts?.script, includeWeekday: opts?.includeWeekday, fallback: '' });
  const timePart = formatKathmanduTime12h(input);
  if (!datePart) return fallback;
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

/**
 * Converts Bikram Sambat date + 12-hour AM/PM Nepal time into an exact UTC ISO string
 * for database storage and scheduling.
 */
export function bsDateAnd12hTimeToUtcIso(
  bsYear: number,
  bsMonth1to12: number,
  bsDay: number,
  hour12: number,
  minute: number,
  ampm: 'AM' | 'PM'
): string | null {
  const adIsoDate = bsPartsToAdIsoDate(bsYear, bsMonth1to12, bsDay);
  if (!adIsoDate) return null;
  if (!Number.isInteger(hour12) || hour12 < 1 || hour12 > 12) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;

  let h24 = hour12 % 12;
  if (ampm === 'PM') h24 += 12;
  const hh = String(h24).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const d = new Date(`${adIsoDate}T${hh}:${mm}:00+05:45`);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/**
 * Helper to get today's BS date parts in Asia/Kathmandu.
 */
export function todayBsParts(): BsDateParts {
  return dateToBsParts(new Date()) || { year: 2083, month: 9, day: 9, weekday: 4 };
}

/**
 * Formats Orientation Date + Start–End Time in Bikram Sambat and 12-hour AM/PM:
 * e.g. `Poush 12, 2083 (Sunday), 7:00 PM – 8:00 PM`
 */
export function formatOrientationDateTimeRange(
  adDate: string | null | undefined,
  startTime24: string | null | undefined,
  endTime24?: string | null | undefined
): string {
  const dateStr = (adDate || '').trim();
  const bsDate = dateStr ? formatBsDate(dateStr, { includeWeekday: true, fallback: dateStr }) : '';
  const start12 = format24hTimeTo12h(startTime24 || '');
  const end12 = format24hTimeTo12h(endTime24 || '');

  const timeRange = start12 && end12 ? `${start12} – ${end12}` : start12;
  if (bsDate && timeRange) return `${bsDate}, ${timeRange}`;
  if (bsDate) return bsDate;
  if (timeRange) return timeRange;
  return 'Confirmed via GyanHub';
}
