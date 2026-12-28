import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Globe,
  RefreshCw,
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
  PythiaEventsResponse,
  PythiaMarketPulse,
  PythiaMarketWatch,
  PythiaPrediction,
  PythiaScorecard,
  PythiaWorldBrief,
} from '../services/pythia';

type PythiaTab = 'watch' | 'forecasts' | 'pulse' | 'brief' | 'events' | 'scorecard';

function probColor(p: number): string {
  if (p >= 0.7) return 'var(--np-accent-ink)';
  if (p >= 0.4) return 'var(--np-amber-ink)';
  return 'var(--np-muted)';
}

export const PythiaCard: React.FC = () => {
  const [tab, setTab] = useState<PythiaTab>('watch');
  const [horizon, setHorizon] = useState<string>('');
  const [topic, setTopic] = useState<string>('');
  const [topicQuery, setTopicQuery] = useState<string>('');
  const [eventDomain, setEventDomain] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const [watch, setWatch] = useState<PythiaMarketWatch | null>(null);
  const [forecasts, setForecasts] = useState<PythiaPrediction[] | null>(null);
  const [pulse, setPulse] = useState<PythiaMarketPulse | null>(null);
  const [brief, setBrief] = useState<PythiaWorldBrief | null>(null);
  const [events, setEvents] = useState<PythiaEventsResponse | null>(null);
  const [scorecard, setScorecard] = useState<PythiaScorecard | null>(null);

  const loadActiveTab = async (force = false) => {
    setLoading(true);
    try {
      if (tab === 'watch' && (force || !watch)) {
        setWatch(await fetchPythiaMarketWatch());
      } else if (tab === 'forecasts' && (force || !forecasts)) {
        const res = await fetchPythiaPredictions(horizon || undefined, 12);
        setForecasts(res?.predictions ?? []);
      } else if (tab === 'pulse' && (force || !pulse)) {
        setPulse(await fetchPythiaMarketPulse(topicQuery || undefined));
      } else if (tab === 'brief' && (force || !brief)) {
        setBrief(await fetchPythiaWorldBrief());
      } else if (tab === 'events' && (force || !events)) {
        setEvents(await fetchPythiaEvents(eventDomain || undefined, 15));
      } else if (tab === 'scorecard' && (force || !scorecard)) {
        setScorecard(await fetchPythiaScorecard());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActiveTab(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'forecasts') loadActiveTab(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [horizon]);

  useEffect(() => {
    if (tab === 'events') loadActiveTab(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventDomain]);

  useEffect(() => {
    if (tab === 'pulse') loadActiveTab(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicQuery]);

  const navTabs: { key: PythiaTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'watch', label: 'Market Watch', icon: TrendingUp },
    { key: 'forecasts', label: 'Forecasts', icon: Sparkles },
    { key: 'pulse', label: 'Market Pulse', icon: Activity },
    { key: 'brief', label: 'World Brief', icon: Globe },
    { key: 'events', label: 'Events', icon: Activity },
    { key: 'scorecard', label: 'Scorecard', icon: BarChart3 },
  ];

  const renderContent = () => {
    if (loading) {
      return (
        <p className="text-sm py-4" style={{ color: 'var(--np-muted)' }}>
          Querying live Pythia feed…
        </p>
      );
    }

    if (tab === 'watch') {
      const items = watch?.pythia_watch ?? [];
      if (items.length === 0) {
        return <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>No flagged market tickers right now.</p>;
      }
      return (
        <div className="space-y-3">
          {watch?.watchlist && watch.watchlist.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {watch.watchlist.map((sym) => (
                <span
                  key={sym}
                  className="text-[11px] font-bold px-2 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: 'var(--np-surface-2)',
                    borderColor: 'var(--np-border)',
                    color: 'var(--np-ink)',
                  }}
                >
                  {sym}
                </span>
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
            {items.map((it, idx) => (
              <div key={`${it.symbol}-${it.prediction_id ?? idx}`} className="np-well p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-extrabold">{it.symbol}</span>
                    {it.theme && (
                      <span className="text-[10px] font-semibold truncate" style={{ color: 'var(--np-muted)' }}>
                        {it.theme}
                      </span>
                    )}
                  </div>
                  {typeof it.probability === 'number' && (
                    <span className="text-xs font-extrabold flex-shrink-0" style={{ color: probColor(it.probability) }}>
                      {Math.round(it.probability * 100)}%
                      {it.horizon ? ` · ${it.horizon}` : ''}
                    </span>
                  )}
                </div>
                {it.why && (
                  <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>
                    {it.why}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (tab === 'forecasts') {
      const list = forecasts ?? [];
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['', 'All'],
              ['24h', '24h'],
              ['week', 'Week'],
              ['month', 'Month'],
              ['year', 'Year'],
            ].map(([val, label]) => (
              <button
                key={label}
                onClick={() => setHorizon(val)}
                className="px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
                style={
                  horizon === val
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
                }
              >
                {label}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>No forecasts found for this horizon.</p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {list.map((p) => (
                <div key={p.id} className="np-well p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs sm:text-sm font-bold leading-snug flex-1">{p.statement}</p>
                    <div className="text-right flex-shrink-0">
                      <div className="text-base font-extrabold" style={{ color: probColor(p.probability) }}>
                        {Math.round(p.probability * 100)}%
                      </div>
                      <div className="text-[10px] font-semibold uppercase" style={{ color: 'var(--np-muted)' }}>
                        {p.horizon}
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-border)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round(p.probability * 100)}%`,
                        backgroundColor: 'var(--np-accent)',
                      }}
                    />
                  </div>
                  {p.reasoning && (
                    <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>
                      {p.reasoning}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.location && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border" style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}>
                        {p.location}
                      </span>
                    )}
                    {p.split && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--np-danger-soft)', color: 'var(--np-danger-ink)' }}>
                        Council Split
                      </span>
                    )}
                    {p.agents?.map((a) => (
                      <span
                        key={a.name}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: 'var(--np-surface)', color: 'var(--np-ink)' }}
                        title={a.note}
                      >
                        {a.name}: {Math.round(a.probability * 100)}%
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (tab === 'pulse') {
      const odds = pulse?.crowd_odds?.slice(0, 12) ?? [];
      return (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTopicQuery(topic.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Filter topic (e.g. fed, grain, oil, bitcoin)…"
              className="flex-1 px-3 py-1.5 rounded-lg border text-xs focus:outline-none"
              style={{
                backgroundColor: 'var(--np-surface-2)',
                borderColor: 'var(--np-border)',
                color: 'var(--np-ink)',
              }}
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              style={{ backgroundColor: 'var(--np-accent)', color: '#ffffff' }}
            >
              Filter
            </button>
          </form>
          {odds.length === 0 ? (
            <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>No crowd odds matched that topic.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
              {odds.map((o, idx) => (
                <div key={`${o.question}-${idx}`} className="np-well p-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    {o.url ? (
                      <a
                        href={o.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold hover:underline leading-snug"
                      >
                        {o.question}
                      </a>
                    ) : (
                      <span className="text-xs font-bold leading-snug">{o.question}</span>
                    )}
                    <span className="text-xs font-extrabold flex-shrink-0" style={{ color: probColor(o.prob) }}>
                      {o.prob < 0.01 ? '<1%' : `${Math.round(o.prob * 100)}%`}
                    </span>
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                    {o.source ?? 'market'}
                    {typeof o.volume === 'number' && o.volume > 0 ? ` · $${Math.round(o.volume).toLocaleString()} vol` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (tab === 'brief') {
      if (!brief) {
        return <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>World brief unavailable.</p>;
      }
      const topDomains = Object.entries(brief.domains ?? {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12);
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }}>
              {brief.event_count} live events
            </span>
            {topDomains.map(([d, count]) => (
              <span
                key={d}
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
              >
                {d}: {count}
              </span>
            ))}
          </div>
          <pre
            className="text-xs leading-relaxed whitespace-pre-wrap font-sans p-3.5 rounded-xl border max-h-96 overflow-y-auto"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
          >
            {brief.text}
          </pre>
        </div>
      );
    }

    if (tab === 'events') {
      const list = events?.events ?? [];
      const domains = events?.domains_available ?? ['markets', 'futures', 'weatherAlerts', 'seismic', 'energy', 'conflict'];
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setEventDomain('')}
              className="px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
              style={
                eventDomain === ''
                  ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
              }
            >
              All
            </button>
            {domains.slice(0, 8).map((d) => (
              <button
                key={d}
                onClick={() => setEventDomain(d)}
                className="px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
                style={
                  eventDomain === d
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
                }
              >
                {d}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>No events found.</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {list.map((ev) => (
                <div key={ev.id} className="np-well p-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    {ev.url ? (
                      <a href={ev.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold hover:underline leading-snug">
                        {ev.title}
                      </a>
                    ) : (
                      <span className="text-xs font-bold leading-snug">{ev.title}</span>
                    )}
                    {ev.category && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0" style={{ backgroundColor: 'var(--np-surface)', color: 'var(--np-muted)' }}>
                        {ev.category}
                      </span>
                    )}
                  </div>
                  {ev.summary && ev.summary !== ev.title && (
                    <p className="text-[11px] line-clamp-2" style={{ color: 'var(--np-muted)' }}>
                      {ev.summary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // Scorecard
    if (!scorecard) {
      return <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>Scorecard unavailable.</p>;
    }
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="np-well p-3">
            <div className="text-[10px] uppercase font-bold" style={{ color: 'var(--np-muted)' }}>Brier Score</div>
            <div className="text-xl font-extrabold">{scorecard.brier.toFixed(3)}</div>
            <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>0.0 ideal · 0.25 coin</div>
          </div>
          <div className="np-well p-3">
            <div className="text-[10px] uppercase font-bold" style={{ color: 'var(--np-muted)' }}>Hit Rate</div>
            <div className="text-xl font-extrabold">{Math.round(scorecard.hit_rate * 100)}%</div>
          </div>
          <div className="np-well p-3">
            <div className="text-[10px] uppercase font-bold" style={{ color: 'var(--np-muted)' }}>Resolved</div>
            <div className="text-xl font-extrabold">{scorecard.resolved.toLocaleString()}</div>
          </div>
          <div className="np-well p-3">
            <div className="text-[10px] uppercase font-bold" style={{ color: 'var(--np-muted)' }}>Open</div>
            <div className="text-xl font-extrabold">{scorecard.open.toLocaleString()}</div>
          </div>
        </div>
        {scorecard.personas && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Object.entries(scorecard.personas).map(([name, stats]) => (
              <div key={name} className="np-well p-2.5 text-center">
                <div className="text-xs font-bold">{name}</div>
                <div className="text-sm font-extrabold" style={{ color: 'var(--np-accent-ink)' }}>
                  {stats.brier.toFixed(3)}
                </div>
                <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>{stats.resolved} graded</div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Project Pythia — Global Forecasts &amp; Market Signals</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            Live read-only feed from projectpythia.com/mcp
          </p>
        </div>
        <button
          onClick={() => loadActiveTab(true)}
          disabled={loading}
          className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80 disabled:opacity-50"
          style={{
            backgroundColor: 'var(--np-surface-2)',
            borderColor: 'var(--np-border)',
            color: 'var(--np-ink)',
          }}
          title="Refresh Pythia"
          aria-label="Refresh Pythia"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {navTabs.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {renderContent()}
    </section>
  );
};
