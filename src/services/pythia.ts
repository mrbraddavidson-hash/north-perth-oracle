// Read-only client for the Project Pythia MCP server, proxied through /api/pythia.

export interface PythiaAgentVote {
  name: string;
  probability: number;
  note?: string;
}

export interface PythiaPrediction {
  id: string;
  statement: string;
  horizon: string;
  probability: number;
  reasoning?: string;
  location?: string;
  split?: boolean;
  agents?: PythiaAgentVote[];
}

export interface PythiaWorldBrief {
  id?: string;
  ts?: number;
  event_count: number;
  domains: Record<string, number>;
  text: string;
}

export interface PythiaMarketWatchItem {
  symbol: string;
  theme?: string;
  why?: string;
  horizon?: string;
  probability?: number;
  prediction_id?: string;
}

export interface PythiaMarketWatch {
  watchlist: string[];
  pythia_watch: PythiaMarketWatchItem[];
}

export interface PythiaCrowdOdd {
  question: string;
  prob: number;
  source?: string;
  volume?: number;
  url?: string;
}

export interface PythiaMarketPulse {
  topic: string | null;
  generated_at?: number;
  crowd_odds: PythiaCrowdOdd[];
  pythia_forecasts: PythiaPrediction[];
  signals?: { title?: string; summary?: string; source?: string; url?: string }[];
}

export interface PythiaEvent {
  id: string;
  title: string;
  summary?: string;
  category?: string;
  source?: string;
  url?: string;
  salience?: number;
  ts?: number;
}

export interface PythiaEventsResponse {
  count: number;
  events: PythiaEvent[];
  domains_available?: string[];
}

export interface PythiaScorecardRecent {
  statement: string;
  horizon?: string;
  probability?: number;
  location?: string;
  outcome?: number;
  verdict?: string;
  evidence?: string;
}

export interface PythiaScorecard {
  resolved: number;
  open: number;
  due?: number;
  brier: number;
  hit_rate: number;
  per_horizon?: Record<string, { resolved: number; brier: number; hit_rate: number }>;
  calibration?: { bin: string; n: number; avg_predicted: number; observed: number }[];
  personas?: Record<string, { resolved: number; brier: number }>;
  recent?: PythiaScorecardRecent[];
}

const NON_LATIN_RE =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;

const clientTranslationCache = new Map<string, string>();
const CLIENT_CACHE_KEY = 'np_oracle_tr_cache_v1';

try {
  const saved = localStorage.getItem(CLIENT_CACHE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) clientTranslationCache.set(k, v);
  }
} catch {}

function saveTranslationCache() {
  try {
    const entries = Array.from(clientTranslationCache.entries()).slice(-150);
    localStorage.setItem(CLIENT_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

async function translateToEnglishClient(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || !NON_LATIN_RE.test(trimmed)) return text;

  const key = trimmed.slice(0, 460);
  const cached = clientTranslationCache.get(key);
  if (cached) return cached;

  try {
    const q = encodeURIComponent(key);
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${q}&langpair=autodetect|en`);
    if (!res.ok) return text;
    const json = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translated = json?.responseData?.translatedText;
    if (json?.responseStatus === 200 && translated && translated.trim()) {
      const cleaned = translated.trim();
      clientTranslationCache.set(key, cleaned);
      saveTranslationCache();
      return cleaned;
    }
  } catch {}
  return text;
}

async function ensureEnglish<T>(data: T, budget = { left: 20 }): Promise<T> {
  if (typeof data === 'string') {
    if (!NON_LATIN_RE.test(data) || budget.left <= 0) return data;
    if (data.includes('\n')) {
      const lines = data.split('\n');
      const out = await Promise.all(
        lines.map(async (line) => {
          if (!NON_LATIN_RE.test(line) || budget.left <= 0) return line;
          budget.left--;
          return translateToEnglishClient(line);
        })
      );
      return out.join('\n') as T;
    }
    budget.left--;
    return (await translateToEnglishClient(data)) as T;
  }
  if (Array.isArray(data)) {
    return (await Promise.all(data.map((item) => ensureEnglish(item, budget)))) as T;
  }
  if (data && typeof data === 'object') {
    const skip = new Set(['url', 'link', 'id', 'symbol', 'raw']);
    const entries = await Promise.all(
      Object.entries(data as Record<string, unknown>).map(async ([k, v]) => {
        if (skip.has(k)) return [k, v] as const;
        return [k, await ensureEnglish(v, budget)] as const;
      })
    );
    return Object.fromEntries(entries) as T;
  }
  return data;
}

async function callPythia<T>(tool: string, params: Record<string, string | number> = {}): Promise<T | null> {
  try {
    const qs = new URLSearchParams({ tool });
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== undefined && v !== null) qs.set(k, String(v));
    }
    const res = await fetch(`/api/pythia?${qs.toString()}`);
    if (!res.ok) return null;
    const raw = (await res.json()) as T;
    return await ensureEnglish(raw);
  } catch {
    return null;
  }
}

export const fetchPythiaWorldBrief = () => callPythia<PythiaWorldBrief>('world_brief');
export const fetchPythiaMarketWatch = () => callPythia<PythiaMarketWatch>('get_market_watch');
export const fetchPythiaScorecard = () => callPythia<PythiaScorecard>('get_scorecard');
export const fetchPythiaPredictions = (horizon?: string, limit = 12) =>
  callPythia<{ predictions: PythiaPrediction[] }>('get_predictions', {
    ...(horizon ? { horizon } : {}),
    limit,
  });
export const fetchPythiaMarketPulse = (topic?: string) =>
  callPythia<PythiaMarketPulse>('market_pulse', topic ? { topic } : {});
export const fetchPythiaEvents = (domain?: string, limit = 15) =>
  callPythia<PythiaEventsResponse>('get_events', {
    ...(domain ? { domain } : {}),
    limit,
  });
