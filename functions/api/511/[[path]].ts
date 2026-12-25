import { getCorsHeaders } from '../../_lib/cors';

interface Env {
  ONTARIO_511_KEY?: string;
}

const ALLOWED_EXACT_PATHS = new Set([
  '/api/v2/get/cameras',
  '/api/v2/get/roadconditions',
  '/api/v2/get/event',
  '/api/v2/get/constructionprojects',
  '/api/v2/get/servicecentres',
  '/api/v2/get/roundabouts',
  '/api/v2/get/alerts',
]);
const ALLOWED_CCTV_PATH = /^\/map\/Cctv\/\d+$/;

export const onRequest: PagesFunction<Env> = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD', ...cors } });
  }

  const url = new URL(context.request.url);
  const targetPath = url.pathname.replace(/^\/api\/511/, '');
  if (!ALLOWED_EXACT_PATHS.has(targetPath) && !ALLOWED_CCTV_PATH.test(targetPath)) {
    return new Response(JSON.stringify({ error: 'Path not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  // Inject the site's 511 key server-side so it never ships in the client bundle.
  // When no key is configured, return an empty JSON array (200) instead of forwarding
  // an unauthenticated request that triggers upstream HTTP 400 console errors;
  // callers cleanly fall back to the bundled camera catalog while CCTV snapshots stay live.
  if (targetPath.startsWith('/api/') && !url.searchParams.has('key')) {
    if (!context.env.ONTARIO_511_KEY) {
      return new Response('[]', {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=300',
          'X-Ontario511-Mode': 'fallback-no-key',
          ...cors,
        },
      });
    }
    url.searchParams.set('key', context.env.ONTARIO_511_KEY);
  }
  const targetUrl = `https://511on.ca${targetPath}${url.search}`;

  // Allow-list: never forward the visitor's cookies or auth headers upstream
  const headers = new Headers();
  const accept = context.request.headers.get('Accept');
  if (accept) headers.set('Accept', accept);
  headers.set('Referer', 'https://511on.ca/');

  try {
    const response = await fetch(targetUrl, {
      method: context.request.method,
      headers,
    });

    const responseHeaders = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) responseHeaders.set(k, v);

    return new Response(response.body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
};
