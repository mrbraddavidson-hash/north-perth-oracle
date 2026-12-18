import { getCorsHeaders } from '../../_lib/cors';

const ALLOWED_CHART_PATH = /^\/v8\/finance\/chart\/[A-Za-z0-9.=^%-]{1,16}$/;

export const onRequest: PagesFunction = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD', ...cors } });
  }

  const url = new URL(context.request.url);
  const targetPath = url.pathname.replace(/^\/api\/commodities/, '');
  if (!ALLOWED_CHART_PATH.test(targetPath)) {
    return new Response(JSON.stringify({ error: 'Path not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  const targetUrl = `https://query1.finance.yahoo.com${targetPath}${url.search}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const data = await response.text();
    return new Response(data, {
      status: response.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=60',
        ...cors,
      },
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json',
        ...cors,
      },
    });
  }
};
