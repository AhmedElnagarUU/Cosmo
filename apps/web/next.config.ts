import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// The browser talks only to this website. Requests to /api/v1 are passed to the Express backend,
// so the session cookie stays on one website address (docs/technical/04-security.md).
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

const config: NextConfig = {
  transpilePackages: ['@cosmo/shared'],
  poweredByHeader: false,
  // Only for the server image (Dockerfile): a small copy of the website with just the packages it needs
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const, outputFileTracingRoot: path.join(import.meta.dirname, '../..') } : {}),
  // Reading a photo or an invoice with the LLM can take more than the normal 30 seconds
  experimental: { proxyTimeout: 120_000 },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${apiUrl}/api/v1/:path*` }];
  },
};

export default withNextIntl(config);
