import { NextRequest, NextResponse } from 'next/server';
import { kathmanduLocalToUtcIso } from '@/lib/email/normalize';

function escapeIcs(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .slice(0, 240);
}

function toIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generates an RFC 5545 .ics calendar file for M1 Orientation Reminders.
 * Public, stateless, zero private student data.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const title = (sp.get('title') || 'GyanHub Course Orientation').trim().slice(0, 120);
  const startRaw = (sp.get('start') || '').trim();
  const durationMin = Math.min(240, Math.max(15, Number(sp.get('duration') || 60)));
  const location = (sp.get('location') || 'GyanHub Online / Kathmandu').trim().slice(0, 160);
  const description = (sp.get('description') || 'GyanHub orientation session. WhatsApp support: +977 9763695665.').trim().slice(0, 300);

  const utcIso = kathmanduLocalToUtcIso(startRaw);
  if (!utcIso) {
    return NextResponse.json({ error: 'Invalid start datetime (expected YYYY-MM-DDTHH:mm in Asia/Kathmandu)' }, { status: 400 });
  }

  const startDate = new Date(utcIso);
  const endDate = new Date(startDate.getTime() + durationMin * 60_000);
  const now = new Date();
  const uid = `gyanhub-orientation-${startDate.getTime()}@gyanhub.com.np`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GyanHub Pvt. Ltd.//Orientation Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsUtc(now)}`,
    `DTSTART:${toIcsUtc(startDate)}`,
    `DTEND:${toIcsUtc(endDate)}`,
    `SUMMARY:${escapeIcs(title)}`,
    `LOCATION:${escapeIcs(location)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  return new NextResponse(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="gyanhub-orientation.ics"',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
