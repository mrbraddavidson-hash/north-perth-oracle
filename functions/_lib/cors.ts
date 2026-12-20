// Shared CORS allow-list for North Perth Oracle Pages Functions.
// Allows production, Cloudflare Pages preview deployments, and local dev servers.

const ALLOWED_ORIGIN_PATTERNS: RegExp[] = [
  /^https:\/\/([a-z0-9-]+\.)?north-perth-oracle\.pages\.dev$/i,
  /^https:\/\/([a-z0-9-]+\.)?north-perth-pythia\.pages\.dev$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
];

export function getCorsHeaders(request?: Request): Record<string, string> {
  const origin = request?.headers.get('Origin');
  if (origin && ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin))) {
    return {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Origin': 'https://north-perth-oracle.pages.dev',
    Vary: 'Origin',
  };
}
