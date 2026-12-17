const TRAILING_SLASH_RE = /\/$/;
const LOCAL_ORIGIN_RE =
  /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/iu;

/** Canonical site origin for JSON-LD, canonical URLs, and OG tags. */
export const resolveSiteOrigin = (): string => {
  const fromEnv = import.meta.env.VITE_SITE_URL?.trim().replace(
    TRAILING_SLASH_RE,
    ""
  );
  // A localhost value baked into a production build must not become the origin.
  if (fromEnv && (import.meta.env.DEV || !LOCAL_ORIGIN_RE.test(fromEnv))) {
    return fromEnv;
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "https://www.tandra.me";
};

/**
 * Public URL to put in share dialogs. Uses `VITE_SITE_URL` + current route so
 * Facebook/LinkedIn/X get a real https link (localhost URLs are rejected or useless).
 */
export const buildSharePageUrl = (
  pathname: string,
  search: string,
  hash: string
): string => {
  const origin = resolveSiteOrigin();
  return `${origin}${pathname}${search}${hash}`;
};
