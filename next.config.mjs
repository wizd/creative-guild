// Plain JavaScript on purpose: with next.config.ts, `next start` would install TypeScript at runtime.
const dev = process.env.NODE_ENV === 'development';

// Thumbnails and 3D models may live on any https host or /assets/; GLTFLoader uses blob:/data: for embedded buffers/textures.
// Cloudflare adds its Web Analytics beacon to every page of the vcorp.ai zone.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "connect-src 'self' https: blob: data:",
  "worker-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ['better-sqlite3'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: '/assets/:kind/:filename(.*\\.svg)',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
        ],
      },
    ];
  },
  // The language lives in the path. A returning visitor's choice (cookie) wins over the browser's language.
  async redirects() {
    const to = (lang) => ({ source: '/', destination: `/${lang}`, permanent: false });
    return [
      { ...to('zh'), has: [{ type: 'cookie', key: 'lang', value: 'zh' }] },
      { ...to('en'), has: [{ type: 'cookie', key: 'lang', value: 'en' }] },
      { ...to('zh'), has: [{ type: 'header', key: 'accept-language', value: 'zh.*' }] },
      to('en'),
    ];
  },
};

export default config;
