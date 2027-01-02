import {
  DEFAULT_SITE_URL,
  isLoopbackOrigin,
} from "../../server/seo/businessInfo";

const TRAILING_SLASH_RE = /\/$/;

const currentWindowOrigin = (): string | null =>
  typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : null;

/**
 * Pick the canonical origin from an env value and the current page origin.
 *
 * A loopback env value (e.g. http://localhost:3001) is only trusted when the
 * page itself is served from a loopback origin (local dev). On the real site
 * it is skipped so a bad env value can't leak localhost into the head.
 */
export const pickSiteOrigin = (
  envValue: string | undefined,
  windowOrigin: string | null
): string => {
  const fromEnv = envValue?.trim().replace(TRAILING_SLASH_RE, "");
  const envUsable =
    fromEnv &&
    (!isLoopbackOrigin(fromEnv) ||
      (windowOrigin !== null && isLoopbackOrigin(windowOrigin)));
  if (envUsable) {
    return fromEnv;
  }
  return windowOrigin ?? DEFAULT_SITE_URL;
};

/** Canonical site origin for JSON-LD, canonical URLs, and OG tags. */
export const resolveSiteOrigin = (): string =>
  pickSiteOrigin(import.meta.env.VITE_SITE_URL, currentWindowOrigin());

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
