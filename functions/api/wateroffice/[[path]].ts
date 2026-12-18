import { getCorsHeaders } from '../../_lib/cors';

const ALLOWED_HYDROMETRIC_CSV = /^\/today\/hydrometric\/csv\/ON\/hourly\/ON_[A-Z0-9]{6,10}_hourly_hydrometric\.csv$/;

export const onRequest: PagesFunction = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD', ...cors } });
  }

  const url = new URL(context.request.url);
  const targetPath = url.pathname.replace(/^\/api\/wateroffice/, '/today/hydrometric');
  if (!ALLOWED_HYDROMETRIC_CSV.test(targetPath)) {
    return new Response(JSON.stringify({ error: 'Path not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  const targetUrl = `https://dd.weather.gc.ca${targetPath}${url.search}`;

  // Allow-list: never forward the visitor's cookies or auth headers upstream
  const headers = new Headers();
  const accept = context.request.headers.get('Accept');
  if (accept) headers.set('Accept', accept);
  headers.set('User-Agent', 'Mozilla/5.0 (North Perth Pythia)');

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
