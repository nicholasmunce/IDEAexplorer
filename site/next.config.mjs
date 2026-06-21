/**
 * Static-export config for GitHub Pages (Chunk 1 wires basePath in CI).
 * No SSR/server routes — every page is prerendered at build from data/618/.
 *
 * `output: "export"` is gated behind NEXT_EXPORT so `next dev` runs as a normal
 * dev server (the dev server mishandles dynamic routes under export). The build
 * script sets NEXT_EXPORT=true to produce the static site in out/.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const isExport = process.env.NEXT_EXPORT === "true";

/** @type {import('next').NextConfig} */
export default {
  ...(isExport ? { output: "export" } : {}),
  basePath,
  // GitHub Pages serves /path/ -> /path/index.html.
  trailingSlash: true,
  // No image optimization server in a static export.
  images: { unoptimized: true },
  // Per-page generation can be slow on constrained CI; give it headroom.
  staticPageGenerationTimeout: 1000,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
