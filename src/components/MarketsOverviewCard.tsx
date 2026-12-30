import React, { useEffect, useState } from 'react';
import { RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { fetchFuelBenchmarks, type FuelBenchmark } from '../services/local';

type MarketGroup = 'indices' | 'crypto' | 'metals' | 'stocks';

interface MarketQuote {
  symbol: string;
  label: string;
  group: MarketGroup;
  price: number;
  changePct: number;
  currency: string;
  spark: number[];
}

const TRACKED: { symbol: string; label: string; group: MarketGroup }[] = [
  // Stock Indices (8)
  { symbol: '^GSPTSE', label: 'TSX Composite', group: 'indices' },
  { symbol: '^GSPC', label: 'S&P 500', group: 'indices' },
  { symbol: '^IXIC', label: 'Nasdaq', group: 'indices' },
  { symbol: '^DJI', label: 'Dow Jones', group: 'indices' },
  { symbol: '^RUT', label: 'Russell 2000', group: 'indices' },
  { symbol: '^VIX', label: 'VIX Volatility', group: 'indices' },
  { symbol: '^FTSE', label: 'FTSE 100 (UK)', group: 'indices' },
  { symbol: '^N225', label: 'Nikkei 225 (JP)', group: 'indices' },
  // Crypto (12 live coins)
  { symbol: 'BTC-USD', label: 'Bitcoin', group: 'crypto' },
  { symbol: 'ETH-USD', label: 'Ethereum', group: 'crypto' },
  { symbol: 'SOL-USD', label: 'Solana', group: 'crypto' },
  { symbol: 'XRP-USD', label: 'XRP', group: 'crypto' },
  { symbol: 'BNB-USD', label: 'BNB', group: 'crypto' },
  { symbol: 'DOGE-USD', label: 'Dogecoin', group: 'crypto' },
  { symbol: 'ADA-USD', label: 'Cardano', group: 'crypto' },
  { symbol: 'LINK-USD', label: 'Chainlink', group: 'crypto' },
  { symbol: 'AVAX-USD', label: 'Avalanche', group: 'crypto' },
  { symbol: 'LTC-USD', label: 'Litecoin', group: 'crypto' },
  { symbol: 'DOT-USD', label: 'Polkadot', group: 'crypto' },
  { symbol: 'NEAR-USD', label: 'NEAR Protocol', group: 'crypto' },
  // Gold, Metals & Energy (8)
  { symbol: 'GC=F', label: 'Gold', group: 'metals' },
  { symbol: 'SI=F', label: 'Silver', group: 'metals' },
  { symbol: 'HG=F', label: 'Copper', group: 'metals' },
  { symbol: 'PL=F', label: 'Platinum', group: 'metals' },
  { symbol: 'PA=F', label: 'Palladium', group: 'metals' },
  { symbol: 'CL=F', label: 'Crude Oil (WTI)', group: 'metals' },
  { symbol: 'BZ=F', label: 'Brent Crude', group: 'metals' },
  { symbol: 'NG=F', label: 'Natural Gas', group: 'metals' },
  // Top US & Canadian Stocks (16)
  { symbol: 'NVDA', label: 'NVIDIA', group: 'stocks' },
  { symbol: 'AAPL', label: 'Apple', group: 'stocks' },
  { symbol: 'MSFT', label: 'Microsoft', group: 'stocks' },
  { symbol: 'AMZN', label: 'Amazon', group: 'stocks' },
  { symbol: 'GOOGL', label: 'Alphabet', group: 'stocks' },
  { symbol: 'META', label: 'Meta', group: 'stocks' },
  { symbol: 'TSLA', label: 'Tesla', group: 'stocks' },
  { symbol: 'AMD', label: 'AMD', group: 'stocks' },
  { symbol: 'RY.TO', label: 'Royal Bank', group: 'stocks' },
  { symbol: 'TD.TO', label: 'TD Bank', group: 'stocks' },
  { symbol: 'BMO.TO', label: 'BMO', group: 'stocks' },
  { symbol: 'SHOP.TO', label: 'Shopify', group: 'stocks' },
  { symbol: 'ENB.TO', label: 'Enbridge', group: 'stocks' },
  { symbol: 'CNR.TO', label: 'CN Rail', group: 'stocks' },
  { symbol: 'SU.TO', label: 'Suncor', group: 'stocks' },
  { symbol: 'L.TO', label: 'Loblaw', group: 'stocks' },
];

async function fetchQuote(item: { symbol: string; label: string; group: MarketGroup }): Promise<MarketQuote | null> {
  try {
    const res = await fetch(
      `/api/commodities/v8/finance/chart/${encodeURIComponent(item.symbol)}?range=5d&interval=1h`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            currency?: string;
          };
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    };
    const r = data.chart?.result?.[0];
    const meta = r?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;

    const price = meta.regularMarketPrice;
    const prev = meta.previousClose ?? meta.chartPreviousClose ?? price;
    const changePct = prev > 0 ? ((price - prev) / prev) * 100 : 0;
    const closes = (r?.indicators?.quote?.[0]?.close ?? []).filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n)
    );
    const spark = closes.slice(-24);

    return {
      symbol: item.symbol,
      label: item.label,
      group: item.group,
      price,
      changePct,
      currency: meta.currency ?? 'USD',
      spark,
    };
  } catch {
    return null;
  }
}

const MiniSpark: React.FC<{ data: number[]; up: boolean }> = ({ data, up }) => {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(0.0001, max - min);
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * 72;
      const y = 22 - ((v - min) / span) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width="72" height="24" viewBox="0 0 72 24" className="flex-shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={up ? '#16a34a' : '#dc2626'}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

function fmtPrice(q: MarketQuote): string {
  const digits = q.price >= 1000 ? 0 : q.price >= 10 ? 2 : q.price >= 1 ? 3 : 4;
  return q.price.toLocaleString('en-CA', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

const GROUPS: { key: MarketGroup; title: string }[] = [
  { key: 'indices', title: 'Stock Indices' },
  { key: 'crypto', title: 'Crypto (Live 24/7)' },
  { key: 'metals', title: 'Gold, Metals & Energy' },
  { key: 'stocks', title: 'Top US & Canadian Stocks' },
];

export const MarketsOverviewCard: React.FC<{ usdCadRate?: number | null }> = ({ usdCadRate = null }) => {
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [fuels, setFuels] = useState<FuelBenchmark[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [settled, fuelList] = await Promise.all([
        Promise.all(TRACKED.map(fetchQuote)),
        fetchFuelBenchmarks(usdCadRate),
      ]);
      setQuotes(settled.filter((q): q is MarketQuote => q !== null));
      setFuels(fuelList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usdCadRate]);

  return (
    <section className="np-card p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold">
            <TrendingUp className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Indices, Crypto, Gold, Energy &amp; Top Stocks</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            Live Yahoo Finance quotes • 5-day trend sparklines • Updates every 60s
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
          title="Refresh quotes"
          aria-label="Refresh quotes"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {quotes.length === 0 && loading ? (
        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
          Loading live market quotes…
        </p>
      ) : (
        <div className="space-y-4">
          {GROUPS.map((g) => {
            const list = quotes.filter((q) => q.group === g.key);
            if (list.length === 0) return null;
            return (
              <div key={g.key} className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                  {g.title}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {list.map((q) => {
                    const up = q.changePct >= 0;
                    return (
                      <div key={q.symbol} className="np-well p-3 flex flex-col justify-between gap-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">{q.label}</div>
                            <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                              {q.symbol} · {q.currency}
                            </div>
                          </div>
                          <span
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold flex-shrink-0"
                            style={{ color: up ? 'var(--np-accent-ink)' : 'var(--np-danger-ink)' }}
                          >
                            {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {up ? '+' : ''}
                            {q.changePct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex items-end justify-between gap-2">
                          <span className="text-base font-extrabold tracking-tight">{fmtPrice(q)}</span>
                          <MiniSpark data={q.spark} up={up} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {fuels.length > 0 && (
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--np-border)' }}>
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                Wholesale Futures (Diesel, Gas, Natural Gas)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {fuels.map((f) => {
                  const up = f.changePercent >= 0;
                  return (
                    <div key={f.symbol} className="np-well p-3 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold truncate">{f.label}</div>
                          <div className="text-[10px] truncate" style={{ color: 'var(--np-muted)' }}>
                            {f.sublabel}
                          </div>
                        </div>
                        <span
                          className="inline-flex items-center gap-0.5 text-[11px] font-bold flex-shrink-0"
                          style={{ color: up ? 'var(--np-danger-ink)' : 'var(--np-accent-ink)' }}
                        >
                          {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {up ? '+' : ''}
                          {f.changePercent.toFixed(2)}%
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-extrabold tracking-tight">
                          {f.cadPerLitre !== null ? `$${f.cadPerLitre.toFixed(2)} CAD/L` : `$${f.usdPrice.toFixed(2)}`}
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                          ${f.usdPrice.toFixed(2)} {f.usdUnit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
