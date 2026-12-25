/**
 * Canonical certificate URLs and CTA builders for GyanHub certificate emails
 * and verification pages.
 *
 * Guarantees:
 * 1. Download Certificate links NEVER expose raw private Supabase Storage URLs
 *    (which return 404 NoSuchBucket because the `certificates` bucket is private).
 *    They always route through our server-authenticated `/certificate/<code>/download`
 *    endpoint.
 * 2. Add to LinkedIn generates a valid LinkedIn Add-to-Profile certification URL
 *    pre-filled with GyanHub, course name, issue date, certificate code, and
 *    verification URL, plus links to GyanHub's official LinkedIn company page.
 * 3. Write a Course Review dynamically targets `/review/[syllabus_id]` using the
 *    certificate's actual positive integer `syllabus_id`, and cleanly omits the
 *    CTA when `syllabus_id` is absent or invalid (never hardcoding a review URL
 *    or substituting batch_id/certificate_id/order_id).
 */

export const DEFAULT_SITE_URL = 'https://www.gyanhub.com.np';
export const GYANHUB_LINKEDIN_COMPANY_URL = 'https://www.linkedin.com/company/gyanhub';

function normalizeBaseUrl(baseUrl?: string | null): string {
  const raw = String(baseUrl || process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).trim();
  return raw.replace(/\/+$/, '') || DEFAULT_SITE_URL;
}

export function buildCertificateVerifyUrl(
  certificateCode: string | null | undefined,
  baseUrl?: string | null
): string {
  const base = normalizeBaseUrl(baseUrl);
  const code = String(certificateCode || '').trim();
  if (!code) return `${base}/certificate`;
  return `${base}/certificate/${encodeURIComponent(code)}`;
}

export function buildCertificateDownloadUrl(
  certificateCode: string | null | undefined,
  baseUrl?: string | null
): string {
  const base = normalizeBaseUrl(baseUrl);
  const code = String(certificateCode || '').trim();
  if (!code) return `${base}/certificate`;
  return `${base}/certificate/${encodeURIComponent(code)}/download`;
}

/**
 * Prevents raw Supabase Storage `/storage/v1/object/public/certificates/...`
 * or relative bucket paths from ever leaking into emails.
 */
export function resolveSafeCertificateDownloadUrl(
  candidateUrl: string | null | undefined,
  certificateCode: string | null | undefined,
  baseUrl?: string | null
): string {
  const code = String(certificateCode || '').trim();
  if (code) {
    return buildCertificateDownloadUrl(code, baseUrl);
  }
  const raw = String(candidateUrl || '').trim();
  if (
    raw &&
    /^https?:\/\//i.test(raw) &&
    !/\/storage\/v1\/object\/(?:public|authenticated|sign)\/certificates\//i.test(raw)
  ) {
    return raw;
  }
  return `${normalizeBaseUrl(baseUrl)}/certificate`;
}

export function parseValidSyllabusId(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(num) || num <= 0 || num > 2147483647) return null;
  return num;
}

export function buildCourseReviewUrl(
  syllabusId: unknown,
  baseUrl?: string | null
): string {
  const id = parseValidSyllabusId(syllabusId);
  if (id === null) return '';
  return `${normalizeBaseUrl(baseUrl)}/review/${id}`;
}

export function buildLinkedInAddCredentialUrl(input: {
  courseName?: string | null;
  certificateCode?: string | null;
  issueDate?: string | null;
  verifyUrl?: string | null;
  baseUrl?: string | null;
}): string {
  const code = String(input.certificateCode || '').trim();
  const verifyUrl =
    String(input.verifyUrl || '').trim() ||
    buildCertificateVerifyUrl(code, input.baseUrl);
  const name = String(input.courseName || '').trim() || 'Professional Certification';

  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name,
    organizationName: 'GyanHub',
    certUrl: verifyUrl,
  });
  if (code) {
    params.set('certId', code);
  }
  if (input.issueDate) {
    const parsed = new Date(input.issueDate);
    if (Number.isFinite(parsed.getTime())) {
      params.set('issueYear', String(parsed.getUTCFullYear()));
      params.set('issueMonth', String(parsed.getUTCMonth() + 1));
    }
  }
  return `https://www.linkedin.com/profile/add?${params.toString()}`;
}

export function buildCourseReviewCtaHtml(reviewUrl: string): string {
  if (!reviewUrl || !/^https?:\/\/[^"'\s<>]+$/i.test(reviewUrl)) return '';
  const safeUrl = reviewUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EEF4FD;border:1px solid #BFDBFE;border-radius:12px;margin:16px 0 14px 0;" class="gh-subcard">
  <tr>
    <td style="padding:14px 18px;">
      <div style="font-size:13.5px;font-weight:700;color:#12326B;margin-bottom:4px;" class="gh-ink">Enjoyed learning with GyanHub?</div>
      <div style="font-size:13px;line-height:1.5;color:#334155;margin-bottom:12px;" class="gh-muted">Your feedback helps future learners choose the right course and helps our instructors improve.</div>
      <a href="${safeUrl}" class="gh-btn" style="display:inline-block;padding:11px 20px;background-color:#12326B;color:#FFFFFF;font-size:13.5px;font-weight:700;text-decoration:none;border-radius:9px;">
        Write a Course Review &rarr;
      </a>
    </td>
  </tr>
</table>`;
}

export function buildCourseReviewCtaText(reviewUrl: string): string {
  if (!reviewUrl) return '';
  return `\nWrite a Course Review: ${reviewUrl}`;
}

export function buildCertificateEmailVariables(input: {
  certificateCode?: string | null;
  courseName?: string | null;
  issueDateIso?: string | null;
  syllabusId?: unknown;
  candidateDownloadUrl?: string | null;
  candidateVerifyUrl?: string | null;
  baseUrl?: string | null;
}) {
  const base = normalizeBaseUrl(input.baseUrl);
  const code = String(input.certificateCode || '').trim();
  const downloadUrl = resolveSafeCertificateDownloadUrl(
    input.candidateDownloadUrl,
    code,
    base
  );
  const verifyUrl =
    String(input.candidateVerifyUrl || '').trim() ||
    buildCertificateVerifyUrl(code, base);
  const linkedinUrl = buildLinkedInAddCredentialUrl({
    courseName: input.courseName,
    certificateCode: code,
    issueDate: input.issueDateIso,
    verifyUrl,
    baseUrl: base,
  });
  const reviewUrl = buildCourseReviewUrl(input.syllabusId, base);

  return {
    download_url: downloadUrl,
    certificate_download_url: downloadUrl,
    verify_url: verifyUrl,
    certificate_verify_url: verifyUrl,
    linkedin_url: linkedinUrl,
    linkedin_company_url: GYANHUB_LINKEDIN_COMPANY_URL,
    review_url: reviewUrl,
    review_cta_html: buildCourseReviewCtaHtml(reviewUrl),
    review_cta_text: buildCourseReviewCtaText(reviewUrl),
  };
}
