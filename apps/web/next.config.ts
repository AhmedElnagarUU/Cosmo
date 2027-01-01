import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// The browser talks only to this website. Requests to /api/v1 are passed to the Express backend,
// so the session cookie stays on one website address (docs/technical/04-security.md).
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

// What the browser may load and do on our pages (docs/technical/04-security.md, section 4).
// Scripts come only from this website. 'unsafe-inline' is needed because Next.js writes small scripts into each page.
const dev = process.env.NODE_ENV === 'development';
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  // Product photos come from the address of the photo storage, which only the API knows
  "img-src 'self' data: blob: https:",
  // Excel files are written in a worker made from a blob
  "worker-src 'self' blob:",
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Browsers ignore it on plain HTTP, so it does nothing on a developer's computer
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

const config: NextConfig = {
  transpilePackages: ['@cosmo/shared'],
  poweredByHeader: false,
  // Reading a photo or an invoice with the LLM can take more than the normal 30 seconds
  experimental: { proxyTimeout: 120_000 },
  // The API sets its own headers
  async headers() {
    return [{ source: '/((?!api/).*)', headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${apiUrl}/api/v1/:path*` }];
  },
};

export default withNextIntl(config);
