import React, { useEffect, useState } from 'react';
import { Flame, Sunrise, Sunset, Calendar, MapPin, Wheat, Radio, Construction, CloudRain } from 'lucide-react';
import { DaylightInfo, formatLocalClock, formatDuration } from '../services/sun';
import { WeatherTelemetry } from '../services/types';
import { getActiveTodaySkate, getUpcomingSkates, todayTorontoIso } from '../services/skating';
import { getUpcomingEvents } from '../services/communityNewsletter';
import { OntarioRetailFuelReport, getElmaLandfillStatus } from '../services/local';
import { CommodityFuture } from '../services/agri';

// 1. Live North Perth Clock + Pulsing LIVE Beacon
export const LiveLocalClock: React.FC = () => {
  const [clock, setClock] = useState('');
  useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleTimeString('en-CA', {
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'America/Toronto',
        })
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span
      className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border"
      style={{
        backgroundColor: 'var(--np-accent-soft)',
        borderColor: 'var(--np-accent-border)',
        color: 'var(--np-accent-ink)',
      }}
    >
      <span className="relative flex h-2 w-2">
        <span
          className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
          style={{ backgroundColor: 'var(--np-accent)' }}
        />
        <span
          className="relative inline-flex rounded-full h-2 w-2"
          style={{ backgroundColor: 'var(--np-accent)' }}
        />
      </span>
      <span>LIVE</span>
      <span className="opacity-60">•</span>
      <span>{clock}</span>
    </span>
  );
};

// 2. Dynamic Atmospheric Hero Backdrop (reacts to live weather + time of day)
export function getWeatherHeroGradient(weather: WeatherTelemetry | null): {
  gradient: string;
  showSnow: boolean;
} {
  if (!weather) {
    return {
      gradient: 'linear-gradient(135deg, #1b4332 0%, #2d6a4f 52%, #1e3a5f 100%)',
      showSnow: false,
    };
  }
  const label = weather.conditionLabel.toLowerCase();
  const isSnow = /snow|flurr|sleet|ice|blizzard/.test(label);
  const isRain = /rain|shower|drizzle|storm|thunder/.test(label);
  const isClear = /clear|sun|fair/.test(label);

  if (!weather.isDay) {
    return {
      gradient: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1d3557 100%)',
      showSnow: isSnow,
    };
  }
  if (isSnow) {
    return {
      gradient: 'linear-gradient(135deg, #1e3a5f 0%, #2c5282 55%, #3b6e8c 100%)',
      showSnow: true,
    };
  }
  if (isRain) {
    return {
      gradient: 'linear-gradient(135deg, #1e293b 0%, #334155 55%, #1e40af 100%)',
      showSnow: false,
    };
  }
  if (isClear) {
    return {
      gradient: 'linear-gradient(135deg, #14532d 0%, #1d6f42 50%, #0369a1 100%)',
      showSnow: false,
    };
  }
  // Overcast / Cloudy daytime — crisp Ontario sky slate-to-pine
  return {
    gradient: 'linear-gradient(135deg, #1d4d3a 0%, #2b5876 55%, #4e4376 100%)',
    showSnow: false,
  };
}

const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 5.7 + 2) % 98}%`,
  size: 3 + (i % 4),
  duration: `${5 + (i % 5) * 1.4}s`,
  delay: `${-(i * 0.7)}s`,
}));

export const SnowParticles: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
    {FLAKES.map((f, i) => (
      <span
        key={i}
        className="np-snowflake"
        style={{
          left: f.left,
          width: `${f.size}px`,
          height: `${f.size}px`,
          animationDuration: f.duration,
          animationDelay: f.delay,
        }}
      />
    ))}
  </div>
);

// 3. Rotating Live Wind Compass Rose SVG
export const WindCompass: React.FC<{ deg: number; speedKmh: number }> = ({ deg, speedKmh }) => {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  return (
    <div className="flex items-center gap-2.5 bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl px-3 py-2">
      <svg viewBox="0 0 48 48" className="w-10 h-10 flex-shrink-0" aria-label={`Wind from ${cardinal}`}>
        <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
        <text x="24" y="9" textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize="6" fontWeight="700">N</text>
        <text x="24" y="43" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="6" fontWeight="600">S</text>
        <text x="41" y="26" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="6" fontWeight="600">E</text>
        <text x="7" y="26" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="6" fontWeight="600">W</text>
        <g transform={`rotate(${deg} 24 24)`} style={{ transition: 'transform 0.6s ease' }}>
          <polygon points="24,11 28,26 24,23 20,26" fill="#fde047" />
          <circle cx="24" cy="24" r="2.5" fill="#ffffff" />
        </g>
      </svg>
      <div className="text-left leading-tight">
        <div className="text-[11px] text-white/75 font-medium">Wind {cardinal}</div>
        <div className="text-sm font-extrabold text-white">{speedKmh} km/h</div>
      </div>
    </div>
  );
};

// 4. Visual Spray Delta-T Arc Gauge (0°C to 12°C, sweet spot 2–8°C)
export const DeltaTGauge: React.FC<{ deltaT: number }> = ({ deltaT }) => {
  const clamped = Math.max(0, Math.min(12, deltaT));
  const pct = clamped / 12;
  const angle = -90 + pct * 180; // -90deg (left) to +90deg (right)
  const inSweetSpot = deltaT >= 2 && deltaT <= 8;

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 120 70" className="w-28 h-16" aria-label={`Delta-T ${deltaT}°C`}>
        {/* Track background */}
        <path d="M 12 60 A 48 48 0 0 1 108 60" fill="none" stroke="var(--np-border)" strokeWidth="9" strokeLinecap="round" />
        {/* Sweet spot 2–8°C (16.6% to 66.6% along arc) */}
        <path d="M 18.4 36 A 48 48 0 0 1 84 18.4" fill="none" stroke="var(--np-accent)" strokeWidth="9" strokeLinecap="round" opacity="0.85" />
        {/* Needle */}
        <g transform={`rotate(${angle} 60 60)`} style={{ transition: 'transform 0.5s cubic-bezier(0.22,1,0.36,1)' }}>
          <line x1="60" y1="60" x2="60" y2="18" stroke="var(--np-ink)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="60" cy="60" r="4.5" fill={inSweetSpot ? 'var(--np-accent)' : 'var(--np-amber-ink)'} />
        </g>
        <text x="10" y="69" fontSize="8" fill="var(--np-muted)">0°</text>
        <text x="53" y="10" fontSize="8" fill="var(--np-accent-ink)" fontWeight="700">2–8°</text>
        <text x="100" y="69" fontSize="8" fill="var(--np-muted)">12°</text>
      </svg>
      <span className="text-[11px] font-bold -mt-1" style={{ color: inSweetSpot ? 'var(--np-accent-ink)' : 'var(--np-amber-ink)' }}>
        ΔT {deltaT}°C
      </span>
    </div>
  );
};

// 5. Visual Sun-Arc Daylight Tracker
export const SunArcWidget: React.FC<{ info: DaylightInfo }> = ({ info }) => {
  const now = Date.now();
  const start = info.sunrise.getTime();
  const end = info.sunset.getTime();
  const progress = Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start)));

  // Quadratic bezier point along M 16 66 Q 110 2 204 66
  const t = progress;
  const x = (1 - t) * (1 - t) * 16 + 2 * (1 - t) * t * 110 + t * t * 204;
  const y = (1 - t) * (1 - t) * 66 + 2 * (1 - t) * t * 2 + t * t * 66;

  return (
    <div className="space-y-3">
      <div className="relative flex justify-center">
        <svg viewBox="0 0 220 78" className="w-full max-w-[260px] h-20 overflow-visible">
          <defs>
            <linearGradient id="npSunArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="50%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
          </defs>
          {/* Horizon */}
          <line x1="8" y1="66" x2="212" y2="66" stroke="var(--np-border)" strokeWidth="1.5" strokeDasharray="3 3" />
          {/* Arc track */}
          <path d="M 16 66 Q 110 2 204 66" fill="none" stroke="url(#npSunArcGrad)" strokeWidth="3" opacity="0.45" />
          {/* Glowing Sun dot */}
          {info.isDaylight && (
            <g>
              <circle cx={x} cy={y} r="10" fill="#fbbf24" opacity="0.25" />
              <circle cx={x} cy={y} r="5.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
            </g>
          )}
        </svg>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="np-well p-2.5">
          <div className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--np-muted)' }}>
            <Sunrise className="w-3.5 h-3.5" /> Sunrise
          </div>
          <div className="text-sm sm:text-base font-bold mt-0.5">{formatLocalClock(info.sunrise)}</div>
        </div>
        <div className="np-well p-2.5">
          <div className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--np-muted)' }}>
            <Sunset className="w-3.5 h-3.5" /> Sunset
          </div>
          <div className="text-sm sm:text-base font-bold mt-0.5">{formatLocalClock(info.sunset)}</div>
        </div>
        <div className="np-well p-2.5">
          <div className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--np-muted)' }}>
            <Flame className="w-3.5 h-3.5" /> Burn Cutoff
          </div>
          <div className="text-sm sm:text-base font-bold mt-0.5" style={{ color: 'var(--np-amber-ink)' }}>
            {formatLocalClock(info.burnCutoff)}
          </div>
        </div>
      </div>

      <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
        Daylight today: <strong>{formatDuration(info.dayLengthMinutes)}</strong> • Rural burn permits end 2h before sunset.
      </p>
    </div>
  );
};

// 6. Live Scrolling Local Ticker Strip (Weather, Today's Free Skate, Fuel, Town Status)
export const LocalLiveTicker: React.FC<{
  weather: WeatherTelemetry | null;
  onJumpToSkating: () => void;
  onJumpToPrices: () => void;
}> = ({ weather, onJumpToSkating, onJumpToPrices }) => {
  const todayIso = todayTorontoIso();
  const todaySkate = getActiveTodaySkate();
  const freeArenas: string[] = [];
  if (todaySkate) {
    if (todaySkate.listowel && todaySkate.listowel !== 'NO_SKATING') freeArenas.push(`Listowel (${todaySkate.listowel})`);
    if (todaySkate.wallace && todaySkate.wallace !== 'NO_SKATING') freeArenas.push(`Wallace (${todaySkate.wallace})`);
    if (todaySkate.monkton && todaySkate.monkton !== 'NO_SKATING') freeArenas.push(`Monkton (${todaySkate.monkton})`);
  }
  const nextSkate = getUpcomingSkates().find(
    (r) =>
      (r.listowel && r.listowel !== 'NO_SKATING') ||
      (r.wallace && r.wallace !== 'NO_SKATING') ||
      (r.monkton && r.monkton !== 'NO_SKATING')
  );
  const nextSkateLabel = nextSkate
    ? new Date(`${nextSkate.date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })
    : null;

  const nextEvent = getUpcomingEvents(todayIso)[0] ?? null;

  const items: { text: string; onClick?: () => void }[] = [
    {
      text: weather
        ? `LISTOWEL NOW: ${Math.round(weather.temperatureC)}°C ${weather.conditionLabel} • Wind ${weather.windSpeedKmh} km/h`
        : 'NORTH PERTH LIVE LOCAL FEED',
    },
    {
      text:
        freeArenas.length > 0
          ? `FREE PUBLIC SKATING TODAY (12:00–1:20 PM): ${freeArenas.join(' • ')}`
          : nextSkateLabel
          ? `NEXT FREE PUBLIC SKATE: ${nextSkateLabel} (12:00–1:20 PM) — tap for arenas & sponsors`
          : 'PUBLIC SKATING: Check 2026/27 schedule for upcoming FREE sponsored skates',
      onClick: onJumpToSkating,
    },
    {
      text: 'ELMA LANDFILL: 7080 Road 166, Atwood • Tue–Fri 8:30–1:00 • Sat 8:30–2:00',
    },
    ...(nextEvent
      ? [
          {
            text: `UPCOMING: ${nextEvent.title.toUpperCase()} — ${nextEvent.dateLabel} (${nextEvent.time})`,
          },
        ]
      : []),
    {
      text: 'BRUSSELS LIVESTOCK & ONTARIO PUMP PRICES: Live updates under Prices',
      onClick: onJumpToPrices,
    },
  ];

  return (
    <div
      className="border-b overflow-hidden py-1.5 text-xs font-semibold flex-shrink-0 select-none"
      style={{
        backgroundColor: 'var(--np-accent)',
        borderColor: 'var(--np-accent-hover)',
        color: '#ffffff',
      }}
    >
      <div className="np-ticker-track">
        {[0, 1].map((dup) => (
          <div key={dup} className="flex items-center gap-8 pr-8 whitespace-nowrap">
            {items.map((item, idx) => (
              <button
                key={`${dup}-${idx}`}
                onClick={item.onClick}
                className="inline-flex items-center gap-2 hover:underline cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                <span>{item.text}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

// 6b. Prices-only live scrolling ticker (shown exclusively on the Prices tab)
export const PricesLiveTicker: React.FC<{
  usdCadRate: number | null;
  retailFuel: OntarioRetailFuelReport | null;
  commodities: CommodityFuture[];
}> = ({ usdCadRate, retailFuel, commodities }) => {
  type TickerEntry = {
    label: string;
    value: string;
    sub?: string;
    delta?: string;
    up?: boolean;
    down?: boolean;
  };

  const items: TickerEntry[] = [];

  for (const c of commodities) {
    const pct = Number.isFinite(c.changePercent) ? c.changePercent : 0;
    const chg = Number.isFinite(c.changeValue) ? c.changeValue : 0;
    const sign = pct > 0 ? '+' : '';
    const chgSign = chg > 0 ? '+' : '';
    const isCents = c.unit.startsWith('¢');
    const shortName = c.name.replace(/\s*\(CBOT\)|\s*\(CME\)|\s*\(NYMEX\)/gi, '').toUpperCase();
    const valStr = isCents ? `${c.price.toFixed(2)} ${c.unit}` : `$${c.price.toFixed(2)} ${c.unit.replace('$/', '/')}`;
    const chgStr = isCents ? `${chgSign}${chg.toFixed(2)}¢` : `${chgSign}$${chg.toFixed(2)}`;

    items.push({
      label: c.contract ? `${shortName} ${c.contract.toUpperCase()}` : shortName,
      value: valStr,
      delta: `${chgStr} (${sign}${pct.toFixed(2)}%)`,
      up: pct > 0 || chg > 0,
      down: pct < 0 || chg < 0,
    });

    // Live CAD/bu & CAD/tonne equivalents for North Perth cash grain
    if (usdCadRate && (c.symbol === 'ZC=F' || c.symbol === 'ZS=F' || c.symbol === 'ZW=F')) {
      const buPerTonne = c.symbol === 'ZC=F' ? 39.368 : 36.744;
      const cadBu = c.price * usdCadRate;
      const cadT = cadBu * buPerTonne;
      const grainTag = c.symbol === 'ZC=F' ? 'CORN' : c.symbol === 'ZS=F' ? 'SOY' : 'WHEAT';
      items.push({
        label: `${grainTag} CAD`,
        value: `$${cadBu.toFixed(2)}/bu`,
        sub: `$${cadT.toFixed(0)}/t`,
      });
    }
  }

  if (usdCadRate !== null) {
    items.push({
      label: 'USD/CAD',
      value: usdCadRate.toFixed(4),
      sub: `CAD/USD ${(1 / usdCadRate).toFixed(4)}`,
    });
  }

  if (retailFuel?.fuels?.length) {
    for (const f of retailFuel.fuels) {
      const wk = f.weekChangeCents;
      const wkSign = wk !== null && wk > 0 ? '+' : '';
      items.push({
        label: `${f.label.toUpperCase()} (LONDON)`,
        value: `${f.londonCentsPerL.toFixed(1)}¢/L`,
        sub: `S.ON ${f.southernAvgCentsPerL.toFixed(1)}¢`,
        delta: wk !== null ? `${wkSign}${wk.toFixed(1)}¢ wk` : undefined,
        up: wk !== null && wk < 0, // Lower pump price is good news (green)
        down: wk !== null && wk > 0,
      });
    }
  }

  if (items.length === 0) {
    items.push({ label: 'MARKETS', value: 'Loading live CBOT, FX & Ontario fuel prices…' });
  } else {
    items.push({
      label: 'FEEDS',
      value: 'CBOT/CME ~10m delayed',
      sub: retailFuel?.surveyDate ? `Fuel survey ${retailFuel.surveyDate}` : undefined,
    });
  }

  return (
    <div
      className="border-b overflow-hidden py-2 text-sm font-mono font-semibold flex-shrink-0 select-none"
      style={{
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        color: '#f8fafc',
      }}
      aria-label="Live commodity, grain CAD, FX, and Ontario fuel prices ticker"
    >
      <div className="np-ticker-track" style={{ animationDuration: '80s' }}>
        {[0, 1].map((dup) => (
          <div key={dup} className="flex items-center gap-6 pr-6 whitespace-nowrap">
            {items.map((item, idx) => (
              <span key={`${dup}-${idx}`} className="inline-flex items-center gap-2">
                <span className="text-amber-400 tracking-wide">{item.label}</span>
                <span className="text-white font-bold">{item.value}</span>
                {item.sub && <span className="text-sky-300 font-medium">{item.sub}</span>}
                {item.delta && (
                  <span
                    className={
                      item.up
                        ? 'text-emerald-400'
                        : item.down
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }
                  >
                    {item.delta}
                  </span>
                )}
                <span className="text-slate-600 pl-2">|</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export interface LiveScoreGame {
  id: string;
  league: 'NHL' | 'NFL' | 'NBA' | 'MLB';
  state: 'in' | 'post' | 'pre';
  statusText: string;
  awayTeam: string;
  awayScore: string;
  homeTeam: string;
  homeScore: string;
  isLocal: boolean;
}

// 6c. Real-time sports scores ticker (shown exclusively on the News tab)
export const SportsScoresTicker: React.FC<{ games: LiveScoreGame[] }> = ({ games }) => {
  const hasGames = games.length > 0;
  return (
    <div
      className="border-b overflow-hidden py-2.5 text-sm font-sans font-semibold flex-shrink-0 select-none"
      style={{
        backgroundColor: '#0b1220',
        borderColor: '#334155',
        color: '#f8fafc',
      }}
      aria-label="Live NHL, NFL, NBA, and MLB sports scores ticker"
    >
      <div className="np-ticker-track" style={{ animationDuration: hasGames ? '125s' : '30s' }}>
        {[0, 1].map((dup) => (
          <div key={dup} className="flex items-center gap-4 pr-4 whitespace-nowrap">
            {!hasGames ? (
              <span className="inline-flex items-center gap-2 text-slate-200">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>LIVE SCORES • Loading NHL, NFL, NBA &amp; MLB scoreboards…</span>
              </span>
            ) : (
              games.map((g) => (
                <span
                  key={`${dup}-${g.id}`}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border"
                  style={
                    g.isLocal
                      ? { backgroundColor: '#1e293b', borderColor: '#f59e0b' }
                      : { backgroundColor: '#111827', borderColor: '#334155' }
                  }
                >
                  {g.state === 'in' && (
                    <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-extrabold tracking-wide px-1.5 py-0.5 rounded ${
                      g.isLocal
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-700 text-white'
                    }`}
                  >
                    {g.league}
                  </span>
                  <span className="text-white font-bold">{g.awayTeam}</span>
                  {g.state !== 'pre' && (
                    <span className="text-amber-300 font-extrabold text-[15px] tabular-nums">
                      {g.awayScore}
                    </span>
                  )}
                  <span className="text-slate-300 font-normal">
                    {g.state === 'pre' ? '@' : '–'}
                  </span>
                  <span className="text-white font-bold">{g.homeTeam}</span>
                  {g.state !== 'pre' && (
                    <span className="text-amber-300 font-extrabold text-[15px] tabular-nums">
                      {g.homeScore}
                    </span>
                  )}
                  <span
                    className={`text-xs font-bold pl-1 border-l border-slate-600 ${
                      g.state === 'in' ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {g.statusText}
                  </span>
                </span>
              ))
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// 7. Highlight Banner if TODAY has Free Sponsored Public Skating (hidden after 1:20 PM)
export const TodayFreeSkateBanner: React.FC<{ onJumpToSkating: () => void }> = ({ onJumpToSkating }) => {
  const row = getActiveTodaySkate();
  if (!row) return null;

  const spots: string[] = [];
  if (row.listowel && row.listowel !== 'NO_SKATING') spots.push(`Listowel (${row.listowel})`);
  if (row.wallace && row.wallace !== 'NO_SKATING') spots.push(`Wallace (${row.wallace})`);
  if (row.monkton && row.monkton !== 'NO_SKATING') spots.push(`Monkton (${row.monkton})`);
  if (spots.length === 0) return null;

  return (
    <button
      onClick={onJumpToSkating}
      className="w-full text-left p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-transform hover:-translate-y-0.5"
      style={{
        background: 'linear-gradient(135deg, var(--np-accent-soft) 0%, var(--np-sky-soft) 100%)',
        borderColor: 'var(--np-accent-border)',
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="flex items-center justify-center w-10 h-10 rounded-xl flex-shrink-0"
          style={{ backgroundColor: 'var(--np-accent)', color: '#ffffff' }}
        >
          <Calendar className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider"
              style={{ backgroundColor: 'var(--np-accent)', color: '#ffffff' }}
            >
              FREE TODAY • 12:00–1:20 PM
            </span>
            <span className="text-sm font-extrabold">Free Sponsored Public Skating</span>
          </div>
          <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--np-muted)' }}>
            {spots.join('  •  ')}
          </p>
        </div>
      </div>
      <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--np-accent-ink)' }}>
        View Schedule →
      </span>
    </button>
  );
};

// 8. Rich Hero Banner for the LOCAL tab
export const LocalTabHero: React.FC<{
  onOpenRoadsModal: () => void;
  onJumpToSkating: () => void;
}> = ({ onOpenRoadsModal, onJumpToSkating }) => {
  const elma = getElmaLandfillStatus();
  return (
    <section
      className="rounded-2xl p-5 sm:p-6 text-white relative overflow-hidden shadow-md"
      style={{ background: 'linear-gradient(135deg, #14532d 0%, #1d5c3a 48%, #0f4c5c 100%)' }}
    >
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200">
            <MapPin className="w-3.5 h-3.5" />
            <span>North Perth Community Hub</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Listowel • Atwood • Monkton
          </h2>
          <p className="text-xs sm:text-sm text-white/80">
            Live municipal status, skating &amp; events, garbage schedule, highway cams &amp; local news
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-xs border border-white/15 text-xs">
            <div className="text-white/70 font-medium">Elma Landfill</div>
            <div className="font-extrabold text-sm">{elma.open ? 'Open Now' : 'Closed'}</div>
          </div>

          <button
            onClick={onJumpToSkating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/25 text-xs sm:text-sm font-bold cursor-pointer transition-all hover:-translate-y-0.5"
          >
            <Calendar className="w-4 h-4 text-sky-200" />
            <span>Public Skating</span>
          </button>

          <button
            onClick={onOpenRoadsModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-extrabold cursor-pointer transition-all hover:-translate-y-0.5 shadow-sm"
          >
            <Construction className="w-4 h-4" />
            <span>Road Closures</span>
          </button>
        </div>
      </div>
    </section>
  );
};

// 9. Rich Hero Banner for the PRICES tab
export const PricesTabHero: React.FC<{
  usdCadRate: number | null;
  retailFuel: OntarioRetailFuelReport | null;
  commodities: CommodityFuture[];
}> = ({ usdCadRate, retailFuel, commodities }) => {
  type HeroStat = {
    label: string;
    value: string;
    sub: string;
    delta?: string;
    deltaTone?: 'up' | 'down' | 'flat';
  };

  const stats: HeroStat[] = [];

  for (const c of commodities) {
    const pct = Number.isFinite(c.changePercent) ? c.changePercent : 0;
    const sign = pct > 0 ? '+' : '';
    const isCents = c.unit.startsWith('¢');
    const shortName = c.name.replace(/\s*\(CBOT\)|\s*\(CME\)|\s*\(NYMEX\)/gi, '');
    const cadSub =
      usdCadRate && !isCents ? `CAD $${(c.price * usdCadRate).toFixed(2)}/bu` : c.exchange;
    stats.push({
      label: c.contract ? `${shortName} (${c.contract})` : shortName,
      value: isCents ? `${c.price.toFixed(2)} ${c.unit}` : `$${c.price.toFixed(2)}`,
      sub: isCents ? `${c.exchange} ${c.unit}` : `USD/bu • ${cadSub}`,
      delta: `${sign}${pct.toFixed(2)}%`,
      deltaTone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    });
  }

  stats.push({
    label: 'USD / CAD',
    value: usdCadRate ? `$${usdCadRate.toFixed(4)}` : '—',
    sub: usdCadRate ? `1 CAD = $${(1 / usdCadRate).toFixed(4)} USD` : 'Exchange rate',
  });

  if (retailFuel?.fuels?.length) {
    for (const f of retailFuel.fuels) {
      const wk = f.weekChangeCents;
      const wkSign = wk !== null && wk > 0 ? '+' : '';
      stats.push({
        label: `London ${f.label}`,
        value: `${f.londonCentsPerL.toFixed(1)}¢/L`,
        sub: `S. ON avg ${f.southernAvgCentsPerL.toFixed(1)}¢/L`,
        delta: wk !== null ? `${wkSign}${wk.toFixed(1)}¢ wk` : undefined,
        deltaTone: wk === null || wk === 0 ? 'flat' : wk < 0 ? 'up' : 'down',
      });
    }
  } else {
    stats.push(
      { label: 'London Gas', value: '—', sub: 'Retail avg' },
      { label: 'London Diesel', value: '—', sub: 'Retail avg' }
    );
  }

  return (
    <section
      className="rounded-2xl p-5 sm:p-6 text-white relative overflow-hidden shadow-md"
      style={{ background: 'linear-gradient(135deg, #78350f 0%, #92400e 42%, #1d5c3a 100%)' }}
    >
      <div className="relative z-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-200">
              <Wheat className="w-3.5 h-3.5" />
              <span>Ontario Farm &amp; Fuel Markets</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
              Pump Prices, Livestock &amp; Cash Grain
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold">
            <Radio className="w-3.5 h-3.5 text-amber-300" />
            Live Ontario &amp; CBOT Feeds
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {stats.map((s) => (
            <div
              key={s.label}
              className="rounded-xl p-3 bg-white/10 backdrop-blur-xs border border-white/15"
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/75 truncate">
                  {s.label}
                </div>
                {s.delta && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
                      s.deltaTone === 'up'
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : s.deltaTone === 'down'
                        ? 'bg-rose-500/25 text-rose-200'
                        : 'bg-white/15 text-white/80'
                    }`}
                  >
                    {s.delta}
                  </span>
                )}
              </div>
              <div className="flex items-end justify-between gap-2 mt-0.5">
                <div className="min-w-0">
                  <div className="text-lg sm:text-xl font-extrabold text-white truncate">{s.value}</div>
                  <div className="text-[11px] text-white/70 truncate">{s.sub}</div>
                </div>
                {s.delta && (
                  <svg
                    width="44"
                    height="20"
                    viewBox="0 0 44 20"
                    className="flex-shrink-0 opacity-90"
                    aria-hidden="true"
                  >
                    <path
                      d={
                        s.deltaTone === 'up'
                          ? 'M2 16 L11 13 L20 14 L29 8 L42 4'
                          : s.deltaTone === 'down'
                          ? 'M2 5 L11 8 L20 7 L29 13 L42 16'
                          : 'M2 11 L14 10 L26 11 L42 10'
                      }
                      fill="none"
                      stroke={
                        s.deltaTone === 'up'
                          ? '#6ee7b7'
                          : s.deltaTone === 'down'
                          ? '#fda4af'
                          : '#e2e8f0'
                      }
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

// 10. Rich Header Bar for the RADAR tab
export const RadarHeroBar: React.FC<{
  weather: WeatherTelemetry | null;
  onOpenAdvancedMap: () => void;
  onToggleLayers?: () => void;
  layersOpen?: boolean;
  activeLayersCount?: number;
}> = ({ weather, onOpenAdvancedMap, onToggleLayers, layersOpen = false, activeLayersCount }) => (
  <div
    className="px-4 sm:px-6 py-3 text-white flex flex-wrap items-center justify-between gap-3 flex-shrink-0 shadow-sm"
    style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 55%, #1d5c3a 100%)' }}
  >
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
        </span>
        LIVE RADAR
      </span>
      <div className="flex items-center gap-2 text-sm font-bold">
        <CloudRain className="w-4 h-4 text-sky-300" />
        <span>Exeter Doppler — North Perth</span>
      </div>
      {weather && (
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-white/90">
          {Math.round(weather.temperatureC)}°C {weather.conditionLabel} • Wind {weather.windSpeedKmh} km/h
        </span>
      )}
    </div>

    <div className="flex items-center gap-2">
      {onToggleLayers && (
        <button
          onClick={onToggleLayers}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
            layersOpen
              ? 'bg-cyan-400 border-cyan-300 text-slate-950'
              : 'bg-white/15 hover:bg-white/25 border-white/25 text-white'
          }`}
        >
          <span>Layers{typeof activeLayersCount === 'number' ? ` (${activeLayersCount})` : ''}</span>
        </button>
      )}
      <button
        onClick={onOpenAdvancedMap}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-xs sm:text-sm font-bold cursor-pointer transition-all hover:-translate-y-0.5"
      >
        <span>Open 3D Globe →</span>
      </button>
    </div>
  </div>
);
