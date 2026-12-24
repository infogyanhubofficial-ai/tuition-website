export interface OrientationCalendarInput {
  courseName: string;
  batchName?: string;
  /** Gregorian YYYY-MM-DD (converted from Nepali BS date picker) */
  adDate: string;
  /** 24-hour HH:MM in Asia/Kathmandu (selected via 12-hour AM/PM picker) */
  startTime24: string;
  /** 24-hour HH:MM in Asia/Kathmandu (selected via 12-hour AM/PM picker) */
  endTime24?: string;
  joinUrl?: string;
  venue?: string;
  instructions?: string;
}

/**
 * Validates and normalizes an orientation joining URL (e.g. Google Meet / Zoom / Maps).
 * Allows strictly http:// or https:// URLs; rejects javascript:, data:, and malformed inputs.
 */
export function sanitizeOrientationUrl(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function parseHhMm(raw: string | undefined, fallbackH: number, fallbackM: number): { h: number; m: number } {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return { h: fallbackH, m: fallbackM };
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(min) || min < 0 || min > 59) {
    return { h: fallbackH, m: fallbackM };
  }
  return { h, m: min };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function computeNepalStartEnd(adDate: string, startTime24: string, endTime24?: string): {
  startLocalToken: string;
  endLocalToken: string;
  startIsoLocal: string;
  durationMinutes: number;
  startHhMm: string;
  endHhMm: string;
} {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test((adDate || '').trim()) ? adDate.trim() : '2026-12-28';
  const st = parseHhMm(startTime24, 19, 0);
  const startHhMm = `${pad2(st.h)}:${pad2(st.m)}`;
  const startMs = Date.parse(`${safeDate}T${startHhMm}:00+05:45`);

  let endMs = startMs + 60 * 60 * 1000;
  let endHhMm = `${pad2((st.h + 1) % 24)}:${pad2(st.m)}`;
  let endDateStr = safeDate;

  if (endTime24 && /^\d{1,2}:\d{2}/.test(endTime24.trim())) {
    const et = parseHhMm(endTime24, (st.h + 1) % 24, st.m);
    const candidateHhMm = `${pad2(et.h)}:${pad2(et.m)}`;
    const candidateMs = Date.parse(`${safeDate}T${candidateHhMm}:00+05:45`);
    if (Number.isFinite(candidateMs) && candidateMs > startMs) {
      endMs = candidateMs;
      endHhMm = candidateHhMm;
    }
  } else {
    // Handle midnight rollover if start is 23:xx and default +1h crosses into next day
    const shifted = new Date(endMs + (5 * 60 + 45) * 60 * 1000);
    endDateStr = `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
    endHhMm = `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  }

  const durationMinutes = Math.min(360, Math.max(15, Math.round((endMs - startMs) / 60_000)));
  const startLocalToken = `${safeDate.replace(/-/g, '')}T${startHhMm.replace(':', '')}00`;
  const endLocalToken = `${endDateStr.replace(/-/g, '')}T${endHhMm.replace(':', '')}00`;

  return {
    startLocalToken,
    endLocalToken,
    startIsoLocal: `${safeDate}T${startHhMm}`,
    durationMinutes,
    startHhMm,
    endHhMm,
  };
}

/**
 * Generates a dynamic Google Calendar event creation URL using Asia/Kathmandu timezone.
 */
export function buildGoogleCalendarUrl(input: OrientationCalendarInput): string {
  const course = (input.courseName || 'GyanHub Course').trim();
  const batch = (input.batchName || '').trim();
  const title = batch ? `${course} Orientation (${batch}) — GyanHub` : `${course} Orientation — GyanHub`;

  const { startLocalToken, endLocalToken } = computeNepalStartEnd(
    input.adDate,
    input.startTime24,
    input.endTime24
  );

  const safeJoin = sanitizeOrientationUrl(input.joinUrl);
  const location = safeJoin || (input.venue || 'GyanHub Online / New Baneshwor, Kathmandu').trim();

  const detailLines: string[] = [
    `Course: ${course}`,
    batch ? `Batch: ${batch}` : '',
    safeJoin ? `Join Orientation: ${safeJoin}` : '',
    input.venue && !safeJoin ? `Venue: ${input.venue.trim()}` : '',
    input.instructions ? `Instructions: ${input.instructions.trim()}` : '',
    'Support (WhatsApp): +977 9763695665 | https://www.gyanhub.com.np',
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startLocalToken}/${endLocalToken}`,
    ctz: 'Asia/Kathmandu',
    location,
    details: detailLines.join('\n'),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generates the secondary .ics download fallback URL for Outlook, Apple Calendar, etc.
 */
export function buildIcsCalendarUrl(baseUrl: string, input: OrientationCalendarInput): string {
  const course = (input.courseName || 'GyanHub Course').trim();
  const batch = (input.batchName || '').trim();
  const title = batch ? `${course} Orientation (${batch}) - GyanHub` : `${course} Orientation - GyanHub`;
  const { startIsoLocal, durationMinutes } = computeNepalStartEnd(
    input.adDate,
    input.startTime24,
    input.endTime24
  );
  const safeJoin = sanitizeOrientationUrl(input.joinUrl);
  const location = safeJoin || (input.venue || 'GyanHub Online / New Baneshwor, Kathmandu').trim();
  const desc = [
    `Course: ${course}${batch ? ` (${batch})` : ''}`,
    safeJoin ? `Join Link: ${safeJoin}` : '',
    input.instructions ? input.instructions.trim() : '',
    'WhatsApp support: +977 9763695665',
  ]
    .filter(Boolean)
    .join(' | ');

  const params = new URLSearchParams({
    title,
    start: startIsoLocal,
    duration: String(durationMinutes),
    location,
    description: desc,
  });

  return `${baseUrl.replace(/\/$/, '')}/api/email/calendar?${params.toString()}`;
}
