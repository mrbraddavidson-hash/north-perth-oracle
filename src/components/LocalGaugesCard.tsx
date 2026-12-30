import React, { useEffect, useState } from 'react';
import { CarFront, Flame, Radar, Snowflake, Waves, Zap } from 'lucide-react';
import type { WeatherTelemetry } from '../services/types';
import { fetchEcccPrecipSummary, fetchEcccRadarTimes, PrecipSummary } from '../services/radar';

interface GridData {
  day: string | null;
  hour: number | null;
  totalMw: number;
  mix: { fuel: string; mw: number; pct: number }[];
}

interface HuronData {
  waveHeightM: number | null;
  wavePeriodS: number | null;
  waveDirDeg: number | null;
  windKmh: number | null;
  gustsKmh: number | null;
  windDirDeg: number | null;
  tempC: number | null;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const degToCompass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// Environment Canada wind chill formula (valid for T <= 10°C and wind >= 4.8 km/h)
function calcWindChill(tempC: number, windKmh: number): number {
  if (tempC > 10 || windKmh < 4.8) return tempC;
  return 13.12 + 0.6215 * tempC - 11.37 * Math.pow(windKmh, 0.16) + 0.3965 * tempC * Math.pow(windKmh, 0.16);
}

function frostbiteRisk(wc: number): { label: string; color: string; score: number } {
  if (wc <= -48) return { label: 'Under 5 min', color: '#991b1b', score: 1 };
  if (wc <= -40) return { label: '5–10 min', color: '#dc2626', score: 0.85 };
  if (wc <= -28) return { label: '10–30 min', color: '#ea580c', score: 0.65 };
  if (wc <= -18) return { label: 'Very Cold', color: '#f59e0b', score: 0.45 };
  if (wc <= 0) return { label: 'Chilly', color: '#38bdf8', score: 0.25 };
  return { label: 'Safe', color: '#16a34a', score: 0.1 };
}

function roadRisk(w: WeatherTelemetry): { label: string; note: string; color: string; score: number } {
  const t = w.temperatureC;
  const vis = w.visibilityKm ?? 10;
  const snow = w.snowfallCm ?? 0;
  const precip = w.precipitationMm ?? 0;
  const gust = w.windGustsKmh ?? 0;
  const dewGap = w.dewPointC !== null ? t - w.dewPointC : 5;

  let score = 0.08;
  const flags: string[] = [];

  if (snow >= 0.5) {
    score += 0.35;
    flags.push('Active snow');
  } else if (precip >= 0.5 && t <= 1) {
    score += 0.45;
    flags.push('Freezing rain/slush risk');
  } else if (t >= -4 && t <= 1.5 && (dewGap <= 2.5 || precip > 0)) {
    score += 0.35;
    flags.push('Black ice possible');
  }
  if (gust >= 45 && (snow > 0 || (w.snow_depth ?? 0) > 0.02)) {
    score += 0.28;
    flags.push('Blowing snow / drifting');
  }
  if (vis < 2) {
    score += 0.3;
    flags.push(`Low vis (${vis.toFixed(1)} km)`);
  } else if (vis < 5) {
    score += 0.15;
    flags.push(`Reduced vis`);
  }
  if (t < -15) {
    score += 0.12;
    flags.push('Salt less effective');
  }

  score = Math.min(1, score);
  if (score >= 0.72) return { label: 'Hazardous', note: flags.join(' · ') || 'Poor traction', color: '#dc2626', score };
  if (score >= 0.42) return { label: 'Slippery / Watch', note: flags.join(' · ') || 'Use caution on Hwy 23/86', color: '#ea580c', score };
  if (score >= 0.22) return { label: 'Caution', note: flags.join(' · ') || 'Watch bridges & rural roads', color: '#f59e0b', score };
  return { label: 'Good Grip', note: flags.join(' · ') || 'Clear pavement conditions', color: '#16a34a', score };
}

const FUEL_COLORS: Record<string, string> = {
  NUCLEAR: '#6366f1',
  HYDRO: '#0284c7',
  WIND: '#10b981',
  GAS: '#f59e0b',
  SOLAR: '#eab308',
  BIOFUEL: '#84cc16',
};

const ArcGauge: React.FC<{ value01: number; color: string; center: string; sub: string }> = ({
  value01,
  color,
  center,
  sub,
}) => {
  const pct = Math.max(0, Math.min(1, value01));
  const ang = Math.PI - pct * Math.PI;
  const nx = 60 + Math.cos(ang) * 34;
  const ny = 58 - Math.sin(ang) * 34;
  return (
    <div className="flex flex-col items-center gap-1 w-full">
      <svg width="132" height="68" viewBox="0 0 120 66" aria-label={`${center} — ${sub}`}>
        <path d="M 14 58 A 46 46 0 0 1 106 58" fill="none" stroke="var(--np-surface)" strokeWidth="10" strokeLinecap="round" />
        <path
          d="M 14 58 A 46 46 0 0 1 106 58"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={Math.PI * 46}
          strokeDashoffset={Math.PI * 46 * (1 - pct)}
        />
        <line x1="60" y1="58" x2={nx} y2={ny} stroke="var(--np-ink)" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="60" cy="58" r="4" fill="var(--np-ink)" />
      </svg>
      <div className="text-base font-extrabold leading-tight" style={{ color: 'var(--np-ink)' }}>
        {center}
      </div>
      <div className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--np-muted)' }}>
        {sub}
      </div>
    </div>
  );
};

export const LocalGaugesCard: React.FC<{ weather: WeatherTelemetry | null }> = ({ weather }) => {
  const [grid, setGrid] = useState<GridData | null>(null);
  const [huron, setHuron] = useState<HuronData | null>(null);
  const [precip, setPrecip] = useState<PrecipSummary | null>(null);

  useEffect(() => {
    let alive = true;

    // 1. IESO Ontario Electricity Grid
    fetch('/api/ontario-grid')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && j && typeof j.totalMw === 'number') setGrid(j as GridData);
      })
      .catch(() => {});

    // 2. Lake Huron (Goderich) live marine waves + shore wind
    Promise.allSettled([
      fetch('https://marine-api.open-meteo.com/v1/marine?latitude=43.74&longitude=-81.75&current=wave_height,wave_period,wave_direction').then((r) => r.json()),
      fetch('https://api.open-meteo.com/v1/forecast?latitude=43.74&longitude=-81.72&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m').then((r) => r.json()),
    ]).then(([mRes, wRes]) => {
      if (!alive) return;
      const mc = mRes.status === 'fulfilled' ? mRes.value?.current : null;
      const wc = wRes.status === 'fulfilled' ? wRes.value?.current : null;
      if (mc || wc) {
        setHuron({
          waveHeightM: typeof mc?.wave_height === 'number' ? mc.wave_height : null,
          wavePeriodS: typeof mc?.wave_period === 'number' ? mc.wave_period : null,
          waveDirDeg: typeof mc?.wave_direction === 'number' ? mc.wave_direction : null,
          windKmh: typeof wc?.wind_speed_10m === 'number' ? Math.round(wc.wind_speed_10m) : null,
          gustsKmh: typeof wc?.wind_gusts_10m === 'number' ? Math.round(wc.wind_gusts_10m) : null,
          windDirDeg: typeof wc?.wind_direction_10m === 'number' ? Math.round(wc.wind_direction_10m) : null,
          tempC: typeof wc?.temperature_2m === 'number' ? Math.round(wc.temperature_2m * 10) / 10 : null,
        });
      }
    });

    // 3. Nearest ECCC radar precipitation distance from Listowel
    fetchEcccRadarTimes(1)
      .then((times) => (times.length > 0 ? fetchEcccPrecipSummary(times[times.length - 1]) : null))
      .then((s) => {
        if (alive && s) setPrecip(s);
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, []);

  const road = weather ? roadRisk(weather) : null;
  const wc = weather ? calcWindChill(weather.temperatureC, weather.windSpeedKmh) : null;
  const fb = wc !== null ? frostbiteRisk(wc) : null;
  const hdd = weather ? Math.max(0, 18 - weather.temperatureC) : null;

  return (
    <section className="np-card p-4 sm:p-5 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
        {/* 1. Winter Driving & Black Ice Risk */}
        <div className="np-well p-3.5 flex flex-col items-center justify-between text-center gap-1.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <CarFront className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
            <span>Hwy 23 / 86 Road Risk</span>
          </div>
          {road ? (
            <>
              <ArcGauge value01={road.score} color={road.color} center={road.label} sub="Live Surface Estimate" />
              <p className="text-[11px] leading-snug" style={{ color: 'var(--np-muted)' }}>{road.note}</p>
            </>
          ) : (
            <p className="text-xs py-4" style={{ color: 'var(--np-muted)' }}>Awaiting weather…</p>
          )}
        </div>

        {/* 2. Frostbite & Wind Chill Timer */}
        <div className="np-well p-3.5 flex flex-col items-center justify-between text-center gap-1.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <Snowflake className="w-3.5 h-3.5 text-sky-500" />
            <span>Wind Chill &amp; Frostbite</span>
          </div>
          {wc !== null && fb ? (
            <>
              <ArcGauge value01={fb.score} color={fb.color} center={`${Math.round(wc)}°C`} sub={fb.label} />
              <p className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                Environment Canada exposure scale
              </p>
            </>
          ) : (
            <p className="text-xs py-4" style={{ color: 'var(--np-muted)' }}>Awaiting weather…</p>
          )}
        </div>

        {/* 3. Home Heating Load (HDD) */}
        <div className="np-well p-3.5 flex flex-col items-center justify-between text-center gap-1.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>Heating Load (HDD)</span>
          </div>
          {hdd !== null ? (
            <>
              <ArcGauge
                value01={Math.min(1, hdd / 35)}
                color={hdd >= 22 ? '#ea580c' : hdd >= 10 ? '#f59e0b' : '#16a34a'}
                center={`${hdd.toFixed(1)}`}
                sub="Degree Days (base 18°C)"
              />
              <p className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {hdd === 0 ? 'Cooling / off' : hdd >= 22 ? 'Heavy furnace demand' : hdd >= 12 ? 'Moderate heating load' : 'Light heating load'}
              </p>
            </>
          ) : (
            <p className="text-xs py-4" style={{ color: 'var(--np-muted)' }}>Awaiting weather…</p>
          )}
        </div>

        {/* 4. Nearest Rain / Snow Distance Radar Ring */}
        <div className="np-well p-3.5 flex flex-col items-center justify-between text-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <Radar className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
            <span>Nearest Precip Band</span>
          </div>
          <svg width="74" height="74" viewBox="0 0 80 80" aria-label="Radar distance ring">
            <circle cx="40" cy="40" r="34" fill="none" stroke="var(--np-border)" strokeWidth="1" />
            <circle cx="40" cy="40" r="22" fill="none" stroke="var(--np-border)" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx="40" cy="40" r="10" fill="none" stroke="var(--np-border)" strokeWidth="1" />
            <circle cx="40" cy="40" r="3" fill="var(--np-accent)" />
            {precip?.hasPrecip && precip.nearestKm !== null && (() => {
              const r = Math.max(4, Math.min(31, (precip.nearestKm / 250) * 31));
              const bMap: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
              const ang = ((bMap[precip.bearing ?? 'N'] ?? 0) * Math.PI) / 180;
              return (
                <circle
                  cx={40 + Math.sin(ang) * r}
                  cy={40 - Math.cos(ang) * r}
                  r="5"
                  fill="#0ea5e9"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              );
            })()}
          </svg>
          <div className="text-xs font-extrabold">
            {!precip
              ? 'Scanning ECCC radar…'
              : precip.hasPrecip
              ? precip.nearestKm !== null && precip.nearestKm < 3
                ? 'OVERHEAD NOW'
                : `${precip.nearestKm} km ${precip.bearing ?? ''}`
              : 'Clear (250 km radius)'}
          </div>
        </div>

        {/* 5. Lake Huron (Goderich) Wind & Wave Gauge */}
        <div className="np-well p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <Waves className="w-3.5 h-3.5 text-sky-500" />
            <span>Lake Huron (Goderich)</span>
          </div>
          {huron ? (
            <div className="space-y-2.5 text-center">
              <div className="flex items-end justify-center gap-4">
                <div>
                  <div className="text-2xl font-extrabold leading-none text-sky-500">
                    {huron.waveHeightM != null ? `${huron.waveHeightM.toFixed(2)}m` : '—'}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                    Waves {huron.wavePeriodS != null ? `(${huron.wavePeriodS.toFixed(1)}s)` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none">
                    {huron.windKmh != null ? `${huron.windKmh}` : '—'}
                    <span className="text-[10px] font-semibold ml-0.5" style={{ color: 'var(--np-muted)' }}>km/h</span>
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                    {huron.windDirDeg != null ? degToCompass(huron.windDirDeg) : ''} · g{huron.gustsKmh ?? '—'}
                  </div>
                </div>
              </div>
              {/* Stylized Wave Height Bar */}
              <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, ((huron.waveHeightM ?? 0) / 3.5) * 100)}%`,
                    background: 'linear-gradient(90deg, #38bdf8, #0284c7)',
                  }}
                />
              </div>
              <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                Shore temp {huron.tempC != null ? `${huron.tempC}°C` : '—'} • ~45 min W of Listowel
              </div>
            </div>
          ) : (
            <p className="text-xs text-center py-4" style={{ color: 'var(--np-muted)' }}>Loading marine feed…</p>
          )}
        </div>

        {/* 6. Ontario Electricity Grid Gauge (IESO) */}
        <div className="np-well p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-1 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              Ontario Grid
            </span>
            <span className="text-[10px] font-bold">{grid ? `Hr ${grid.hour}` : ''}</span>
          </div>
          {grid ? (
            <div className="space-y-2">
              <div className="text-center">
                <span className="text-2xl font-extrabold">{(grid.totalMw / 1000).toFixed(2)}</span>
                <span className="text-xs font-semibold ml-1" style={{ color: 'var(--np-muted)' }}>GW live output</span>
              </div>
              <div className="h-3.5 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--np-surface)' }}>
                {grid.mix.map((m) => (
                  <div
                    key={m.fuel}
                    style={{
                      width: `${m.pct}%`,
                      backgroundColor: FUEL_COLORS[m.fuel] ?? '#64748b',
                    }}
                    title={`${m.fuel}: ${m.mw.toLocaleString()} MW (${m.pct}%)`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                {grid.mix.slice(0, 6).map((m) => (
                  <div key={m.fuel} className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 truncate">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: FUEL_COLORS[m.fuel] ?? '#64748b' }} />
                      <span className="capitalize truncate">{m.fuel.toLowerCase()}</span>
                    </span>
                    <span className="font-bold">{Math.round(m.pct)}%</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-center py-4" style={{ color: 'var(--np-muted)' }}>Loading IESO feed…</p>
          )}
        </div>
      </div>
    </section>
  );
};
