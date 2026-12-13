const dev = process.env.NODE_ENV === "development";

// Everything is served from this origin: no third-party requests. 'unsafe-inline' covers the JSON-LD and Next's
// inline scripts and styles; the dev server also needs eval (React refresh) and its HMR websocket.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** The laptop's frames and model: cached for a day and served stale for a week while revalidating (not immutable, so no file needs renaming). */
const assetCache = { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" };

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      { source: "/laptop/:path*", headers: [assetCache] },
      { source: "/models/:path*", headers: [assetCache] },
    ];
  },
  async redirects() {
    return [
      { source: "/projects/meja", destination: "/projects/takar", permanent: true },
      { source: "/Contact", destination: "/#contact", permanent: true },
      { source: "/Education", destination: "/#about", permanent: true },
      { source: "/Skills", destination: "/#about", permanent: true },
    ];
  },
};

export default nextConfig;
