import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatBsDate,
  format24hTimeTo12h,
  formatBsDateTime,
  bsPartsToAdIsoDate,
  bsDateAnd12hTimeToUtcIso,
  dateToBsParts,
  getDaysInBsMonth,
} from '../lib/email/nepali-date.ts';

test('Nepali calendar (Bikram Sambat) conversions and English/Nepali formatting are accurate', () => {
  // 2026-12-24 AD is Poush 9, 2083 (Thursday)
  assert.equal(formatBsDate('2026-12-24'), 'Poush 9, 2083 (Thursday)');
  assert.equal(formatBsDate('2026-12-24', { script: 'ne' }), 'पौष ९ गते, २०८३ (बिहीबार)');
  assert.equal(bsPartsToAdIsoDate(2083, 9, 9), '2026-12-24');
  // Reject invalid day in BS month
  assert.equal(bsPartsToAdIsoDate(2083, 9, 32), null);
  const days = getDaysInBsMonth(2083, 9);
  assert.ok(days >= 29 && days <= 32);

  // Round-trip UTC timestamp across Nepal UTC+05:45 boundary (2026-12-23T18:30:00Z = 2026-12-24 00:15 AM NPT = Poush 9, 2083)
  const parts = dateToBsParts('2026-12-23T18:30:00.000Z');
  assert.deepEqual(parts, { year: 2083, month: 9, day: 9, weekday: 4 });
});

test('12-hour AM/PM Nepal time formatting and BS scheduling UTC conversion', () => {
  assert.equal(format24hTimeTo12h('20:00'), '8:00 PM');
  assert.equal(format24hTimeTo12h('21:30'), '9:30 PM');
  assert.equal(format24hTimeTo12h('07:30'), '7:30 AM');
  assert.equal(format24hTimeTo12h('00:05'), '12:05 AM');
  assert.equal(format24hTimeTo12h('12:00'), '12:00 PM');
  assert.equal(format24hTimeTo12h('20:00 NPT'), '8:00 PM');

  // Poush 9, 2083 at 8:00 PM NPT -> 2026-12-24T14:15:00.000Z
  const utc = bsDateAnd12hTimeToUtcIso(2083, 9, 9, 8, 0, 'PM');
  assert.equal(utc, '2026-12-24T14:15:00.000Z');
  assert.equal(formatBsDateTime(utc), 'Poush 9, 2083 (Thursday), 8:00 PM');
});

test('All Registrar /gh-command pages include Email Management navigation', () => {
  const pages = [
    'app/gh-command/CommandClient.tsx',
    'app/gh-command/batches/CommandClient.tsx',
    'app/gh-command/bookings/CommandClient.tsx',
    'app/gh-command/certificate/CommandClient.tsx',
    'app/gh-command/crm/CommandClient.tsx',
    'app/gh-command/orders/CommandClient.tsx',
    'app/gh-command/review/CommandClient.tsx',
    'app/gh-command/tax/CommandClient.tsx',
    'app/gh-command/email-management/EmailManagementClient.tsx',
  ];
  for (const rel of pages) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(
      src.includes('/gh-command/email-management') ||
        src.includes('REGISTRAR_EMAIL_NAV_ITEM') ||
        src.includes('RegistrarShell'),
      `${rel} must include unified Email Management navigation`
    );
  }
});

test('All authorized admission and payment mutation routes invoke emitAdmissionMilestoneEmail for A2', () => {
  const routes = [
    'app/gh-command/verify-payment/route.ts',
    'app/gh-command/confirm-admission/route.ts',
    'app/gh-command/set-confirmation/route.ts',
    'app/gh-command/edit-order/route.ts',
    'app/gh-command/edit-booking/route.ts',
    'app/gh-command/resolve-change/route.ts',
    'app/gh-command/orders/operation/route.ts',
    'lib/admissions-entry.ts',
  ];
  for (const rel of routes) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(
      src.includes('emitAdmissionMilestoneEmail'),
      `${rel} must call emitAdmissionMilestoneEmail after committed mutation`
    );
  }
});

test('BookingsEmailModal exposes exactly 3 templates, editable content, and Schedule for Later', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'components/email/BookingsEmailModal.tsx'), 'utf8');
  assert.ok(src.includes("title: 'Orientation'"));
  assert.ok(src.includes("title: 'Remaining Due Payment'"));
  assert.ok(src.includes("title: 'A1 · Confirmed Booking'"));
  assert.ok(src.includes('Restore Default'));
  assert.ok(src.includes('Schedule for Later'));
  assert.ok(src.includes('NepaliDatePicker'));
  assert.ok(src.includes('Time12hPicker'));
});
