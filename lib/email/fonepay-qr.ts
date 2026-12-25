/**
 * Official GyanHub Fonepay QR asset URLs and pre-filled payment screenshot mailto builder
 * for Remaining Payment Reminder (M2) emails and live composer previews.
 */

export const FONEPAY_QR_PREVIEW_URL =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg';

export const FONEPAY_QR_DOWNLOAD_URL =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg?download=GyanHubQR.jpeg';

export function buildBookingReference(orderId?: string | null): string {
  const clean = String(orderId || '').trim();
  if (!clean || clean === 'sample') return 'GH-BOOKING-REF';
  return `GH-${clean.slice(0, 8).toUpperCase()}`;
}

export function buildPaymentScreenshotMailto(input: {
  studentName?: string | null;
  courseName?: string | null;
  batchName?: string | null;
  outstandingAmount?: string | number | null;
  bookingReference?: string | null;
}): string {
  const student = String(input.studentName || 'Student').trim();
  const course = String(input.courseName || 'GyanHub Course').trim();
  const batch = String(input.batchName || '').trim();
  const due = String(input.outstandingAmount ?? '').trim();
  const ref = String(input.bookingReference || 'GH-BOOKING-REF').trim();

  const subject = `Payment Screenshot - ${course}${batch ? ` (${batch})` : ''} [Ref: ${ref}]`;
  const bodyLines = [
    'Hello GyanHub Accounts Team,',
    '',
    'I have completed my remaining fee payment via Fonepay QR. Please find my payment screenshot attached.',
    '',
    `Student Name: ${student}`,
    `Course: ${course}`,
    ...(batch ? [`Batch: ${batch}`] : []),
    ...(due ? [`Amount Paid (NPR): ${due}`] : []),
    `Booking Reference: ${ref}`,
    '',
    'Thank you,',
    student,
  ];

  return `mailto:admin@gyanhub.com.np?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    bodyLines.join('\n')
  )}`;
}
