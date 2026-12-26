const SUPABASE_PUBLIC_STORAGE_PREFIX =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/";

/**
 * Emergency reversible kill-switch for Vercel Image Transformations.
 * Default is false (selective 31-day WebP optimization active).
 * Set NEXT_PUBLIC_DIRECT_STORAGE_IMAGES=1 in Vercel Env Vars to serve
 * pre-compressed public Supabase Storage WebP catalog assets directly
 * without consuming Vercel Image Transformations (0 DB changes, 100% reversible).
 */
export function isDirectPublicImageFallbackEnabled(
  envVal: string | undefined = process.env.NEXT_PUBLIC_DIRECT_STORAGE_IMAGES
): boolean {
  return envVal === "1" || envVal === "true";
}

export function shouldBypassVercelOptimizer(
  src?: string | null,
  envVal: string | undefined = process.env.NEXT_PUBLIC_DIRECT_STORAGE_IMAGES
): boolean {
  if (!src || !isDirectPublicImageFallbackEnabled(envVal)) return false;
  return src.startsWith(SUPABASE_PUBLIC_STORAGE_PREFIX);
}

/**
 * Stamps or updates a stable `?v=<epochSec>` version query param on a public
 * Supabase Storage catalog image URL ONLY when an admin explicitly updates or
 * refreshes a course/instructor image (never called on render; never touches
 * certificate URLs). Ensures 31-day CDN cache TTL never serves a stale cover
 * after overwriting the same filename in Supabase Storage.
 */
export function stampStableImageVersion(
  url?: string | null,
  versionToken: number | string = Math.floor(Date.now() / 1000)
): string | null {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith(SUPABASE_PUBLIC_STORAGE_PREFIX)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.set("v", String(versionToken));
    return parsed.toString();
  } catch {
    return trimmed;
  }
}
