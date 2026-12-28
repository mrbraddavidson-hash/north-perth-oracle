import { getCorsHeaders } from '../_lib/cors';

interface Env {
  PYTHIA_MCP_URL?: string;
}

const DEFAULT_ENDPOINT = 'https://projectpythia.com/mcp';

const ALLOWED_TOOLS = new Set([
  'world_brief',
  'get_events',
  'get_predictions',
  'market_pulse',
  'get_scorecard',
  'get_market_watch',
]);

export const onRequest: PagesFunction<Env> = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (context.request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET', ...cors } });
  }

  const url = new URL(context.request.url);
  const tool = url.searchParams.get('tool') ?? '';
  if (!ALLOWED_TOOLS.has(tool)) {
    return new Response(JSON.stringify({ error: 'Tool not allowed' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  const args: Record<string, string | number> = {};
  if (tool === 'get_events') {
    const domain = url.searchParams.get('domain');
    if (domain) args.domain = domain.slice(0, 40);
    const minSal = url.searchParams.get('min_salience');
    if (minSal !== null && Number.isFinite(Number(minSal))) {
      args.min_salience = Math.max(0, Math.min(1, Number(minSal)));
    }
    const limit = url.searchParams.get('limit');
    if (limit !== null && Number.isFinite(Number(limit))) {
      args.limit = Math.max(1, Math.min(50, Math.round(Number(limit))));
    } else {
      args.limit = 20;
    }
  } else if (tool === 'get_predictions') {
    const horizon = url.searchParams.get('horizon');
    if (horizon && ['24h', 'week', 'month', 'year'].includes(horizon)) {
      args.horizon = horizon;
    }
    const minProb = url.searchParams.get('min_probability');
    if (minProb !== null && Number.isFinite(Number(minProb))) {
      args.min_probability = Math.max(0, Math.min(1, Number(minProb)));
    }
    const limit = url.searchParams.get('limit');
    if (limit !== null && Number.isFinite(Number(limit))) {
      args.limit = Math.max(1, Math.min(40, Math.round(Number(limit))));
    }
  } else if (tool === 'market_pulse') {
    const topic = url.searchParams.get('topic');
    if (topic) args.topic = topic.slice(0, 60);
  }

  const endpoint = context.env.PYTHIA_MCP_URL || DEFAULT_ENDPOINT;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: tool, arguments: args },
      }),
    });

    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: `Upstream HTTP ${upstream.status}` }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }

    const rpc = (await upstream.json()) as {
      result?: { content?: { type: string; text?: string }[] };
      error?: { message?: string };
    };

    if (rpc.error) {
      return new Response(JSON.stringify({ error: rpc.error.message || 'MCP error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }

    const text = rpc.result?.content?.[0]?.text;
    const payload = text ? text : JSON.stringify(rpc.result ?? {});

    return new Response(payload, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120',
        ...cors,
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Proxy error' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
};
