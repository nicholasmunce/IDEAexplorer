/**
 * Plain <a> tags do not get the deployment basePath the way next/link does, and
 * these pages link with plain anchors so they work in a static export served
 * from a repo subpath. Build every internal href through here.
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** `path` must start with "/" and end with "/" (the site sets trailingSlash). */
export const href = (path: string): string => `${BASE}${path}`;

export const sppStateHref = (code: string): string => href(`/spp/state/${code}/`);
export const sppIndicatorHref = (id: string): string => href(`/spp/indicator/${id}/`);
export const sppHomeHref = (): string => href("/spp/");
