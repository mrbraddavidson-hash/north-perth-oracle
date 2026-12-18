import { getCorsHeaders } from '../../_lib/cors';

// ADS-B proxy. Every visitor polls every ~20 s, and adsb.lol rate-limits (HTTP 429) Cloudflare's shared
// egress addresses hard, so:
//  - share one upstream response per path for a few seconds (Cloudflare Cache API = shared per data centre,
//    plus this isolate's memory as a first layer),
//  - when adsb.lol refuses or times out, ask adsb.fi (same readsb JSON), and
//  - when both fail, serve the last good response for a while instead of an empty sky.
// The worldwide /mil list is large and slow, and military traffic changes slowly, so it is shared longer.
const timing = (path: string) => (path === '/mil' ? { fresh: 30, stale: 900 } : { fresh: 10, stale: 120 });

// adsb.fi answers /v2/lat/... as { aircraft: [...] }; its /v3/lat/... matches adsb.lol's { ac: [...] }
const UPSTREAMS: ((path: string) => string)[] = [
  (path) => `https://api.adsb.lol/v2${path}`,
  (path) => `https://opendata.adsb.fi/api/${path.startsWith('/lat/') ? 'v3' : 'v2'}${path}`,
];

interface CachedBody {
  body: string;
  at: number;
}
const memory = new Map<string, CachedBody>(); // per isolate
const BACKOFF_S = 180;
const backedOff = new Map<string, number>(); // host -> retry-after time (ms), per isolate

const ALLOWED_ADSB_PATH = /^(\/mil|\/lat\/-?\d+(?:\.\d+)?\/lon\/-?\d+(?:\.\d+)?\/dist\/\d{1,3})$/;

const jsonHeaders = (cors: Record<string, string>, extra: Record<string, string> = {}) => ({
  'Content-Type': 'application/json',
  ...cors,
  ...extra,
});

async function fetchUpstream(target: string, timeoutMs: number) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(target, {
      headers: { Accept: 'application/json', 'User-Agent': 'curl/8.4.0' },
      signal: controller.signal,
    });
    const body = await res.text();
    // Both APIs answer { ac: [...] }; anything else is an error page
    const ok = res.ok && body.trimStart().startsWith('{') && body.includes('"ac"');
    return { ok, status: String(res.status), body };
  } catch (err: any) {
    return { ok: false, status: err?.name === 'AbortError' ? 'timeout' : 'fetch-error', body: '' };
  } finally {
    clearTimeout(timeoutId);
  }
}

export const onRequest: PagesFunction = async (context) => {
  const cors = getCorsHeaders(context.request);
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD', ...cors } });
  }

  const url = new URL(context.request.url);
  const targetPath = url.pathname.replace(/^\/api\/adsb/, '');
  if (!ALLOWED_ADSB_PATH.test(targetPath)) {
    return new Response(JSON.stringify({ error: 'Path not allowed', ac: [] }), {
      status: 403,
      headers: jsonHeaders(cors),
    });
  }
  const key = `${targetPath}${url.search}`;
  const { fresh, stale } = timing(targetPath);
  const now = Date.now();

  // Cache API keys must be URLs; keep them under this site's own origin
  const freshKey = new Request(`${url.origin}/__adsb-cache/fresh${key}`);
  const staleKey = new Request(`${url.origin}/__adsb-cache/stale${key}`);
  const cache = (globalThis as any).caches?.default as Cache | undefined;

  const reply = (body: string, cacheState: string, extra: Record<string, string> = {}) =>
    new Response(body, { status: 200, headers: jsonHeaders(cors, { 'Cache-Control': 'public, max-age=5', 'X-Proxy-Cache': cacheState, ...extra }) });

  // 1. Fresh copy (memory, then shared cache)
  const mem = memory.get(key);
  if (mem && now - mem.at < fresh * 1000) return reply(mem.body, 'HIT-MEMORY');
  const shared = cache ? await cache.match(freshKey).catch(() => undefined) : undefined;
  if (shared) {
    const body = await shared.text();
    memory.set(key, { body, at: now });
    return reply(body, 'HIT');
  }

  // 2. Upstreams in order: adsb.lol, then adsb.fi. A source that refused us (403/429) is left alone for
  //    BACKOFF_S: adsb.fi counts refused requests toward a temporary IP ban, and retrying only prolongs it.
  const failures: string[] = [];
  for (const upstream of UPSTREAMS) {
    const target = `${upstream(targetPath)}${url.search}`;
    const host = new URL(target).hostname;
    const backoffKey = new Request(`${url.origin}/__adsb-cache/backoff/${host}`);
    const until = backedOff.get(host) ?? 0;
    const sharedBackoff = until > now ? true : cache ? !!(await cache.match(backoffKey).catch(() => undefined)) : false;
    if (sharedBackoff) {
      failures.push(`${host}:backoff`);
      continue;
    }
    const r = await fetchUpstream(target, targetPath === '/mil' ? 9000 : 6000);
    if (r.status === '403' || r.status === '429') {
      backedOff.set(host, now + BACKOFF_S * 1000);
      if (cache) {
        context.waitUntil(
          cache.put(backoffKey, new Response('1', { headers: { 'Cache-Control': `public, max-age=${BACKOFF_S}` } })).catch(() => undefined)
        );
      }
    }
    if (r.ok) {
      memory.set(key, { body: r.body, at: now });
      if (cache) {
        const store = (req: Request, ttl: number) =>
          cache.put(req, new Response(r.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } }));
        context.waitUntil(Promise.all([store(freshKey, fresh), store(staleKey, stale)]).catch(() => undefined));
      }
      return reply(r.body, 'MISS', { 'X-Upstream': host, ...(failures.length ? { 'X-Upstream-Status': failures.join(',') } : {}) });
    }
    failures.push(`${host}:${r.status}`);
  }

  // 3. Both refused or failed: prefer recent good data over an empty map
  const reason = failures.join(',');
  if (mem && now - mem.at < stale * 1000) return reply(mem.body, 'STALE', { 'X-Upstream-Status': reason });
  const old = cache ? await cache.match(staleKey).catch(() => undefined) : undefined;
  if (old) return reply(await old.text(), 'STALE', { 'X-Upstream-Status': reason });
  return new Response(JSON.stringify({ error: `Upstream unavailable (${reason})`, ac: [] }), {
    status: 502,
    headers: jsonHeaders(cors, { 'Cache-Control': 'no-store', 'X-Upstream-Status': reason }),
  });
};
