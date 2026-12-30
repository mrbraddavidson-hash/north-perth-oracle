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

async function callPythia<T>(tool: string, params: Record<string, string | number> = {}): Promise<T | null> {
  try {
    const qs = new URLSearchParams({ tool });
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== undefined && v !== null) qs.set(k, String(v));
    }
    const res = await fetch(`/api/pythia?${qs.toString()}`);
    if (!res.ok) return null;
    return (await res.json()) as T;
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
