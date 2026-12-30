import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  fetchPythiaEvents,
  fetchPythiaMarketPulse,
  fetchPythiaMarketWatch,
  fetchPythiaPredictions,
  fetchPythiaScorecard,
  fetchPythiaWorldBrief,
  PythiaEvent,
  PythiaMarketPulse,
  PythiaMarketWatchItem,
  PythiaPrediction,
  PythiaScorecard,
  PythiaWorldBrief,
} from '../services/pythia';

type OracleView = 'markets' | 'forecasts' | 'brief' | 'crowd' | 'events' | 'scorecard';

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

const QUICK_TOPICS = ['oil', 'fed', 'grain', 'bitcoin', 'tariff', 'ukraine'];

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

function formatVolume(v?: number): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M vol`;
  if (v >= 1_000) return `$${Math.round(v / 1_000)}K vol`;
  return `$${Math.round(v)} vol`;
}

function parseBriefSections(text: string): { title: string; lines: string[] }[] {
  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const header = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
    if (header) {
      current = { title: `${header[1]}${header[2] ? ` ${header[2]}` : ''}`, lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line.replace(/^[•\-*]\s*/, '').replace(/\s+@[\d.\-]+,[\d.\-]+$/, ''));
    } else {
      current = { title: 'Summary', lines: [line] };
      sections.push(current);
    }
  }
  return sections;
}

interface EventArticle {
  title: string;
  link: string;
  source: string;
  pubDate: string;
}

function buildEventNewsQuery(ev: PythiaEvent): string {
  // "Protest activity — Koppal, Karnataka, India (3)" -> "Koppal Karnataka India protest"
  const protestMatch = /protest activity\s*[—–-]\s*([^(]+)/i.exec(ev.title);
  if (protestMatch) {
    return `${protestMatch[1].replace(/,/g, ' ').trim()} protest`;
  }
  const hotspotMatch = /protest hotspots[^:]*:\s*(.+)/i.exec(ev.title);
  if (hotspotMatch) {
    const firstPlace = hotspotMatch[1].split(',')[0].trim();
    return `${firstPlace} protest`;
  }
  return ev.title.replace(/\(\d+\)/g, '').replace(/[—–-]/g, ' ').trim().slice(0, 80);
}

export const PythiaCard: React.FC = () => {
  const [view, setView] = useState<OracleView>('markets');
  const [loading, setLoading] = useState(false);

  // Core data
  const [watchItems, setWatchItems] = useState<PythiaMarketWatchItem[]>([]);
  const [forecasts, setForecasts] = useState<PythiaPrediction[]>([]);
  const [scorecard, setScorecard] = useState<PythiaScorecard | null>(null);
  const [brief, setBrief] = useState<PythiaWorldBrief | null>(null);

  // Crowd Odds state
  const [pulseTopic, setPulseTopic] = useState('');
  const [pulseInput, setPulseInput] = useState('');
  const [pulse, setPulse] = useState<PythiaMarketPulse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);

  // Live Events state
  const [eventDomain, setEventDomain] = useState<string>('');
  const [events, setEvents] = useState<PythiaEvent[]>([]);
  const [domainsAvailable, setDomainsAvailable] = useState<string[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // UI toggles
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [openBriefIdx, setOpenBriefIdx] = useState<number>(0);
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  const [eventDetails, setEventDetails] = useState<Record<string, EventArticle[]>>({});
  const [eventDetailLoading, setEventDetailLoading] = useState<string | null>(null);

  const loadEventDetails = async (ev: PythiaEvent) => {
    if (openEventId === ev.id) {
      setOpenEventId(null);
      return;
    }
    setOpenEventId(ev.id);
    if (eventDetails[ev.id]) return;

    const q = buildEventNewsQuery(ev);
    setEventDetailLoading(ev.id);
    try {
      const res = await fetch(`/api/event-details?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const json = (await res.json()) as { articles?: EventArticle[] };
        setEventDetails((prev) => ({ ...prev, [ev.id]: json.articles ?? [] }));
      } else {
        setEventDetails((prev) => ({ ...prev, [ev.id]: [] }));
      }
    } catch {
      setEventDetails((prev) => ({ ...prev, [ev.id]: [] }));
    } finally {
      setEventDetailLoading(null);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [watchRes, predRes, scoreRes, briefRes, pulseRes, evtRes] = await Promise.all([
        fetchPythiaMarketWatch(),
        fetchPythiaPredictions(undefined, 25),
        fetchPythiaScorecard(),
        fetchPythiaWorldBrief(),
        fetchPythiaMarketPulse(pulseTopic || undefined),
        fetchPythiaEvents(eventDomain || undefined, 25),
      ]);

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
      setBrief(briefRes);
      setPulse(pulseRes);
      setEvents(evtRes?.events ?? []);
      if (evtRes?.domains_available && evtRes.domains_available.length > 0) {
        setDomainsAvailable(evtRes.domains_available);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchPulse = async (topic: string) => {
    setPulseTopic(topic);
    setPulseInput(topic);
    setPulseLoading(true);
    try {
      const res = await fetchPythiaMarketPulse(topic.trim() || undefined);
      setPulse(res);
    } finally {
      setPulseLoading(false);
    }
  };

  const filterEvents = async (domain: string) => {
    setEventDomain(domain);
    setEventsLoading(true);
    try {
      const res = await fetchPythiaEvents(domain || undefined, 25);
      setEvents(res?.events ?? []);
    } finally {
      setEventsLoading(false);
    }
  };

  const briefSections = useMemo(() => (brief?.text ? parseBriefSections(brief.text) : []), [brief]);
  const topDomains = useMemo(() => {
    if (!brief?.domains) return [];
    return Object.entries(brief.domains)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
  }, [brief]);

  const tabs: { key: OracleView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'markets', label: `Markets (${watchItems.length})`, icon: TrendingUp },
    { key: 'forecasts', label: `Forecasts (${forecasts.length})`, icon: Globe },
    { key: 'brief', label: 'World Brief', icon: BookOpen },
    { key: 'crowd', label: 'Crowd Odds', icon: Scale },
    { key: 'events', label: `Live Events (${events.length})`, icon: Activity },
    { key: 'scorecard', label: 'Track Record', icon: BarChart3 },
  ];

  return (
    <section className="np-card p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>North Perth Oracle — Global Signals</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            World brief, live events, crowd prediction markets, forecasts &amp; verified track record.
            {scorecard && typeof scorecard.hit_rate === 'number' && (
              <>
                {' '}· Accuracy: <strong>{Math.round(scorecard.hit_rate * 100)}%</strong> ({scorecard.resolved.toLocaleString()} checked)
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
          title="Refresh all Oracle feeds"
          aria-label="Refresh all Oracle feeds"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Sub-navigation */}
      <div
        className="flex flex-wrap p-1 rounded-xl border gap-1"
        style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = view === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setView(t.key)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all"
              style={
                active
                  ? { backgroundColor: 'var(--np-surface)', color: 'var(--np-accent)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
                  : { color: 'var(--np-muted)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading && watchItems.length === 0 && forecasts.length === 0 && !brief ? (
        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
          Loading global Oracle signals…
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
      ) : view === 'forecasts' ? (
        forecasts.length === 0 ? (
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
                      {p.split ? ' · Council split' : ''}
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
        )
      ) : view === 'brief' ? (
        !brief ? (
          <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>
            World brief unavailable right now.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="np-well p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                  Total Active Signals
                </div>
                <div className="text-2xl font-extrabold">{brief.event_count.toLocaleString()}</div>
              </div>
              <div className="flex flex-wrap gap-1.5 flex-1 justify-end">
                {topDomains.map(([name, count]) => (
                  <button
                    key={name}
                    onClick={() => {
                      setView('events');
                      filterEvents(name);
                    }}
                    className="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--np-surface)',
                      borderColor: 'var(--np-border)',
                      color: 'var(--np-ink)',
                    }}
                  >
                    {name} <span style={{ color: 'var(--np-accent-ink)' }}>{count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {briefSections.map((sec, idx) => {
                const open = openBriefIdx === idx;
                return (
                  <div key={`${sec.title}-${idx}`} className="np-well overflow-hidden">
                    <button
                      onClick={() => setOpenBriefIdx(open ? -1 : idx)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="text-xs font-extrabold uppercase tracking-wide">{sec.title}</span>
                      {open ? <ChevronUp className="w-4 h-4 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 flex-shrink-0" />}
                    </button>
                    {open && (
                      <ul
                        className="px-3.5 pb-3 pt-1 space-y-1.5 border-t text-xs leading-relaxed"
                        style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
                      >
                        {sec.lines.map((line, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span style={{ color: 'var(--np-accent)' }}>•</span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : view === 'crowd' ? (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchPulse(pulseInput);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--np-muted)' }} />
              <input
                type="text"
                value={pulseInput}
                onChange={(e) => setPulseInput(e.target.value)}
                placeholder="Filter by topic (e.g. oil, fed, bitcoin, grain)…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--np-surface-2)',
                  borderColor: 'var(--np-border)',
                  color: 'var(--np-ink)',
                }}
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              style={{ backgroundColor: 'var(--np-accent)', color: '#fff' }}
            >
              Filter
            </button>
            {pulseTopic && (
              <button
                type="button"
                onClick={() => searchPulse('')}
                className="px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
                style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
              >
                Clear
              </button>
            )}
          </form>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_TOPICS.map((t) => (
              <button
                key={t}
                onClick={() => searchPulse(t)}
                className="px-2.5 py-1 rounded-full border text-[11px] font-bold capitalize cursor-pointer"
                style={
                  pulseTopic === t
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#fff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                }
              >
                {t}
              </button>
            ))}
          </div>

          {pulseLoading ? (
            <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>Checking prediction markets…</p>
          ) : !pulse || (pulse.crowd_odds.length === 0 && pulse.pythia_forecasts.length === 0) ? (
            <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>
              No matching crowd odds found{pulseTopic ? ` for "${pulseTopic}"` : ''}.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                  Real-Money Crowd Odds (Polymarket / Kalshi)
                </div>
                {pulse.crowd_odds.slice(0, 12).map((c, idx) => {
                  const pct = Math.round(c.prob * 100);
                  return (
                    <div key={`${c.question}-${idx}`} className="np-well p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold leading-snug flex-1">{c.question}</div>
                        <span className="text-xs font-extrabold flex-shrink-0" style={{ color: 'var(--np-accent-ink)' }}>
                          {pct < 1 && c.prob > 0 ? '<1%' : `${pct}%`}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                        <div className="h-full rounded-full" style={{ width: `${Math.max(2, pct)}%`, backgroundColor: 'var(--np-accent)' }} />
                      </div>
                      <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--np-muted)' }}>
                        <span className="capitalize">
                          {c.source ?? 'market'}
                          {c.volume ? ` · ${formatVolume(c.volume)}` : ''}
                        </span>
                        {c.url && (
                          <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-bold hover:underline">
                            Open <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                  Oracle&apos;s Own Forecasts
                </div>
                {pulse.pythia_forecasts.slice(0, 12).map((p) => {
                  const badge = confidenceBadge(p.probability);
                  return (
                    <div key={p.id} className="np-well p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold leading-snug flex-1">{p.statement}</div>
                        <span
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: badge.bg, color: badge.fg }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                        {horizonLabel(p.horizon)}
                        {p.location ? ` · ${p.location}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : view === 'events' ? (
        <div className="space-y-3">
          {domainsAvailable.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => filterEvents('')}
                className="px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer"
                style={
                  eventDomain === ''
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#fff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                }
              >
                All
              </button>
              {domainsAvailable.slice(0, 14).map((d) => (
                <button
                  key={d}
                  onClick={() => filterEvents(d)}
                  className="px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer"
                  style={
                    eventDomain === d
                      ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#fff' }
                      : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                  }
                >
                  {d}
                </button>
              ))}
            </div>
          )}

          {eventsLoading ? (
            <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>Loading events…</p>
          ) : events.length === 0 ? (
            <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No events found for this filter.</p>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => {
                const isOpen = openEventId === ev.id;
                const articles = eventDetails[ev.id];
                const isLoadingDetails = eventDetailLoading === ev.id;
                const newsQuery = buildEventNewsQuery(ev);
                const googleNewsUrl = `https://news.google.com/search?q=${encodeURIComponent(newsQuery)}&hl=en-CA&gl=CA&ceid=CA:en`;
                return (
                  <div key={ev.id} className="np-well p-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold leading-snug flex-1">{ev.title}</div>
                      {ev.category && (
                        <span
                          className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: 'var(--np-surface)', color: 'var(--np-muted)' }}
                        >
                          {ev.category}
                        </span>
                      )}
                    </div>
                    {ev.summary && ev.summary !== ev.title && (
                      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                        {ev.summary}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--np-muted)' }}>
                      <span>
                        {ev.source ?? 'feed'}
                        {typeof ev.salience === 'number' ? ` · Priority ${Math.round(ev.salience * 100)}%` : ''}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => loadEventDetails(ev)}
                          className="inline-flex items-center gap-0.5 font-bold cursor-pointer hover:underline"
                          style={{ color: 'var(--np-accent-ink)' }}
                        >
                          <span>{isOpen ? 'Hide details' : 'Details'}</span>
                          {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                        {ev.url ? (
                          <a href={ev.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-bold hover:underline">
                            Source <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <a href={googleNewsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-bold hover:underline">
                            News <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {isOpen && (
                      <div
                        className="pt-2 mt-1 border-t space-y-1.5"
                        style={{ borderColor: 'var(--np-border)' }}
                      >
                        {isLoadingDetails ? (
                          <p className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                            Fetching English news coverage for &ldquo;{newsQuery}&rdquo;…
                          </p>
                        ) : articles && articles.length > 0 ? (
                          <ul className="space-y-1.5">
                            {articles.map((a, idx) => (
                              <li key={`${a.link}-${idx}`} className="text-[11px] leading-snug">
                                <a
                                  href={a.link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-semibold hover:underline"
                                  style={{ color: 'var(--np-ink)' }}
                                >
                                  {a.title}
                                </a>
                                <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                                  {a.source}
                                  {a.pubDate ? ` · ${new Date(a.pubDate).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}` : ''}
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                            No recent headlines returned yet.{' '}
                            <a href={googleNewsUrl} target="_blank" rel="noreferrer" className="font-bold underline">
                              Search Google News →
                            </a>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Track Record (get_scorecard) */
        !scorecard ? (
          <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>
            Scorecard unavailable right now.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="np-well p-3">
                <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Hit Rate</div>
                <div className="text-xl font-extrabold">{Math.round(scorecard.hit_rate * 100)}%</div>
              </div>
              <div className="np-well p-3">
                <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Brier Score</div>
                <div className="text-xl font-extrabold">{scorecard.brier.toFixed(3)}</div>
                <div className="text-[9px]" style={{ color: 'var(--np-muted)' }}>0 = perfect, 0.25 = coin flip</div>
              </div>
              <div className="np-well p-3">
                <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Graded</div>
                <div className="text-xl font-extrabold">{scorecard.resolved.toLocaleString()}</div>
              </div>
              <div className="np-well p-3">
                <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Open Forecasts</div>
                <div className="text-xl font-extrabold">{scorecard.open.toLocaleString()}</div>
              </div>
            </div>

            {/* Per-horizon & Calibration */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {scorecard.per_horizon && (
                <div className="np-well p-3.5 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    Accuracy by Timeframe
                  </div>
                  {Object.entries(scorecard.per_horizon).map(([h, st]) => {
                    const pct = Math.round(st.hit_rate * 100);
                    return (
                      <div key={h} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{horizonLabel(h)} ({st.resolved.toLocaleString()})</span>
                          <span>{pct}% · Brier {st.brier.toFixed(3)}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: pct >= 55 ? '#16a34a' : pct >= 35 ? '#d97706' : '#dc2626',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {scorecard.calibration && scorecard.calibration.length > 0 && (
                <div className="np-well p-3.5 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    Calibration (Predicted vs Actual)
                  </div>
                  {scorecard.calibration.map((c) => {
                    const pred = Math.round(c.avg_predicted * 100);
                    const obs = Math.round(c.observed * 100);
                    return (
                      <div key={c.bin} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span>{c.bin} (n={c.n})</span>
                          <span>Pred {pred}% · Actual {obs}%</span>
                        </div>
                        <div className="relative h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                          <div className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: `${pred}%`, backgroundColor: '#64748b' }} />
                          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${obs}%`, backgroundColor: 'var(--np-accent)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recently graded */}
            {scorecard.recent && scorecard.recent.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                  Recently Graded Forecasts
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {scorecard.recent.slice(0, 8).map((r, idx) => {
                    const hit = r.verdict?.toLowerCase() === 'yes' || r.outcome === 1;
                    return (
                      <div key={`${r.statement}-${idx}`} className="np-well p-3 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold leading-snug flex-1">{r.statement}</span>
                          <span
                            className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full flex-shrink-0"
                            style={{
                              backgroundColor: hit ? 'rgba(22,163,74,0.15)' : 'rgba(220,38,38,0.14)',
                              color: hit ? '#15803d' : '#dc2626',
                            }}
                          >
                            {r.verdict ?? (hit ? 'yes' : 'no')}
                          </span>
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                          {horizonLabel(r.horizon)}
                          {typeof r.probability === 'number' ? ` · Predicted ${Math.round(r.probability * 100)}%` : ''}
                          {r.location ? ` · ${r.location}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )
      )}
    </section>
  );
};
