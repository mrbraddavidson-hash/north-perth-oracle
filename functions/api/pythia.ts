import { getCorsHeaders } from '../_lib/cors';

interface Env {
  PYTHIA_MCP_URL?: string;
}

const DEFAULT_ENDPOINT = 'https://projectpythia.com/mcp';

// Detects Cyrillic, Hebrew, Arabic, Devanagari, Thai, Japanese, Chinese, Korean, Greek
const NON_LATIN_RE =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;

// Lightweight per-isolate cache so repeated polls never re-translate the same text
const translationCache = new Map<string, string>();

async function translateToEnglish(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || !NON_LATIN_RE.test(trimmed)) return text;

  const key = trimmed.slice(0, 480);
  const cached = translationCache.get(key);
  if (cached) return cached;

  try {
    const q = encodeURIComponent(key);
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${q}&langpair=autodetect|en`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return text;
    const json = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translated = json?.responseData?.translatedText;
    if (json?.responseStatus === 200 && translated && translated.trim()) {
      const cleaned = translated.trim();
      if (translationCache.size > 400) translationCache.clear();
      translationCache.set(key, cleaned);
      return cleaned;
    }
  } catch {
    // Graceful fallback: return original text on network error
  }
  return text;
}

async function translateJsonStrings(data: unknown, budget: { left: number }): Promise<unknown> {
  if (typeof data === 'string') {
    if (!NON_LATIN_RE.test(data) || budget.left <= 0) return data;
    // Handle multi-line world_brief text line by line so only foreign lines hit the API
    if (data.includes('\n')) {
      const lines = data.split('\n');
      const out = await Promise.all(
        lines.map(async (line) => {
          if (!NON_LATIN_RE.test(line) || budget.left <= 0) return line;
          budget.left--;
          return translateToEnglish(line);
        })
      );
      return out.join('\n');
    }
    budget.left--;
    return translateToEnglish(data);
  }
  if (Array.isArray(data)) {
    return Promise.all(data.map((item) => translateJsonStrings(item, budget)));
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const skipKeys = new Set(['url', 'link', 'id', 'symbol', 'raw']);
    const entries = await Promise.all(
      Object.entries(obj).map(async ([k, v]) => {
        if (skipKeys.has(k)) return [k, v] as const;
        return [k, await translateJsonStrings(v, budget)] as const;
      })
    );
    return Object.fromEntries(entries);
  }
  return data;
}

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
    let payload = text ? text : JSON.stringify(rpc.result ?? {});

    // Automatically translate non-English (Cyrillic/Arabic/CJK/etc.) text to English
    try {
      const parsed = JSON.parse(payload);
      const translated = await translateJsonStrings(parsed, { left: 20 });
      payload = JSON.stringify(translated);
    } catch {
      // Leave payload as-is if not JSON
    }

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
