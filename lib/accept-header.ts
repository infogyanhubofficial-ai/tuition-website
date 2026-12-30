/**
 * RFC 9110 Accept-header compatibility check for JSON API endpoints.
 *
 * Proxies and CDNs (such as Netlify Edge/CDN) frequently normalize or rewrite
 * browser `Accept` headers (e.g. `application/json, text/plain, *\/*` or
 * `text/html,application/xhtml+xml,*\/\*;q=0.8` or empty string). Strict equality
 * checks like `["*\/*", "application/json"].includes(accept)` falsely reject valid
 * JSON requests with HTTP 406 on those platforms.
 */
export function acceptsJson(acceptHeader: string | null | undefined): boolean {
  if (!acceptHeader || !acceptHeader.trim()) return true;
  const parts = acceptHeader.toLowerCase().split(",");
  return parts.some((part) => {
    const segments = part
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    const media = segments[0];
    if (!media) return false;
    const qSegment = segments.find((s) => s.startsWith("q="));
    if (qSegment) {
      const qVal = Number(qSegment.slice(2));
      if (Number.isFinite(qVal) && qVal <= 0) return false;
    }
    return (
      media === "*/*" ||
      media === "application/json" ||
      media === "application/*"
    );
  });
}
