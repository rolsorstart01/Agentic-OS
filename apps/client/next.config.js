/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== 'production';

// Origins the browser talks to directly (the WebSocket and, if set, the orchestrator).
function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
const connectSrc = [
  "'self'",
  originOf(process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:3001/ws/client'),
  originOf(process.env.NEXT_PUBLIC_ORCHESTRATOR_URL ?? ''),
]
  .filter(Boolean)
  .join(' ');

// Next.js injects small inline scripts, so 'unsafe-inline' is needed until a nonce-based
// CSP is set up; 'unsafe-eval' is only for the dev server's hot reload.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  `connect-src ${connectSrc}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Only honoured over HTTPS (e.g. behind Cloudflare Tunnel); harmless on plain HTTP.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@flowtide/shared-types', '@flowtide/ws-protocol'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.NEXT_PUBLIC_ORCHESTRATOR_URL ?? 'http://localhost:3001'}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
