import sanitizeHtml from 'sanitize-html';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

const TRUSTED_HTML_KEYS = new Set(['orientation_line_html', 'review_cta_html']);

function sanitizeInnerHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li',
      'a', 'h1', 'h2', 'h3', 'h4', 'div', 'span', 'table', 'thead',
      'tbody', 'tr', 'th', 'td', 'hr', 'blockquote', 'img',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'style'],
      img: ['src', 'alt', 'width', 'height', 'style', 'border'],
      p: ['style', 'class'],
      div: ['style', 'class'],
      span: ['style', 'class'],
      h1: ['style', 'class'],
      h2: ['style', 'class'],
      h3: ['style', 'class'],
      ul: ['style', 'class'],
      ol: ['style', 'class'],
      li: ['style', 'class'],
      hr: ['style'],
      table: ['style', 'class', 'role', 'cellpadding', 'cellspacing', 'border', 'width', 'align', 'bgcolor'],
      thead: ['style'],
      tbody: ['style'],
      tr: ['style', 'bgcolor'],
      td: ['style', 'class', 'width', 'align', 'valign', 'bgcolor', 'colspan'],
      th: ['style', 'class', 'width', 'align', 'valign', 'bgcolor', 'colspan'],
    },
    allowedSchemes: ['https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
    },
  });
}

function renderInner(
  subjectTemplate: string,
  htmlTemplate: string,
  textTemplate: string,
  variables: Record<string, string | number | null | undefined>
) {
  const getVal = (key: string) => {
    const v = variables[key];
    return v === null || v === undefined ? '' : String(v);
  };
  const subject = sanitizeHeaderValue(
    subjectTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => getVal(k))
  );
  const rawHtml = htmlTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
    const val = getVal(k);
    return TRUSTED_HTML_KEYS.has(k) ? val : escapeHtml(val);
  });
  const html = sanitizeInnerHtml(rawHtml);
  const text = textTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => getVal(k));
  return { subject, html, text };
}

export type BadgeTone = 'navy' | 'green' | 'orange' | 'gold' | 'slate';

export interface BrandedEmailOptions {
  subjectTemplate: string;
  htmlBodyTemplate: string;
  textBodyTemplate: string;
  preheaderTemplate?: string;
  badgeText?: string;
  badgeTone?: BadgeTone;
  senderType: 'transactional' | 'marketing';
  includeActivityDisclaimer?: boolean;
  variables: Record<string, string | number | null | undefined>;
}

export interface RenderedBrandedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
  missingPlaceholders: string[];
  brokenLinks: string[];
}

export const BRAND = {
  navy: '#12326B',
  navyDeep: '#0C2350',
  orange: '#F26B1D',
  canvas: '#F7F9FC',
  cardBg: '#FFFFFF',
  border: '#DCE3ED',
  ink: '#111827',
  muted: '#5B6472',
  softBlue: '#EEF4FD',
  logoUrl: 'https://www.gyanhub.com.np/logo.png',
  siteUrl: 'https://www.gyanhub.com.np',
  whatsappUrl: 'https://wa.me/9779763695665',
  whatsappDisplay: '+977 9763695665',
  replyEmail: 'admin@gyanhub.com.np',
  location: 'Near Eyeplex Mall, New Baneshwor, Kathmandu, Nepal',
  tagline: 'Learn Today, Lead Tomorrow.',
} as const;

const BADGE_STYLES: Record<BadgeTone, { bg: string; fg: string; border: string }> = {
  navy: { bg: '#EEF4FD', fg: '#12326B', border: '#C2CEE0' },
  green: { bg: '#DCFCE7', fg: '#166534', border: '#BBF7D0' },
  orange: { bg: '#FFF7ED', fg: '#C2410C', border: '#FED7AA' },
  gold: { bg: '#FEF3C7', fg: '#92400E', border: '#FDE68A' },
  slate: { bg: '#F1F5F9', fg: '#334155', border: '#CBD5E1' },
};

export function extractPlaceholders(text: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    found.add(m[1]);
  }
  return Array.from(found);
}

export function detectBrokenLinks(html: string): string[] {
  const issues: string[] = [];
  const hrefRe = /href="([^"]*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || href === '#' || href.includes('{{') || href.includes('undefined') || href.includes('null')) {
      issues.push(href || '(empty href)');
    } else if (!/^https:\/\/|^mailto:/i.test(href)) {
      issues.push(href);
    }
  }
  return issues;
}

/**
 * Single canonical renderer shared by BOTH live delivery (lib/email/engine.ts)
 * and ERP Email Management live desktop/mobile previews.
 */
export function renderBrandedEmail(opts: BrandedEmailOptions): RenderedBrandedEmail {
  const allReferenced = new Set([
    ...extractPlaceholders(opts.subjectTemplate),
    ...extractPlaceholders(opts.htmlBodyTemplate),
    ...extractPlaceholders(opts.textBodyTemplate),
    ...extractPlaceholders(opts.preheaderTemplate || ''),
  ]);

  const missingPlaceholders: string[] = [];
  for (const key of allReferenced) {
    const val = opts.variables[key];
    // Optional HTML/text fragments like orientation_line_html can legitimately be empty
    if (key.endsWith('_optional') || key.startsWith('orientation_line_')) continue;
    if (val === undefined || val === null || String(val).trim() === '') {
      missingPlaceholders.push(key);
    }
  }

  const inner = renderInner(
    opts.subjectTemplate,
    opts.htmlBodyTemplate,
    opts.textBodyTemplate,
    opts.variables
  );

  const preheader = sanitizeHeaderValue(
    (opts.preheaderTemplate || inner.subject).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
      const v = opts.variables[k];
      return v === null || v === undefined ? '' : String(v);
    })
  );

  const tone = BADGE_STYLES[opts.badgeTone || 'navy'];
  const badgeHtml = opts.badgeText
    ? `<span style="display:inline-block;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;background-color:${tone.bg};color:${tone.fg};border:1px solid ${tone.border};">${escapeHtml(opts.badgeText)}</span>`
    : '';

  const unsubUrl = typeof opts.variables.unsubscribe_url === 'string' && opts.variables.unsubscribe_url
    ? opts.variables.unsubscribe_url
    : `${BRAND.siteUrl}/email-preferences`;
  const prefUrl = typeof opts.variables.preferences_url === 'string' && opts.variables.preferences_url
    ? opts.variables.preferences_url
    : `${BRAND.siteUrl}/email-preferences`;

  const marketingFooterHtml =
    opts.senderType === 'marketing'
      ? `<tr>
          <td style="padding:14px 28px 0 28px;text-align:center;font-size:12px;line-height:1.6;color:#5B6472;" class="gh-muted">
            You are receiving this email because you opted into GyanHub course updates.<br/>
            <a href="${escapeHtml(unsubUrl)}" style="color:#12326B;text-decoration:underline;font-weight:600;" class="gh-link">Unsubscribe</a>
            &nbsp;&middot;&nbsp;
            <a href="${escapeHtml(prefUrl)}" style="color:#12326B;text-decoration:underline;font-weight:600;" class="gh-link">Manage Email Preferences</a>
          </td>
        </tr>`
      : '';

  const disclaimerHtml = opts.includeActivityDisclaimer
    ? `<tr>
        <td style="padding:16px 28px 0 28px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:10px;" class="gh-subcard">
            <tr>
              <td style="padding:12px 14px;font-size:11.5px;line-height:1.55;color:#5B6472;" class="gh-muted">
                <strong style="color:#111827;" class="gh-ink">Informational Record Notice:</strong>
                This is an informational record of customer activities and payment status with GyanHub. It is not a tax invoice or accounting document. For official VAT bills, please contact GyanHub Administration.
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(inner.subject)}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body { margin:0; padding:0; width:100% !important; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; background-color:#F7F9FC; }
    img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
    table { border-collapse:collapse; mso-table-lspace:0pt; mso-table-rspace:0pt; }
    @media only screen and (max-width:620px) {
      .gh-container { width:100% !important; border-radius:0 !important; }
      .gh-pad { padding:20px 18px !important; }
      .gh-header-pad { padding:18px 18px !important; }
      .gh-btn { display:block !important; width:100% !important; text-align:center !important; box-sizing:border-box !important; }
    }
    @media (prefers-color-scheme: dark) {
      body, .gh-bg { background-color:#0B1220 !important; }
      .gh-card { background-color:#111B2E !important; border-color:#243452 !important; }
      .gh-subcard { background-color:#17233B !important; border-color:#2A3D61 !important; }
      .gh-ink { color:#F1F5F9 !important; }
      .gh-muted { color:#94A3B8 !important; }
      .gh-link { color:#93C5FD !important; }
      .gh-divider { border-color:#243452 !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F7F9FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;" class="gh-bg">
  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#F7F9FC;">
    ${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;" class="gh-bg">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #DCE3ED;border-radius:16px;overflow:hidden;" class="gh-container gh-card">
          <!-- Top Brand Accent Bar -->
          <tr>
            <td style="height:5px;background-color:#12326B;font-size:0;line-height:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="72%" style="height:5px;background-color:#12326B;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="28%" style="height:5px;background-color:#F26B1D;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Masthead with Official Logo -->
          <tr>
            <td style="padding:22px 28px 18px 28px;border-bottom:1px solid #E8EDF4;" class="gh-header-pad gh-divider">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${BRAND.siteUrl}" style="text-decoration:none;display:inline-block;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td valign="middle" style="padding-right:10px;">
                            <img src="${BRAND.logoUrl}" alt="GyanHub" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:8px;background-color:#FFFFFF;" />
                          </td>
                          <td valign="middle">
                            <div style="font-size:19px;font-weight:800;letter-spacing:-0.02em;color:#12326B;line-height:1.15;" class="gh-ink">Gyan<span style="color:#F26B1D;">Hub</span></div>
                            <div style="font-size:11.5px;color:#5B6472;margin-top:2px;" class="gh-muted">${BRAND.tagline}</div>
                          </td>
                        </tr>
                      </table>
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    ${badgeHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px 28px 10px 28px;font-size:15px;line-height:1.65;color:#111827;" class="gh-pad gh-ink">
              ${inner.html}
            </td>
          </tr>

          ${disclaimerHtml}

          <!-- Support Strip -->
          <tr>
            <td style="padding:22px 28px 20px 28px;" class="gh-pad">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EEF4FD;border:1px solid #C2CEE0;border-radius:12px;" class="gh-subcard">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.55;color:#12326B;" class="gh-ink">
                    <strong>Need help?</strong> Our student support team is here for you.<br/>
                    WhatsApp: <a href="${BRAND.whatsappUrl}" style="color:#12326B;font-weight:700;text-decoration:underline;" class="gh-link">${BRAND.whatsappDisplay}</a>
                    &nbsp;&middot;&nbsp;
                    Email: <a href="mailto:${BRAND.replyEmail}" style="color:#12326B;font-weight:700;text-decoration:underline;" class="gh-link">${BRAND.replyEmail}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${marketingFooterHtml}

          <!-- Company Footer -->
          <tr>
            <td style="padding:18px 28px 24px 28px;border-top:1px solid #E8EDF4;text-align:center;font-size:12px;line-height:1.6;color:#5B6472;" class="gh-pad gh-divider gh-muted">
              <strong style="color:#12326B;" class="gh-ink">GyanHub Pvt. Ltd.</strong> &middot; ${BRAND.tagline}<br/>
              ${BRAND.location}<br/>
              <a href="${BRAND.siteUrl}" style="color:#12326B;text-decoration:none;font-weight:600;" class="gh-link">www.gyanhub.com.np</a>
              &nbsp;&middot;&nbsp;
              <a href="mailto:${BRAND.replyEmail}" style="color:#12326B;text-decoration:none;" class="gh-link">${BRAND.replyEmail}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const footerText = [
    '',
    '---',
    `Need help? WhatsApp: ${BRAND.whatsappDisplay} (${BRAND.whatsappUrl}) | Email: ${BRAND.replyEmail}`,
    `GyanHub Pvt. Ltd. — ${BRAND.tagline}`,
    `${BRAND.location} | ${BRAND.siteUrl}`,
    opts.includeActivityDisclaimer
      ? 'Notice: Customer Activity Record is an informational record, not a tax invoice or accounting document. Direct official VAT requests to GyanHub Administration.'
      : '',
    opts.senderType === 'marketing'
      ? `Unsubscribe: ${unsubUrl} | Preferences: ${prefUrl}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const brokenLinks = detectBrokenLinks(html);

  return {
    subject: inner.subject,
    preheader,
    html,
    text: `${inner.text.trim()}\n${footerText}`,
    missingPlaceholders,
    brokenLinks,
  };
}
