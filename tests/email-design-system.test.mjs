import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_EMAIL_TEMPLATES } from '../lib/email/default-templates.ts';
import { renderBrandedEmail } from '../lib/email/design-system.ts';

test('all 12 GyanHub default templates render cleanly with branding, dark mode, preheader, and zero broken links', () => {
  assert.equal(DEFAULT_EMAIL_TEMPLATES.length, 12);

  for (const tpl of DEFAULT_EMAIL_TEMPLATES) {
    const out = renderBrandedEmail({
      subjectTemplate: tpl.subject_template,
      htmlBodyTemplate: tpl.html_template,
      textBodyTemplate: tpl.text_template,
      preheaderTemplate: tpl.preheader_template,
      badgeText: tpl.badgeText,
      badgeTone: tpl.badgeTone,
      senderType: tpl.sender_type,
      includeActivityDisclaimer: tpl.includeActivityDisclaimer,
      variables: tpl.sample_variables,
    });

    assert.equal(out.missingPlaceholders.length, 0, `${tpl.slug} missing: ${out.missingPlaceholders.join(',')}`);
    assert.equal(out.brokenLinks.length, 0, `${tpl.slug} broken links: ${out.brokenLinks.join(',')}`);
    assert.match(out.html, /https:\/\/www\.gyanhub\.com\.np\/logo\.png/, `${tpl.slug} must include official logo`);
    assert.match(out.html, /Learn Today, Lead Tomorrow\./, `${tpl.slug} must include tagline`);
    assert.match(out.html, /\+977 9763695665/, `${tpl.slug} must include WhatsApp support`);
    assert.match(out.html, /prefers-color-scheme:\s*dark/, `${tpl.slug} must include dark-mode CSS`);
    assert.ok(out.preheader.length > 10, `${tpl.slug} must have descriptive preheader`);
    assert.ok(out.text.length > 40, `${tpl.slug} must have plain-text fallback`);

    if (tpl.includeActivityDisclaimer) {
      assert.match(out.html, /It is not a tax invoice or accounting document/i, `${tpl.slug} must include Activity Record disclaimer`);
    }
    if (tpl.sender_type === 'marketing') {
      assert.match(out.html, /Unsubscribe/i, `${tpl.slug} marketing template must include Unsubscribe link`);
    }
  }
});

test('edge cases: empty optional orientation, long course name, large NPR amount, and XSS escaping', () => {
  const a1 = DEFAULT_EMAIL_TEMPLATES.find((t) => t.slug === 'a1_booking_confirmed_due');
  assert.ok(a1);
  const out = renderBrandedEmail({
    subjectTemplate: a1.subject_template,
    htmlBodyTemplate: a1.html_template,
    textBodyTemplate: a1.text_template,
    preheaderTemplate: a1.preheader_template,
    badgeText: a1.badgeText,
    badgeTone: a1.badgeTone,
    senderType: a1.sender_type,
    includeActivityDisclaimer: a1.includeActivityDisclaimer,
    variables: {
      ...a1.sample_variables,
      student_name: '<script>alert(1)</script>Sita Gurung',
      course_name: 'Advanced Structural Earthquake Engineering, ETABS, SAFE, Revit BIM & Nepal Building Code Professional Diploma Program (2027 Cohort)',
      orientation_line_html: '',
      orientation_line_text: '',
      agreed_amount: '1,250,000',
      received_amount: '500,000',
      outstanding_amount: '750,000',
    },
  });

  assert.equal(out.missingPlaceholders.length, 0);
  assert.doesNotMatch(out.html, /<script>/i);
  assert.match(out.html, /NPR 750,000/);
});

test('public/bimi-logo.svg is compliant SVG Tiny 1.2 PS', () => {
  const svg = fs.readFileSync(path.join(process.cwd(), 'public', 'bimi-logo.svg'), 'utf8');
  assert.match(svg, /version="1\.2"/);
  assert.match(svg, /baseProfile="tiny-ps"/);
  assert.match(svg, /viewBox="0 0 512 512"/);
  assert.match(svg, /<title>GyanHub<\/title>/);
  assert.doesNotMatch(svg, /<script|foreignObject|xlink:href=/i);
});
