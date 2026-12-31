import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';

// Thumbnails and STL files may live on any https host, so img-src and connect-src allow https:.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "connect-src 'self' https:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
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
    ];
  },
  // The language lives in the path. A returning visitor's choice (cookie) wins over the browser's language.
  async redirects() {
    const to = (lang: string) => ({ source: '/', destination: `/${lang}`, permanent: false });
    return [
      { ...to('zh'), has: [{ type: 'cookie', key: 'lang', value: 'zh' }] },
      { ...to('en'), has: [{ type: 'cookie', key: 'lang', value: 'en' }] },
      { ...to('zh'), has: [{ type: 'header', key: 'accept-language', value: 'zh.*' }] },
      to('en'),
    ];
  },
};

export default config;
