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
  const parts = acceptHeader
    .toLowerCase()
    .split(",")
    .map((part) => {
      const segments = part
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      const media = segments[0] ?? "";
      const qSegment = segments.find((s) => s.startsWith("q="));
      let q = 1;
      if (qSegment) {
        const parsed = Number(qSegment.slice(2));
        if (Number.isFinite(parsed)) q = parsed;
      }
      return { media, q };
    })
    .filter((item) => Boolean(item.media));

  // RFC 9110 specificity precedence: exact application/json overrides application/*, which overrides */*
  const exact = parts.filter((p) => p.media === "application/json");
  if (exact.length > 0) return exact.some((p) => p.q > 0);

  const typeWildcard = parts.filter((p) => p.media === "application/*");
  if (typeWildcard.length > 0) return typeWildcard.some((p) => p.q > 0);

  const anyWildcard = parts.filter((p) => p.media === "*/*");
  if (anyWildcard.length > 0) return anyWildcard.some((p) => p.q > 0);

  return false;
}
