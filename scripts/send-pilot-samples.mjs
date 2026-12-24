#!/usr/bin/env node
/**
 * GyanHub Milestone 12 Controlled Pilot Sample Sender.
 * Sends all 9 representative synthetic templates (A1-A5 transactional via Resend,
 * M1-M2 service via Resend, M3-M4 marketing via Brevo) ONLY to infogyanhubofficial@gmail.com.
 * Zero database mutations. Reads rotated keys from process.env only.
 */

const APPROVED_INBOX = 'infogyanhubofficial@gmail.com';
const REPLY_TO = 'admin@gyanhub.com.np';
const SITE = 'https://gyanhub.com.np';

const samples = [
  {
    code: 'A1',
    provider: 'resend',
    subject: '[PILOT A1] Your Civil Engineering License Prep booking is confirmed | GyanHub',
    html: `<p>Dear Aarav Sharma,</p><p>Your seat for <strong>Civil Engineering License Prep</strong> is confirmed.</p><ul><li><strong>Batch:</strong> Batch 12</li><li><strong>Mode:</strong> Live Online</li><li><strong>Start Date:</strong> 2026-12-28</li><li><strong>Agreed Service Amount:</strong> NPR 15,000</li><li><strong>Verified Amount Received:</strong> NPR 5,000</li><li><strong>Outstanding Amount:</strong> NPR 10,000</li></ul><p>Please complete your remaining payment of NPR 10,000 after the orientation session.</p><p><a href="${SITE}/dashboard">View Customer Activity Record</a> &nbsp;|&nbsp; <a href="${SITE}/order">Pay Remaining Amount</a></p><p>WhatsApp support: 9763695665.</p><p style="font-size:12px;color:#64748b;">This is an informational record of customer activities and payment status with GyanHub. It is not a tax invoice or accounting document.</p>`,
  },
  {
    code: 'A2',
    provider: 'resend',
    subject: '[PILOT A2] You are fully enrolled in Civil Engineering License Prep | GyanHub',
    html: `<p>Dear Aarav Sharma,</p><p>Your full payment has been verified and you are now <strong>fully enrolled</strong> in <strong>Civil Engineering License Prep</strong>.</p><ul><li><strong>Batch:</strong> Batch 12</li><li><strong>Start Date:</strong> 2026-12-28</li><li><strong>Verified Amount Received:</strong> NPR 15,000</li></ul><p><a href="${SITE}/dashboard">View Customer Activity Record</a></p><p>If you have not been added to the official WhatsApp group within 24 hours of the course start date, please WhatsApp us at 9763695665.</p>`,
  },
  {
    code: 'A3',
    provider: 'resend',
    subject: '[PILOT A3] Your AutoCAD + Revit Recorded Bundle access is ready | GyanHub',
    html: `<p>Dear Aarav Sharma,</p><p>Your verified purchase for <strong>AutoCAD + Revit Recorded Bundle</strong> is active and ready to watch.</p><ul><li><strong>Payment Status:</strong> Verified (NPR 6,500)</li><li><strong>Access:</strong> Active in your GyanHub Student Dashboard</li></ul><p><a href="${SITE}/dashboard">Open My Recordings</a> &nbsp;|&nbsp; <a href="${SITE}/dashboard">View Customer Activity Record</a></p>`,
  },
  {
    code: 'A4',
    provider: 'resend',
    subject: '[PILOT A4] Welcome to GyanHub!',
    html: `<p>Dear Aarav Sharma,</p><p>Welcome to <strong>GyanHub</strong>! Your account is ready.</p><p><a href="${SITE}/dashboard">Open Student Dashboard</a> &nbsp;|&nbsp; <a href="${SITE}">Visit GyanHub</a></p><p>Want batch dates and upcoming offers? You can opt in anytime from your email preferences.</p><p><a href="${SITE}/email-preferences">Manage Email Preferences</a></p>`,
  },
  {
    code: 'A5',
    provider: 'resend',
    subject: '[PILOT A5] Congratulations! Your Revit BIM Modeling certificate is ready | GyanHub',
    html: `<p>Congratulations <strong>Aarav Sharma</strong>!</p><p>Your GyanHub certificate for <strong>Revit BIM Modeling</strong> is now ready.</p><ul><li><strong>Certificate Number:</strong> GH-2026-SAMPLE-001</li><li><strong>Issue Date:</strong> 2026-12-24</li></ul><p><a href="${SITE}/dashboard">View / Download Certificate</a> &nbsp;|&nbsp; <a href="${SITE}/certificate">Verify Certificate</a></p>`,
  },
  {
    code: 'M1',
    provider: 'resend',
    subject: '[PILOT M1] Orientation Reminder: Civil Engineering License Prep (Batch 12) | GyanHub',
    html: `<p>Dear Aarav Sharma,</p><p>Reminder for your upcoming <strong>Civil Engineering License Prep</strong> orientation session.</p><ul><li><strong>Batch:</strong> Batch 12</li><li><strong>Mode:</strong> Live Online</li><li><strong>Date &amp; Time:</strong> 2026-12-27, 7:00 PM NPT</li><li><strong>Meeting Link:</strong> Provided via official batch group</li></ul><p>WhatsApp support: 9763695665.</p>`,
  },
  {
    code: 'M2',
    provider: 'resend',
    subject: '[PILOT M2] Payment Reminder: NPR 10,000 due for Civil Engineering License Prep | GyanHub',
    html: `<p>Dear Aarav Sharma,</p><p>Friendly reminder regarding your remaining balance for <strong>Civil Engineering License Prep</strong> (Batch 12).</p><ul><li><strong>Agreed Fee:</strong> NPR 15,000</li><li><strong>Verified Received:</strong> NPR 5,000</li><li><strong>Outstanding:</strong> NPR 10,000</li></ul><p><a href="${SITE}/dashboard">View Customer Activity Record</a> &nbsp;|&nbsp; <a href="${SITE}/order">Pay Remaining Amount</a></p>`,
  },
  {
    code: 'M3',
    provider: 'brevo',
    subject: '[PILOT M3] New Live Online Batch: ETABS & Structural Design | GyanHub',
    html: `<p>Namaste Aarav Sharma,</p><p>Enrollment is now open for our upcoming live online batch of <strong>ETABS &amp; Structural Design</strong>.</p><ul><li><strong>Start Date:</strong> 2027-01-05</li><li><strong>Timing:</strong> 7:00 PM – 8:30 PM NPT</li><li><strong>Fee:</strong> NPR 8,500 (Early-bird offer)</li></ul><p><a href="${SITE}/onlinecourse">View Syllabus &amp; Enroll</a></p><p style="font-size:12px;color:#64748b;">You are receiving this because you opted into GyanHub course updates. <a href="${SITE}/email-preferences">Unsubscribe / Preferences</a></p>`,
  },
  {
    code: 'M4',
    provider: 'brevo',
    subject: '[PILOT M4] New Physical Class in Kathmandu: Surveying & Total Station | GyanHub',
    html: `<p>Namaste Aarav Sharma,</p><p>Join our upcoming in-person physical class in Kathmandu for <strong>Surveying &amp; Total Station</strong>.</p><ul><li><strong>Venue:</strong> GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu</li><li><strong>Start &amp; Timing:</strong> 2027-01-10 (Morning 7:00 AM)</li><li><strong>Fee:</strong> NPR 12,000</li></ul><p><a href="${SITE}/offline-class">Reserve Your Seat</a></p><p style="font-size:12px;color:#64748b;">You are receiving this because you opted into GyanHub course updates. <a href="${SITE}/email-preferences">Unsubscribe / Preferences</a></p>`,
  },
];

async function sendOne(item) {
  if (item.provider === 'resend') {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY not set');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'GyanHub <admin@gyanhub.com.np>',
        to: [APPROVED_INBOX],
        reply_to: REPLY_TO,
        subject: item.subject,
        html: item.html,
      }),
    });
    const body = await res.json().catch(() => ({}));
    return { code: item.code, provider: 'resend', status: res.status, id: body.id || null, error: body.message || null };
  }

  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error('BREVO_API_KEY not set');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'GyanHub', email: 'info@gyanhub.com.np' },
      to: [{ email: APPROVED_INBOX }],
      replyTo: { email: REPLY_TO },
      subject: item.subject,
      htmlContent: item.html,
      tags: ['gh-pilot-sample', item.code.toLowerCase()],
    }),
  });
  const body = await res.json().catch(() => ({}));
  return { code: item.code, provider: 'brevo', status: res.status, id: body.messageId || null, error: body.message || null };
}

const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const onlySet = onlyArg ? new Set(onlyArg.split(',').map((s) => s.trim().toUpperCase())) : null;
const selected = onlySet ? samples.filter((s) => onlySet.has(s.code)) : samples;

const results = [];
for (const s of selected) {
  results.push(await sendOne(s));
  await new Promise((r) => setTimeout(r, 600));
}
console.log(JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.status < 200 || r.status >= 300);
process.exitCode = failed.length === 0 ? 0 : 1;
