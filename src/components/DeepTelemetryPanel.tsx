import React, { useEffect, useState } from 'react';
import {
  Droplets,
  Gauge,
  Orbit,
  Sun,
  Waves,
} from 'lucide-react';
import type { RiverGaugeData, WeatherTelemetry } from '../services/types';
import type { ChuSeasonSummary, RainfallSummary, SoilTelemetry } from '../services/agri';
import { fetchAuroraKp, fetchLiveIss, type AuroraData, type IssTelemetry } from '../services/space';
import { fetchMvcaNotice, NORTH_PERTH_COORDS } from '../services/api';
import { usePolled } from '../hooks/usePolled';
import {
  formatDuration,
  formatLocalClock,
  getListowelDaylight,
  getMoonPhaseInfo,
  getUpcomingMoonPhases,
  getSolarPositionDeg,
} from '../services/sun';

const COMPASS_POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function degToCompass(deg: number): string {
  return COMPASS_POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

function pressureLabel(hpa: number): string {
  if (hpa >= 1024) return 'High · Settled';
  if (hpa <= 1005) return 'Low · Unsettled';
  return 'Normal';
}

function uvColor(uv: number): string {
  if (uv >= 8) return '#dc2626';
  if (uv >= 6) return '#ea580c';
  if (uv >= 3) return '#eab308';
  return '#16a34a';
}

function uvLabel(uv: number): string {
  if (uv >= 8) return 'Very High';
  if (uv >= 6) return 'High';
  if (uv >= 3) return 'Moderate';
  return 'Low';
}

const MiniRingGauge: React.FC<{
  value: number;
  max: number;
  color: string;
  label: string;
  display: string;
  sub?: string;
}> = ({ value, max, color, label, display, sub }) => {
  const r = 24;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  return (
    <div className="flex flex-col items-center justify-center gap-1">
      <div className="relative w-14 h-14 flex items-center justify-center">
        <svg width="56" height="56" viewBox="0 0 60 60" className="-rotate-90" aria-label={label}>
          <circle cx="30" cy="30" r={r} fill="none" stroke="var(--np-border)" strokeWidth="5.5" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
          />
        </svg>
        <span className="absolute text-xs font-extrabold">{display}</span>
      </div>
      <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--np-muted)' }}>
        {label}
      </div>
      {sub && (
        <div className="text-[10px] leading-none" style={{ color: 'var(--np-muted)' }}>
          {sub}
        </div>
      )}
    </div>
  );
};

/* ---------- Crisp Inline SVG Instruments ---------- */

const WindCompassDial: React.FC<{ speed: number; gusts: number; deg: number }> = ({ speed, gusts, deg }) => (
  <div className="flex flex-col items-center justify-center p-3 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
    <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--np-muted)' }}>Wind Compass</div>
    <svg width="118" height="118" viewBox="0 0 120 120" aria-label="Wind direction compass">
      <circle cx="60" cy="60" r="50" fill="none" stroke="var(--np-border)" strokeWidth="2" />
      <circle cx="60" cy="60" r="39" fill="none" stroke="var(--np-border)" strokeDasharray="3 4" strokeWidth="1" />
      <text x="60" y="20" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--np-muted)">N</text>
      <text x="102" y="64" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--np-muted)">E</text>
      <text x="60" y="108" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--np-muted)">S</text>
      <text x="18" y="64" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--np-muted)">W</text>
      <g transform={`rotate(${deg} 60 60)`}>
        <polygon points="60,18 53,36 60,31 67,36" fill="var(--np-accent)" />
        <line x1="60" y1="31" x2="60" y2="86" stroke="var(--np-accent)" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
      </g>
      <circle cx="60" cy="60" r="24" fill="var(--np-surface)" stroke="var(--np-border)" strokeWidth="1.5" />
      <text x="60" y="57" textAnchor="middle" fontSize="14" fontWeight="800" fill="var(--np-ink)">{Math.round(speed)}</text>
      <text x="60" y="70" textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--np-muted)">km/h</text>
    </svg>
    <div className="text-[11px] font-semibold mt-1" style={{ color: 'var(--np-muted)' }}>
      {degToCompass(deg)} ({Math.round(deg)}°) · Gust {Math.round(gusts)}
    </div>
  </div>
);

const PressureGauge: React.FC<{ hpa: number }> = ({ hpa }) => {
  const clamped = Math.max(980, Math.min(1040, hpa));
  const frac = (clamped - 980) / 60;
  const angleDeg = -180 + frac * 180;
  const rad = (angleDeg * Math.PI) / 180;
  const nx = 60 + Math.cos(rad) * 38;
  const ny = 66 + Math.sin(rad) * 38;
  return (
    <div className="flex flex-col items-center justify-center p-3 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
      <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--np-muted)' }}>Barometer</div>
      <svg width="124" height="86" viewBox="0 0 120 82" aria-label="Barometric pressure gauge">
        <path d="M16 66 A44 44 0 0 1 104 66" fill="none" stroke="var(--np-border)" strokeWidth="8" strokeLinecap="round" />
        <path d="M16 66 A44 44 0 0 1 42 26" fill="none" stroke="#ef4444" strokeWidth="8" strokeLinecap="round" opacity="0.7" />
        <path d="M44 25 A44 44 0 0 1 76 25" fill="none" stroke="#16a34a" strokeWidth="8" strokeLinecap="round" opacity="0.7" />
        <path d="M78 26 A44 44 0 0 1 104 66" fill="none" stroke="#0284c7" strokeWidth="8" strokeLinecap="round" opacity="0.7" />
        <line x1="60" y1="66" x2={nx} y2={ny} stroke="var(--np-ink)" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="60" cy="66" r="4.5" fill="var(--np-accent)" />
        <text x="14" y="79" fontSize="8" fill="var(--np-muted)">980</text>
        <text x="90" y="79" fontSize="8" fill="var(--np-muted)">1040</text>
      </svg>
      <div className="text-base font-extrabold leading-tight">{hpa.toFixed(1)} hPa</div>
      <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{pressureLabel(hpa)}</div>
    </div>
  );
};

const SolarArcCard: React.FC<{
  sunrise: Date;
  sunset: Date;
  burnCutoff: Date;
  dayLengthMin: number;
  remainingMin: number;
  elevationDeg: number;
  azimuthDeg: number;
  isDaylight: boolean;
}> = ({ sunrise, sunset, burnCutoff, dayLengthMin, remainingMin, elevationDeg, azimuthDeg, isDaylight }) => {
  const nowMs = Date.now();
  const prog = Math.max(0, Math.min(1, (nowMs - sunrise.getTime()) / Math.max(1, sunset.getTime() - sunrise.getTime())));
  const sx = 20 + prog * 180;
  const sy = 76 - Math.sin(prog * Math.PI) * 52;
  return (
    <div className="space-y-2">
      <svg width="100%" height="92" viewBox="0 0 220 92" aria-label="Solar path arc">
        <line x1="12" y1="76" x2="208" y2="76" stroke="var(--np-border)" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d="M20 76 Q110 -28 200 76" fill="none" stroke="var(--np-border)" strokeWidth="2.5" />
        {isDaylight && (
          <>
            <circle cx={sx} cy={sy} r="11" fill="#f59e0b" opacity="0.24" />
            <circle cx={sx} cy={sy} r="6.5" fill="#f59e0b" stroke="#fff7ed" strokeWidth="1.5" />
          </>
        )}
        <text x="20" y="89" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--np-muted)">{formatLocalClock(sunrise)}</text>
        <text x="110" y="89" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--np-muted)">
          {isDaylight ? `${formatDuration(remainingMin)} left` : 'Night'}
        </text>
        <text x="200" y="89" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--np-muted)">{formatLocalClock(sunset)}</text>
      </svg>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="p-2 rounded-lg border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Elevation</div>
          <div className="text-sm font-extrabold">{elevationDeg.toFixed(1)}°</div>
        </div>
        <div className="p-2 rounded-lg border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Azimuth</div>
          <div className="text-sm font-extrabold">{azimuthDeg.toFixed(0)}° {degToCompass(azimuthDeg)}</div>
        </div>
        <div className="p-2 rounded-lg border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Burn Cutoff</div>
          <div className="text-sm font-extrabold">{formatLocalClock(burnCutoff)}</div>
        </div>
      </div>
      <div className="text-[11px] text-center" style={{ color: 'var(--np-muted)' }}>
        Day length: <strong>{formatDuration(dayLengthMin)}</strong>
      </div>
    </div>
  );
};

const MiniMoonSvg: React.FC<{ phase: number; size?: number; label: string }> = ({ phase, size = 26, label }) => {
  const r = size / 2 - 2;
  const cx = size / 2;
  const cy = size / 2;
  if (phase === 0) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={label} className="flex-shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="#1e293b" stroke="var(--np-border)" strokeWidth="1.2" />
      </svg>
    );
  }
  if (phase === 0.5) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={label} className="flex-shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="#fef3c7" stroke="var(--np-border)" strokeWidth="1.2" />
      </svg>
    );
  }
  const isWaxing = phase < 0.5;
  const rx = Math.abs(Math.cos(phase * Math.PI * 2)) * r;
  const sweepDark = phase < 0.25 || phase > 0.75;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={label} className="flex-shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="#1e293b" stroke="var(--np-border)" strokeWidth="1.2" />
      <path
        d={`M${cx} ${cy - r} A${r} ${r} 0 0 ${isWaxing ? 1 : 0} ${cx} ${cy + r} A${rx} ${r} 0 0 ${sweepDark ? (isWaxing ? 0 : 1) : (isWaxing ? 1 : 0)} ${cx} ${cy - r}`}
        fill="#fef3c7"
      />
    </svg>
  );
};

const MoonDisc: React.FC<{ phase: number; illumination: number; name: string; now: Date }> = ({ phase, illumination, name, now }) => {
  const upcoming = getUpcomingMoonPhases(now);
  return (
    <div className="p-3 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MiniMoonSvg phase={phase} size={50} label={`Moon phase ${name}`} />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>Moon Phase Now</div>
            <div className="text-sm font-extrabold">{name}</div>
            <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{Math.round(illumination * 100)}% illuminated</div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 min-w-[260px]">
          {upcoming.map((u) => {
            const dateLabel = u.date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' });
            return (
              <div
                key={u.name}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg border"
                style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
              >
                <MiniMoonSvg phase={u.phase} size={24} label={u.name} />
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold truncate leading-tight">{u.name}</div>
                  <div className="text-[11px] font-bold leading-tight" style={{ color: 'var(--np-accent-ink)' }}>
                    {dateLabel}
                  </div>
                  <div className="text-[9px] leading-tight" style={{ color: 'var(--np-muted)' }}>
                    {u.daysAway === 1 ? 'Tomorrow' : `in ${u.daysAway}d`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const KpSpectrum: React.FC<{ kp: number | null; status?: string; likelihood?: string }> = ({ kp, status, likelihood }) => (
  <div className="space-y-2">
    <div className="flex items-end gap-1.5 h-16 px-2 pt-2 pb-1 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
        const active = kp !== null && kp >= lvl - 0.5;
        const barColor = lvl >= 7 ? '#dc2626' : lvl >= 5 ? '#f59e0b' : '#16a34a';
        const hPct = 22 + lvl * 8.5;
        return (
          <div key={lvl} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
            <div
              className="w-full rounded-t transition-all duration-500"
              style={{
                height: `${hPct}%`,
                backgroundColor: active ? barColor : 'var(--np-border)',
                opacity: active ? 1 : 0.45,
              }}
            />
          </div>
        );
      })}
    </div>
    <div className="flex items-center justify-between text-xs font-semibold">
      <span>{kp !== null ? `Kp ${kp.toFixed(1)} · ${(status ?? '').replace('_', ' ')}` : 'Loading NOAA SWPC…'}</span>
      <span style={{ color: 'var(--np-accent)' }}>{likelihood ? `Aurora: ${likelihood.replace('_', ' ')}` : ''}</span>
    </div>
  </div>
);

function getMoistureCondition(pct?: number): { label: string; color: string } {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return { label: '—', color: '#6b7280' };
  if (pct < 15) return { label: 'Dry', color: '#d97706' }; // amber
  if (pct <= 30) return { label: 'Ideal', color: '#16a34a' }; // green
  return { label: 'Wet', color: '#2563eb' }; // blue
}

const SoilBar: React.FC<{ label: string; pct?: number }> = ({ label, pct }) => {
  const val = typeof pct === 'number' && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
  const cond = getMoistureCondition(val ?? undefined);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs font-semibold gap-2">
        <span style={{ color: 'var(--np-muted)' }}>{label}</span>
        <span className="inline-flex items-center gap-1.5">
          {val !== null && (
            <span
              className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full"
              style={{ backgroundColor: `${cond.color}20`, color: cond.color }}
            >
              {cond.label}
            </span>
          )}
          <span>{val !== null ? `${val.toFixed(1)}%` : '—'}</span>
        </span>
      </div>
      <div className="h-2.5 rounded-full overflow-hidden border" style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${val !== null ? Math.min(100, val * 2) : 0}%`, backgroundColor: cond.color }}
        />
      </div>
    </div>
  );
};

export const AtmosphericInstruments: React.FC<{
  weather: WeatherTelemetry | null;
  soil: SoilTelemetry | null;
}> = ({ weather, soil }) => {
  const dewSpread =
    weather && weather.dewPointC !== null && Number.isFinite(weather.dewPointC)
      ? weather.temperatureC - weather.dewPointC
      : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
      <WindCompassDial
        speed={weather?.windSpeedKmh ?? 0}
        gusts={weather?.windGustsKmh ?? 0}
        deg={weather?.windDirectionDeg ?? 0}
      />
      <PressureGauge hpa={weather?.barometricPressureHpa ?? 1013.2} />
      <div className="sm:col-span-2 grid grid-cols-2 gap-2.5">
        {/* Dew Point & Spread Visual */}
        <div className="p-3 rounded-xl border flex flex-col justify-between gap-2" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Dew Point</span>
            {dewSpread !== null && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }}>
                Δ{dewSpread.toFixed(1)}°
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <svg width="24" height="52" viewBox="0 0 24 52" className="flex-shrink-0" aria-label="Dew point thermometer">
              <rect x="8" y="4" width="8" height="34" rx="4" fill="var(--np-surface)" stroke="var(--np-border)" strokeWidth="1.5" />
              <circle cx="12" cy="41" r="7" fill="#0ea5e9" stroke="var(--np-border)" strokeWidth="1.5" />
              {(() => {
                const dp = weather?.dewPointC ?? 0;
                const norm = Math.max(0.08, Math.min(1, (dp + 25) / 55));
                const h = norm * 28;
                return <rect x="10" y={36 - h} width="4" height={h + 2} rx="2" fill="#0ea5e9" />;
              })()}
            </svg>
            <div className="space-y-1 min-w-0">
              <div className="text-xl font-extrabold leading-none">
                {weather?.dewPointC != null ? `${weather.dewPointC.toFixed(1)}°C` : '—'}
              </div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--np-muted)' }}>
                {dewSpread !== null && dewSpread <= 2 ? 'Fog / frost risk' : 'Condensation gap'}
              </div>
              {soil?.et0Mm != null && (
                <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                  ET₀ {soil.et0Mm.toFixed(2)} mm
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Dual Ring Gauges: Humidity & Cloud Cover */}
        <div className="p-3 rounded-xl border flex items-center justify-around gap-2" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <MiniRingGauge
            value={weather?.humidityPercent ?? 0}
            max={100}
            color="#0ea5e9"
            label="Humidity"
            display={weather ? `${weather.humidityPercent}%` : '—'}
          />
          <MiniRingGauge
            value={weather?.cloudCoverPercent ?? 0}
            max={100}
            color="#64748b"
            label="Clouds"
            display={weather ? `${weather.cloudCoverPercent}%` : '—'}
          />
        </div>

        {/* UV Index Arc Gauge */}
        <div className="p-3 rounded-xl border flex flex-col items-center justify-center gap-1" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="text-[10px] font-bold uppercase w-full flex items-center justify-between" style={{ color: 'var(--np-muted)' }}>
            <span>UV Index</span>
            <span style={{ color: weather?.uv_index != null ? uvColor(weather.uv_index) : 'var(--np-muted)' }}>
              {weather?.uv_index != null ? uvLabel(weather.uv_index) : '—'}
            </span>
          </div>
          <svg width="110" height="58" viewBox="0 0 110 58" aria-label="UV index arc">
            <defs>
              <linearGradient id="uvGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#16a34a" />
                <stop offset="35%" stopColor="#eab308" />
                <stop offset="68%" stopColor="#ea580c" />
                <stop offset="100%" stopColor="#dc2626" />
              </linearGradient>
            </defs>
            <path d="M 12 50 A 43 43 0 0 1 98 50" fill="none" stroke="var(--np-surface)" strokeWidth="9" strokeLinecap="round" />
            <path d="M 12 50 A 43 43 0 0 1 98 50" fill="none" stroke="url(#uvGrad)" strokeWidth="6" strokeLinecap="round" />
            {(() => {
              const uv = Math.max(0, Math.min(11, weather?.uv_index ?? 0));
              const ang = Math.PI - (uv / 11) * Math.PI;
              const x = 55 + Math.cos(ang) * 43;
              const y = 50 - Math.sin(ang) * 43;
              return <circle cx={x} cy={y} r="5.5" fill="var(--np-ink)" stroke="#ffffff" strokeWidth="2" />;
            })()}
            <text x="55" y="48" textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--np-ink)">
              {weather?.uv_index != null ? weather.uv_index.toFixed(1) : '—'}
            </text>
          </svg>
        </div>

        {/* Visual Solar, Snow & VPD Bars */}
        <div className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px] font-bold">
              <span style={{ color: 'var(--np-muted)' }}>SOLAR</span>
              <span>{weather?.shortwave_radiation != null ? `${Math.round(weather.shortwave_radiation)} W/m²` : '—'}</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, ((weather?.shortwave_radiation ?? 0) / 900) * 100)}%`,
                  background: 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                }}
              />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px] font-bold">
              <span style={{ color: 'var(--np-muted)' }}>SNOW</span>
              <span>{weather?.snow_depth != null ? `${(weather.snow_depth * 100).toFixed(1)} cm` : '—'}</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, ((weather?.snow_depth ?? 0) * 100 / 60) * 100)}%`,
                  background: 'linear-gradient(90deg, #38bdf8, #bae6fd)',
                }}
              />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px] font-bold">
              <span style={{ color: 'var(--np-muted)' }}>VPD</span>
              <span>{soil ? `${soil.vpdKpa.toFixed(2)} kPa` : '—'}</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${soil ? Math.min(100, (soil.vpdKpa / 2.5) * 100) : 0}%`,
                  background: 'linear-gradient(90deg, #10b981, #f59e0b)',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SoilRainChuCard: React.FC<{
  soil: SoilTelemetry | null;
  rainfall?: RainfallSummary | null;
  chuData?: ChuSeasonSummary | null;
}> = ({ soil, rainfall, chuData }) => {
  const chuPct = Math.max(0, Math.min(100, chuData?.percentMaturity ?? 0));
  const stalkH = 10 + (chuPct / 100) * 28;
  const pastRain = rainfall?.past7Mm ?? 0;
  const nextRain = rainfall?.next7Mm ?? 0;
  const rainScale = Math.max(25, pastRain, nextRain);

  const layers = [
    { label: '0–1 cm', sub: 'surface', pct: soil?.soilMoisture0to1cm, h: 18, temp: soil?.soilTemp0cm },
    { label: '1–3 cm', sub: 'seedbed', pct: soil?.soilMoisture1to3cm, h: 24, temp: null },
    { label: '3–9 cm', sub: 'shallow root', pct: soil?.soilMoisture3to9cm, h: 30, temp: soil?.soilTemp6cm },
    { label: '9–27 cm', sub: 'mid root', pct: soil?.soilMoisture9to27cm, h: 38, temp: soil?.soilTemp18cm },
    { label: '27–81 cm', sub: 'deep reserve', pct: soil?.soilMoisture27to81cm, h: 46, temp: null },
  ];

  return (
    <section className="np-card p-4 sm:p-5 space-y-4 h-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
          <Droplets className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Soil Profile, Rainfall &amp; Season CHU</span>
        </div>
        <div className="flex items-center gap-2.5 text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#d97706' }} />Dry (&lt;15%)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#16a34a' }} />Ideal (15–30%)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#2563eb' }} />Wet (&gt;30%)</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Live Earth Cross-Section SVG Diagram */}
        <div
          className="lg:col-span-6 rounded-xl border p-3 flex flex-col justify-between"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
        >
          <svg viewBox="0 0 360 220" className="w-full h-auto" aria-label="Soil cross-section profile">
            <defs>
              <linearGradient id="skyStrip" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.06" />
              </linearGradient>
              <clipPath id="soilClip">
                <rect x="64" y="54" width="232" height="156" rx="10" />
              </clipPath>
            </defs>

            {/* Sky backdrop + sun */}
            <rect x="64" y="6" width="232" height="48" rx="10" fill="url(#skyStrip)" />
            <circle cx="268" cy="24" r="10" fill="#f59e0b" opacity="0.85" />

            {/* Corn seedling scaled by Season CHU */}
            <g>
              <line x1="180" y1="54" x2="180" y2={54 - stalkH} stroke="#15803d" strokeWidth="3.5" strokeLinecap="round" />
              <path d={`M180 ${54 - stalkH * 0.45} Q162 ${54 - stalkH * 0.65} 156 ${54 - stalkH * 0.5}`} fill="none" stroke="#22c55e" strokeWidth="2.6" strokeLinecap="round" />
              <path d={`M180 ${54 - stalkH * 0.65} Q198 ${54 - stalkH * 0.85} 205 ${54 - stalkH * 0.7}`} fill="none" stroke="#22c55e" strokeWidth="2.6" strokeLinecap="round" />
              {chuPct > 35 && (
                <>
                  <path d={`M180 ${54 - stalkH * 0.85} Q166 ${54 - stalkH * 1.05} 160 ${54 - stalkH * 0.92}`} fill="none" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round" />
                  <path d={`M180 ${54 - stalkH * 0.92} Q195 ${54 - stalkH * 1.12} 202 ${54 - stalkH * 0.98}`} fill="none" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round" />
                </>
              )}
            </g>

            {/* Grass turf strip */}
            <rect x="64" y="50" width="232" height="8" rx="4" fill="#16a34a" />

            {/* Soil Strata */}
            <g clipPath="url(#soilClip)">
              {(() => {
                let y = 54;
                return layers.map((layer, idx) => {
                  const top = y;
                  y += layer.h;
                  const cond = getMoistureCondition(layer.pct);
                  return (
                    <g key={layer.label}>
                      <rect x="64" y={top} width="232" height={layer.h} fill={cond.color} opacity={0.94 - idx * 0.04} />
                      <line x1="64" y1={y} x2="296" y2={y} stroke="#ffffff" strokeOpacity="0.24" strokeWidth="1" strokeDasharray="4 4" />
                      {/* Moisture % + condition inside stratum */}
                      <text
                        x="180"
                        y={top + layer.h / 2 + 4}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#ffffff"
                      >
                        {typeof layer.pct === 'number' ? `${layer.pct.toFixed(1)}% · ${cond.label}` : '—'}
                      </text>
                      {/* Depth label on left */}
                      <text x="56" y={top + layer.h / 2 + 3} textAnchor="end" fontSize="9.5" fontWeight="700" fill="var(--np-muted)">
                        {layer.label}
                      </text>
                    </g>
                  );
                });
              })()}

              {/* Subtle animated-feel root lines radiating into seedbed & root zone */}
              <path d="M180 54 C178 72, 162 84, 150 112 M180 54 C182 76, 198 88, 212 120 M180 54 C176 88, 174 114, 168 148 M180 54 C184 94, 192 124, 196 154" fill="none" stroke="#fde68a" strokeOpacity="0.32" strokeWidth="1.4" strokeLinecap="round" />
            </g>

            {/* Depth labels outside clip so they aren't clipped */}
            {(() => {
              let y = 54;
              return layers.map((layer) => {
                const top = y;
                y += layer.h;
                return (
                  <g key={`lbl-${layer.label}`}>
                    <text x="58" y={top + layer.h / 2 + 3} textAnchor="end" fontSize="9.5" fontWeight="700" fill="var(--np-muted)">
                      {layer.label}
                    </text>
                    {typeof layer.temp === 'number' && (
                      <g>
                        <rect x="302" y={top + layer.h / 2 - 9} width="50" height="18" rx="6" fill="var(--np-surface)" stroke="var(--np-border)" strokeWidth="1" />
                        <text x="327" y={top + layer.h / 2 + 3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--np-ink)">
                          {layer.temp.toFixed(1)}°C
                        </text>
                      </g>
                    )}
                  </g>
                );
              });
            })()}

            <text x="180" y="218" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--np-muted)">
              DEPTH MOISTURE &amp; TEMPERATURE PROFILE
            </text>
          </svg>
        </div>

        {/* Right: Visual Moisture Bars + Rain Comparison + CHU Maturity Ring */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-3">
          <div className="space-y-2.5 p-3.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
            {layers.map((l) => (
              <SoilBar key={l.label} label={`${l.label} ${l.sub}`} pct={l.pct} />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 items-stretch">
            {/* Rainfall Dual Bar Visual */}
            <div className="p-3 rounded-xl border flex flex-col justify-between gap-2" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                7-Day Rainfall
              </div>
              <div className="flex items-end justify-center gap-5 h-20 pt-2">
                <div className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[11px] font-extrabold">{rainfall ? `${pastRain}` : '—'}</span>
                  <div className="w-9 rounded-t-lg transition-all" style={{ height: `${Math.max(10, (pastRain / rainScale) * 100)}%`, background: 'linear-gradient(180deg, #38bdf8, #0284c7)' }} />
                  <span className="text-[9px] font-bold" style={{ color: 'var(--np-muted)' }}>PAST</span>
                </div>
                <div className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[11px] font-extrabold">{rainfall ? `~${nextRain}` : '—'}</span>
                  <div className="w-9 rounded-t-lg transition-all" style={{ height: `${Math.max(10, (nextRain / rainScale) * 100)}%`, background: 'linear-gradient(180deg, #818cf8, #4f46e5)' }} />
                  <span className="text-[9px] font-bold" style={{ color: 'var(--np-muted)' }}>NEXT</span>
                </div>
              </div>
              <div className="text-[10px] text-center" style={{ color: 'var(--np-muted)' }}>mm total</div>
            </div>

            {/* Season CHU Maturity Ring */}
            <div className="p-3 rounded-xl border flex items-center justify-center" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <MiniRingGauge
                value={chuPct}
                max={100}
                color="#16a34a"
                label="Season CHU"
                display={chuData ? `${Math.round(chuPct)}%` : '—'}
                sub={chuData ? `${chuData.accumulatedChu.toLocaleString()} CHU` : 'From May 1'}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export const DeepTelemetryPanel: React.FC<{
  weather: WeatherTelemetry | null;
  soil: SoilTelemetry | null;
  riverGauges: RiverGaugeData[];
  rainfall?: RainfallSummary | null;
  chuData?: ChuSeasonSummary | null;
}> = ({ weather, soil, riverGauges, rainfall, chuData }) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [aurora, setAurora] = useState<AuroraData | null>(null);
  const [iss, setIss] = useState<IssTelemetry | null>(null);
  const { data: mvca } = usePolled(fetchMvcaNotice, 30 * 60 * 1000);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    let alive = true;
    const loadSpace = () => {
      Promise.allSettled([fetchAuroraKp(), fetchLiveIss()]).then(([kpR, issR]) => {
        if (!alive) return;
        if (kpR.status === 'fulfilled' && kpR.value) setAurora(kpR.value);
        if (issR.status === 'fulfilled' && issR.value) setIss(issR.value);
      });
    };
    loadSpace();
    const timer = setInterval(loadSpace, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const daylight = getListowelDaylight(now);
  const solar = getSolarPositionDeg(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], now);
  const moon = getMoonPhaseInfo(now);
  const dewSpread =
    weather && weather.dewPointC !== null && Number.isFinite(weather.dewPointC)
      ? weather.temperatureC - weather.dewPointC
      : null;

  return (
    <div className="space-y-4">
      {/* 2. Maitland Watershed Gauges (full width compact vertical tubes) */}
      <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Waves className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
              <span>Maitland Watershed Gauges ({riverGauges.length})</span>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-semibold border"
              style={
                mvca?.current
                  ? { backgroundColor: 'var(--np-amber-soft)', borderColor: 'var(--np-amber-border)', color: 'var(--np-amber-ink)' }
                  : { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent-ink)' }
              }
            >
              {mvca?.current ? 'MVCA Notice Active' : 'Normal Flow'}
            </span>
          </div>

          {mvca?.current && mvca.notice && (
            <a
              href={mvca.notice.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block p-3 rounded-xl border text-xs font-semibold"
              style={{
                backgroundColor: 'var(--np-amber-soft)',
                borderColor: 'var(--np-amber-border)',
                color: 'var(--np-amber-ink)',
              }}
            >
              {mvca.notice.title} →
            </a>
          )}

          {riverGauges.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
              Awaiting Environment Canada hydrometric feed…
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {riverGauges.map((g) => {
                const maxScale = Math.max(3.5, g.waterLevelMeters * 1.15);
                const lvlPct = Math.max(10, Math.min(96, (g.waterLevelMeters / maxScale) * 100));
                const trendColor = g.trend === 'RISING' ? '#ea580c' : g.trend === 'FALLING' ? '#0284c7' : '#16a34a';
                const trendArrow = g.trend === 'RISING' ? '↑' : g.trend === 'FALLING' ? '↓' : '→';
                const shortName = g.stationName
                  .replace(/Maitland River\s*(at|near)\s*/i, '')
                  .replace(/Middle Maitland River\s*(at|near)\s*/i, '')
                  .replace(/Little Maitland River\s*(at|near)\s*/i, '')
                  .replace(/South Maitland River\s*(at|near)\s*/i, '')
                  .replace(/Boyle Drain\s*(at|near)\s*/i, 'Boyle ')
                  .trim();
                return (
                  <div
                    key={g.stationId}
                    className="p-2 rounded-xl border flex flex-col items-center text-center gap-1.5"
                    style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                    title={`${g.stationName} (#${g.stationId}) — ${g.waterLevelMeters.toFixed(2)} m • ${g.dischargeM3s.toFixed(2)} m³/s • ${g.trend}`}
                  >
                    {/* Compact vertical glass depth-gauge tube */}
                    <div
                      className="relative w-7 h-16 rounded-full overflow-hidden border"
                      style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                    >
                      <div
                        className="absolute bottom-0 left-0 right-0 transition-all duration-500"
                        style={{
                          height: `${lvlPct}%`,
                          background: `linear-gradient(180deg, ${trendColor}cc 0%, ${trendColor} 100%)`,
                        }}
                      />
                      <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-white/40" />
                      <div className="absolute inset-x-0 top-2/3 border-t border-dashed border-white/40" />
                    </div>
                    <div className="space-y-0.5 w-full min-w-0">
                      <div className="text-xs font-extrabold leading-none">
                        {g.waterLevelMeters.toFixed(2)}m{' '}
                        <span style={{ color: trendColor }}>{trendArrow}</span>
                      </div>
                      <div className="text-[10px] font-bold truncate" style={{ color: 'var(--np-ink)' }}>
                        {shortName}
                      </div>
                      <div className="text-[9px]" style={{ color: 'var(--np-muted)' }}>
                        {g.dischargeM3s.toFixed(1)} m³/s
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

      {/* 1. Solar Arc + Moon Disc & Geomagnetic Kp + ISS Orbit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3 md:col-span-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Sun className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Solar Path, Burn Cutoff &amp; Moon</span>
          </div>
          <SolarArcCard
            sunrise={daylight.sunrise}
            sunset={daylight.sunset}
            burnCutoff={daylight.burnCutoff}
            dayLengthMin={daylight.dayLengthMinutes}
            remainingMin={daylight.remainingMinutes}
            elevationDeg={solar.elevationDeg}
            azimuthDeg={solar.azimuthDeg}
            isDaylight={daylight.isDaylight}
          />
          <MoonDisc phase={moon.phase} illumination={moon.illumination} name={moon.name} now={now} />
        </section>

        <section className="np-card p-4 sm:p-5 space-y-3 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
              <Orbit className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
              <span>Geomagnetic Kp Spectrum, Solar Wind &amp; ISS Orbit</span>
            </div>
            {aurora && (
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                style={
                  aurora.kpIndex >= 5
                    ? { backgroundColor: 'var(--np-amber-soft, rgba(245,158,11,0.14))', color: 'var(--np-amber-ink)' }
                    : { backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }
                }
              >
                {aurora.status.replace('_', ' ')} · Kp {aurora.kpIndex.toFixed(1)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Kp Spectrum + 24h Trend + Solar Wind / IMF Bz */}
            <div className="lg:col-span-6 space-y-3">
              <KpSpectrum kp={aurora?.kpIndex ?? null} status={aurora?.status} likelihood={aurora?.auroraLikelihood} />

              {/* Recent NOAA Kp History Bars */}
              {aurora && aurora.history.length > 0 && (
                <div className="p-3 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>
                    <span>Recent 3-Hour Kp Trend (UTC)</span>
                    <span>G1 Storm ≥ Kp 5</span>
                  </div>
                  <div className="flex items-end gap-1 h-14">
                    {aurora.history.map((pt, i) => {
                      const barColor = pt.kp >= 7 ? '#dc2626' : pt.kp >= 5 ? '#f59e0b' : pt.kp >= 4 ? '#eab308' : '#16a34a';
                      const hPct = Math.max(12, Math.min(100, (pt.kp / 9) * 100));
                      return (
                        <div key={`${pt.time}-${i}`} className="flex-1 flex flex-col items-center justify-end h-full gap-0.5" title={`${pt.time} — Kp ${pt.kp}`}>
                          <div className="w-full rounded-t" style={{ height: `${hPct}%`, backgroundColor: barColor }} />
                          <span className="text-[8px] font-bold" style={{ color: 'var(--np-muted)' }}>{Math.round(pt.kp)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Solar Wind & IMF Bz / Bt Pills */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Solar Wind</div>
                  <div className="text-sm font-extrabold">
                    {aurora?.solarWindKms != null ? `${aurora.solarWindKms}` : '—'}
                    <span className="text-[10px] font-normal ml-0.5" style={{ color: 'var(--np-muted)' }}>km/s</span>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>IMF Bz</div>
                  <div
                    className="text-sm font-extrabold"
                    style={{ color: aurora?.bzNt != null && aurora.bzNt <= -5 ? '#16a34a' : 'var(--np-ink)' }}
                  >
                    {aurora?.bzNt != null ? `${aurora.bzNt > 0 ? '+' : ''}${aurora.bzNt.toFixed(1)} nT` : '—'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>IMF Bt</div>
                  <div className="text-sm font-extrabold">
                    {aurora?.btNt != null ? `${aurora.btNt.toFixed(1)} nT` : '—'}
                  </div>
                </div>
              </div>

              {aurora?.listowelGuidance && (
                <div
                  className="p-2.5 rounded-xl border text-xs leading-snug"
                  style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
                >
                  <strong style={{ color: 'var(--np-ink)' }}>Listowel (43.7°N):</strong> {aurora.listowelGuidance}
                </div>
              )}
            </div>

            {/* Right: Live ISS World Ground-Track Mini-Map + Telemetry */}
            <div className="lg:col-span-6 space-y-3 flex flex-col justify-between">
              <div className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                <div className="flex items-center justify-between text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>
                  <span>Live ISS Position &amp; Footprint</span>
                  <span style={{ color: iss?.isOverhead ? '#16a34a' : 'var(--np-accent-ink)' }}>
                    {iss ? (iss.isOverhead ? 'OVERHEAD NOW' : `In ${iss.visibility}`) : 'Tracking…'}
                  </span>
                </div>
                <svg viewBox="0 0 360 180" className="w-full h-auto rounded-lg border" style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }} aria-label="ISS live world map">
                  {/* Equirectangular grid */}
                  {[-120, -60, 0, 60, 120].map((lon) => (
                    <line key={`lon-${lon}`} x1={lon + 180} y1="0" x2={lon + 180} y2="180" stroke="var(--np-border)" strokeWidth="0.6" strokeDasharray="2 3" />
                  ))}
                  {[-60, -30, 0, 30, 60].map((lat) => (
                    <line key={`lat-${lat}`} x1="0" y1={90 - lat} x2="360" y2={90 - lat} stroke="var(--np-border)" strokeWidth="0.6" strokeDasharray={lat === 0 ? 'none' : '2 3'} opacity={lat === 0 ? 0.9 : 0.6} />
                  ))}
                  {/* Listowel pin */}
                  {(() => {
                    const lx = NORTH_PERTH_COORDS[1] + 180;
                    const ly = 90 - NORTH_PERTH_COORDS[0];
                    const ix = iss ? iss.longitude + 180 : null;
                    const iy = iss ? 90 - iss.latitude : null;
                    const footR = iss?.footprintKm ? Math.max(8, (iss.footprintKm / 40075) * 360) : 18;
                    return (
                      <>
                        {ix !== null && iy !== null && (
                          <>
                            <line x1={lx} y1={ly} x2={ix} y2={iy} stroke="var(--np-accent)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
                            <circle cx={ix} cy={iy} r={footR} fill="#f59e0b" fillOpacity="0.16" stroke="#f59e0b" strokeWidth="1" strokeDasharray="3 2" />
                            <circle cx={ix} cy={iy} r="4.5" fill={iss?.isOverhead ? '#16a34a' : '#f59e0b'} stroke="#ffffff" strokeWidth="1.4" />
                          </>
                        )}
                        <circle cx={lx} cy={ly} r="3.5" fill="var(--np-accent)" stroke="#ffffff" strokeWidth="1" />
                        <text x={lx + 6} y={ly + 3} fontSize="8" fontWeight="700" fill="var(--np-ink)">Listowel</text>
                      </>
                    );
                  })()}
                </svg>
                {iss && (
                  <div className="flex justify-between text-[10px]" style={{ color: 'var(--np-muted)' }}>
                    <span>Lat {iss.latitude.toFixed(2)}° · Lon {iss.longitude.toFixed(2)}°</span>
                    <span>Footprint: {iss.footprintKm ? `${iss.footprintKm.toLocaleString()} km` : '—'}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Distance</div>
                  <div className="text-xs font-extrabold">{iss ? `${Math.round(iss.distanceKmToListowel).toLocaleString()} km` : '—'}</div>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Bearing</div>
                  <div className="text-xs font-extrabold">{iss ? `${degToCompass(iss.bearingDeg)} (${Math.round(iss.bearingDeg)}°)` : '—'}</div>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Altitude</div>
                  <div className="text-xs font-extrabold">{iss ? `${Math.round(iss.altitudeKm)} km` : '—'}</div>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
                  <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Velocity</div>
                  <div className="text-xs font-extrabold">{iss ? `${Math.round(iss.velocityKmh).toLocaleString()} km/h` : '—'}</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

    </div>
  );
};
