import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, Sparkles, TrendingUp, Globe } from 'lucide-react';
import {
  fetchPythiaMarketWatch,
  fetchPythiaPredictions,
  fetchPythiaScorecard,
  PythiaMarketWatchItem,
  PythiaPrediction,
  PythiaScorecard,
} from '../services/pythia';

const SYMBOL_NAMES: Record<string, string> = {
  'ZC=F': 'Corn Futures',
  'ZW=F': 'Wheat Futures',
  'ZS=F': 'Soybean Futures',
  'CL=F': 'Crude Oil',
  'NG=F': 'Natural Gas',
  'GC=F': 'Gold',
  'SI=F': 'Silver',
  'HG=F': 'Copper',
  '^TNX': 'US Interest Rates',
  '^VIX': 'Market Volatility',
  TLT: 'Long-Term Bonds',
  SPY: 'S&P 500',
  QQQ: 'Nasdaq 100',
  'BTC-USD': 'Bitcoin',
  'EURUSD=X': 'Euro / USD',
  ITA: 'Defense Stocks',
  XLE: 'Energy Stocks',
  DBA: 'Ag Commodities',
};

function friendlySymbol(symbol: string): string {
  return SYMBOL_NAMES[symbol] ?? symbol;
}

function horizonLabel(h?: string): string {
  switch (h) {
    case '24h':
      return 'Next 24h';
    case 'week':
      return 'This week';
    case 'month':
      return 'This month';
    case 'year':
      return 'This year';
    default:
      return h ?? '';
  }
}

function confidenceBadge(prob?: number): { label: string; bg: string; fg: string } {
  if (typeof prob !== 'number') {
    return { label: 'Watch', bg: 'var(--np-surface)', fg: 'var(--np-muted)' };
  }
  const pct = Math.round(prob * 100);
  if (pct >= 75) {
    return { label: `${pct}% Likely`, bg: 'var(--np-accent-soft)', fg: 'var(--np-accent-ink)' };
  }
  if (pct >= 45) {
    return { label: `${pct}% Possible`, bg: 'var(--np-amber-soft, rgba(245,158,11,0.14))', fg: 'var(--np-amber-ink)' };
  }
  return { label: `${pct}% Low`, bg: 'var(--np-surface)', fg: 'var(--np-muted)' };
}

export const PythiaCard: React.FC = () => {
  const [view, setView] = useState<'markets' | 'forecasts'>('markets');
  const [loading, setLoading] = useState(false);
  const [watchItems, setWatchItems] = useState<PythiaMarketWatchItem[]>([]);
  const [forecasts, setForecasts] = useState<PythiaPrediction[]>([]);
  const [scorecard, setScorecard] = useState<PythiaScorecard | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [watchRes, predRes, scoreRes] = await Promise.all([
        fetchPythiaMarketWatch(),
        fetchPythiaPredictions(undefined, 8),
        fetchPythiaScorecard(),
      ]);

      // Deduplicate by symbol so each market appears once (highest probability reason kept)
      const bySymbol = new Map<string, PythiaMarketWatchItem>();
      for (const item of watchRes?.pythia_watch ?? []) {
        const prev = bySymbol.get(item.symbol);
        if (!prev || (item.probability ?? 0) > (prev.probability ?? 0)) {
          bySymbol.set(item.symbol, item);
        }
      }
      setWatchItems(Array.from(bySymbol.values()));
      setForecasts(predRes?.predictions ?? []);
      setScorecard(scoreRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  return (
    <section className="np-card p-5 space-y-4">
      {/* Simple Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Global Market Signals</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            Plain-English world events &amp; forecasts that could move grain, fuel, and rates.
            {scorecard && typeof scorecard.hit_rate === 'number' && (
              <>
                {' '}· Past accuracy: <strong>{Math.round(scorecard.hit_rate * 100)}%</strong> ({scorecard.resolved.toLocaleString()} checked)
              </>
            )}
          </p>
        </div>

        <button
          onClick={loadAll}
          disabled={loading}
          className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80 disabled:opacity-50"
          style={{
            backgroundColor: 'var(--np-surface-2)',
            borderColor: 'var(--np-border)',
            color: 'var(--np-ink)',
          }}
          title="Refresh signals"
          aria-label="Refresh signals"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Just 2 Clear Buttons */}
      <div
        className="inline-flex p-1 rounded-xl border gap-1"
        style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
      >
        <button
          onClick={() => setView('markets')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all"
          style={
            view === 'markets'
              ? { backgroundColor: 'var(--np-surface)', color: 'var(--np-accent)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
              : { color: 'var(--np-muted)' }
          }
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>Markets to Watch ({watchItems.length})</span>
        </button>
        <button
          onClick={() => setView('forecasts')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all"
          style={
            view === 'forecasts'
              ? { backgroundColor: 'var(--np-surface)', color: 'var(--np-accent)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
              : { color: 'var(--np-muted)' }
          }
        >
          <Globe className="w-3.5 h-3.5" />
          <span>World Forecasts ({forecasts.length})</span>
        </button>
      </div>

      {/* Content */}
      {loading && watchItems.length === 0 && forecasts.length === 0 ? (
        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
          Loading global signals…
        </p>
      ) : view === 'markets' ? (
        watchItems.length === 0 ? (
          <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>
            Nothing unusual flagged right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {watchItems.map((item) => {
              const badge = confidenceBadge(item.probability);
              return (
                <div key={item.symbol} className="np-well p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-extrabold">{friendlySymbol(item.symbol)}</span>
                      <span className="text-[10px] ml-1.5" style={{ color: 'var(--np-muted)' }}>
                        {item.symbol}
                      </span>
                    </div>
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: badge.bg, color: badge.fg }}
                    >
                      {badge.label}
                    </span>
                  </div>
                  {item.why && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                      {item.why}
                    </p>
                  )}
                  {item.horizon && (
                    <div className="text-[10px] font-semibold" style={{ color: 'var(--np-muted)' }}>
                      Timeframe: {horizonLabel(item.horizon)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : forecasts.length === 0 ? (
        <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>
          No forecasts available right now.
        </p>
      ) : (
        <div className="space-y-2.5">
          {forecasts.map((p) => {
            const badge = confidenceBadge(p.probability);
            const open = expandedId === p.id;
            return (
              <div key={p.id} className="np-well p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold leading-snug flex-1">{p.statement}</p>
                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: badge.bg, color: badge.fg }}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--np-muted)' }}>
                  <span>
                    {horizonLabel(p.horizon)}
                    {p.location ? ` · ${p.location}` : ''}
                  </span>
                  {p.reasoning && (
                    <button
                      onClick={() => setExpandedId(open ? null : p.id)}
                      className="inline-flex items-center gap-1 font-semibold cursor-pointer hover:underline"
                      style={{ color: 'var(--np-accent-ink)' }}
                    >
                      <span>{open ? 'Hide why' : 'Why?'}</span>
                      {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>

                {open && p.reasoning && (
                  <p
                    className="text-xs leading-relaxed pt-2 border-t"
                    style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
                  >
                    {p.reasoning}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
