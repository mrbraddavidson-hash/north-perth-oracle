import React from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  Eye,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  Wind,
} from 'lucide-react';
import type { WeatherTelemetry } from '../services/types';
import type { SoilTelemetry } from '../services/agri';
import { getWeatherHeroGradient, SnowParticles } from './VisualWidgets';
import { AtmosphericInstruments } from './DeepTelemetryPanel';
import { fetchAirQuality } from '../services/api';
import { usePolled } from '../hooks/usePolled';

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function compassDir(deg: number): string {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

function fmt12Hour(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 || 12;
  return mStr && mStr !== '00' ? `${h12}:${mStr} ${suffix}` : `${h12} ${suffix}`;
}

function WeatherGlyph({ code, isDay = true, className = 'w-4 h-4' }: { code: number; isDay?: boolean; className?: string }) {
  if (code === 0 || code === 1) return isDay ? <Sun className={className} /> : <Moon className={className} />;
  if (code === 45 || code === 48) return <CloudFog className={className} />;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return <CloudSnow className={className} />;
  if (code >= 95) return <CloudLightning className={className} />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return <CloudRain className={className} />;
  return <Cloud className={className} />;
}

export const WeatherHeroExpanded: React.FC<{
  weather: WeatherTelemetry | null;
  weatherLoading: boolean;
  soil?: SoilTelemetry | null;
  onOpenRoadsModal: () => void;
  onOpenMaps?: () => void;
}> = ({ weather, weatherLoading, soil = null, onOpenRoadsModal, onOpenMaps }) => {
  const heroStyle = getWeatherHeroGradient(weather);
  const { data: aqData, failed: aqFailed } = usePolled(fetchAirQuality, 30 * 60 * 1000);
  const aqVal = aqData?.current ?? null;
  const aqRisk =
    aqVal === null
      ? { label: aqFailed ? 'Unavailable' : 'Checking…', color: '#94a3b8' }
      : aqVal <= 3
      ? { label: `Low Risk (${aqVal}/10)`, color: '#16a34a' }
      : aqVal <= 6
      ? { label: `Moderate (${aqVal}/10)`, color: '#d97706' }
      : { label: `High Risk (${aqVal}/10)`, color: '#dc2626' };
  const today = weather?.dailyForecast?.[0];
  const hourly = weather?.hourlyForecast ?? [];
  const daily = weather?.dailyForecast ?? [];

  // Overall 7-day range for apple-style temperature bars
  const weekMin = daily.length > 0 ? Math.min(...daily.map((d) => d.tempMinC)) : 0;
  const weekMax = daily.length > 0 ? Math.max(...daily.map((d) => d.tempMaxC)) : 1;
  const weekSpan = Math.max(1, weekMax - weekMin);

  // Hourly SVG temperature sparkline
  const hourlyTemps = hourly.slice(0, 12).map((h) => h.tempC);
  const hMin = hourlyTemps.length > 0 ? Math.min(...hourlyTemps) : 0;
  const hMax = hourlyTemps.length > 0 ? Math.max(...hourlyTemps) : 1;
  const hSpan = Math.max(1, hMax - hMin);
  const sparkPoints = hourlyTemps
    .map((t, i) => {
      const x = hourlyTemps.length > 1 ? (i / (hourlyTemps.length - 1)) * 560 + 20 : 300;
      const y = 44 - ((t - hMin) / hSpan) * 30;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="np-card overflow-hidden">
      {/* 1. Current Conditions Atmospheric Banner */}
      <div
        className="relative p-5 sm:p-6 text-white overflow-hidden"
        style={{ background: heroStyle.gradient }}
      >
        {heroStyle.showSnow && <SnowParticles />}
        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
            <span>Listowel Weather Now</span>
            <div className="flex items-center gap-3 normal-case tracking-normal">
              <button
                onClick={onOpenRoadsModal}
                className="font-bold text-white/90 hover:text-white underline cursor-pointer"
              >
                Road Closures
              </button>
              {onOpenMaps && (
                <button
                  onClick={onOpenMaps}
                  className="font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  Live Radar &amp; 3D Maps →
                </button>
              )}
            </div>
          </div>

          {!weather ? (
            <p className="text-sm text-white/85 py-4">
              {weatherLoading ? 'Loading local weather…' : 'Weather feed unavailable right now.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Primary Reading */}
              <div className="lg:col-span-5 flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/20 flex items-center justify-center flex-shrink-0">
                  <WeatherGlyph code={weather.weatherCode} isDay={weather.isDay} className="w-9 h-9 text-white" />
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-5xl sm:text-6xl font-extrabold tracking-tight leading-none">
                      {Math.round(weather.temperatureC)}°
                    </span>
                    <span className="text-lg font-bold text-white/95">{weather.conditionLabel}</span>
                  </div>
                  <div className="text-xs sm:text-sm text-white/85 mt-1">
                    Feels like <strong>{Math.round(weather.apparentTempC)}°C</strong>
                    {today && (
                      <>
                        {' '}· High <strong>{Math.round(today.tempMaxC)}°</strong> / Low{' '}
                        <strong>{Math.round(today.tempMinC)}°</strong>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* 6-Tile Glass Details Strip */}
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <Wind className="w-3 h-3" /> Wind
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {weather.windSpeedKmh} km/h {compassDir(weather.windDirectionDeg)}
                  </div>
                  <div className="text-[10px] text-white/75">Gusts {weather.windGustsKmh} km/h</div>
                </div>

                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <Droplets className="w-3 h-3" /> Precip Now
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {weather.snowfallCm && weather.snowfallCm > 0
                      ? `${weather.snowfallCm} cm snow`
                      : `${weather.precipitationMm ?? 0} mm`}
                  </div>
                  <div className="text-[10px] text-white/75">
                    {today?.precipProbMax != null ? `Peak ${today.precipProbMax}% today` : 'Live rate'}
                  </div>
                </div>

                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <Eye className="w-3 h-3" /> Visibility
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {weather.visibilityKm != null ? `${weather.visibilityKm.toFixed(1)} km` : '—'}
                  </div>
                  <div className="text-[10px] text-white/75">
                    Cloud cover {weather.cloudCoverPercent}%
                  </div>
                </div>

                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <Sunrise className="w-3 h-3" /> Sunrise
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {today?.sunrise ? fmt12Hour(today.sunrise) : '—'}
                  </div>
                  <div className="text-[10px] text-white/75">Eastern time</div>
                </div>

                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <Sunset className="w-3 h-3" /> Sunset
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {today?.sunset ? fmt12Hour(today.sunset) : '—'}
                  </div>
                  <div className="text-[10px] text-white/75">
                    {today?.uvMax != null ? `UV peak ${today.uvMax}` : 'Daylight end'}
                  </div>
                </div>

                <div className="rounded-xl p-2.5 bg-white/12 backdrop-blur-xs border border-white/15">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-white/75">
                    <CloudSnow className="w-3 h-3" /> Snow Today
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    {today?.snowfallSumCm != null ? `${today.snowfallSumCm} cm` : '—'}
                  </div>
                  <div className="text-[10px] text-white/75">
                    Rain {today?.precipSumMm != null ? `${today.precipSumMm} mm` : '—'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Atmospheric Instruments (Wind Compass, Barometer, Dew Point, Rings, UV Arc, Solar/Snow/VPD) + Air Quality */}
      <div
        className="p-4 sm:px-6 border-b space-y-3"
        style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
      >
        <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
          Atmospheric Instruments
        </h3>
        <AtmosphericInstruments weather={weather} soil={soil} />

        {/* Environment Canada Air Quality Health Index (AQHI) */}
        <div
          className="rounded-xl border p-3 space-y-2"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Wind className="w-3.5 h-3.5" style={{ color: 'var(--np-sky-ink)' }} />
              <span>Air Quality (AQHI)</span>
              {aqData?.location && (
                <span className="text-[11px] font-normal" style={{ color: 'var(--np-muted)' }}>
                  · {aqData.location}
                </span>
              )}
            </div>
            <span
              className="text-[11px] font-extrabold px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: `${aqRisk.color}1a`,
                color: aqRisk.color,
              }}
            >
              {aqRisk.label}
            </span>
          </div>

          {aqData?.specialNote && (
            <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
              {aqData.specialNote}
            </p>
          )}

          {aqVal !== null && (
            <div className="space-y-1">
              <div
                className="relative h-2 rounded-full overflow-hidden"
                style={{ background: 'linear-gradient(90deg, #16a34a 0%, #eab308 45%, #f97316 70%, #dc2626 100%)' }}
              >
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-slate-900 shadow-xs transition-all duration-500"
                  style={{ left: `calc(${Math.min(100, Math.max(4, (aqVal / 10) * 100))}% - 6px)` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-medium" style={{ color: 'var(--np-subtle)' }}>
                <span>1 Low</span>
                <span>5 Moderate</span>
                <span>10+ High</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Next 24 Hours Forecast + Temperature Curve */}
      {hourly.length > 0 && (
        <div
          className="p-4 sm:px-6 border-b space-y-2.5"
          style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
              Next 24 Hours
            </h3>
            <span className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
              Swipe/scroll →
            </span>
          </div>

          {hourlyTemps.length >= 2 && (
            <svg
              viewBox="0 0 600 54"
              className="w-full h-12 overflow-visible"
              preserveAspectRatio="none"
              aria-label="12-hour temperature trend"
            >
              <defs>
                <linearGradient id="npTempCurve" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0ea5e9" />
                  <stop offset="50%" stopColor="#16a34a" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>
              <polyline
                fill="none"
                stroke="url(#npTempCurve)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            </svg>
          )}

          <div className="flex gap-2 overflow-x-auto pb-1">
            {hourly.map((h, idx) => (
              <div
                key={`${h.time}-${idx}`}
                className="flex-shrink-0 w-[72px] rounded-xl border p-2 text-center space-y-1"
                style={{
                  backgroundColor: idx === 0 ? 'var(--np-accent-soft)' : 'var(--np-surface-2)',
                  borderColor: idx === 0 ? 'var(--np-accent-border)' : 'var(--np-border)',
                }}
              >
                <div className="text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
                  {idx === 0 ? 'Now' : fmt12Hour(h.time)}
                </div>
                <div className="flex justify-center" style={{ color: 'var(--np-accent)' }}>
                  <WeatherGlyph code={h.weatherCode} isDay={h.isDay} className="w-4 h-4" />
                </div>
                <div className="text-sm font-extrabold">{Math.round(h.tempC)}°</div>
                <div className="text-[10px] font-semibold text-sky-500">
                  {h.precipProb > 0 ? `${h.precipProb}%` : '—'}
                </div>
                {h.windKmh != null && (
                  <div className="text-[9px]" style={{ color: 'var(--np-muted)' }}>
                    {h.windKmh} km/h
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. 7-Day Detailed Outlook with Range Bars */}
      {daily.length > 0 && (
        <div className="p-4 sm:px-6 space-y-2.5" style={{ backgroundColor: 'var(--np-surface)' }}>
          <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
            7-Day Forecast
          </h3>
          <div className="divide-y" style={{ borderColor: 'var(--np-border)' }}>
            {daily.map((d, idx) => {
              const leftPct = ((d.tempMinC - weekMin) / weekSpan) * 100;
              const widthPct = Math.max(8, ((d.tempMaxC - d.tempMinC) / weekSpan) * 100);
              const dayName =
                idx === 0
                  ? 'Today'
                  : new Date(`${d.date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' });
              return (
                <div
                  key={d.date}
                  className="py-2.5 grid grid-cols-12 gap-2 items-center text-xs sm:text-sm"
                  style={{ borderColor: 'var(--np-border)' }}
                >
                  <div className="col-span-3 sm:col-span-2 font-bold">
                    {dayName}
                    <div className="text-[10px] font-normal truncate" style={{ color: 'var(--np-muted)' }}>
                      {d.conditionLabel}
                    </div>
                  </div>

                  <div className="col-span-2 sm:col-span-2 flex items-center gap-1.5 text-xs">
                    <WeatherGlyph code={d.weatherCode} className="w-4 h-4 flex-shrink-0 text-sky-500" />
                    <span className="font-semibold text-sky-500">
                      {d.precipProbMax != null ? `${d.precipProbMax}%` : '—'}
                    </span>
                  </div>

                  {/* Apple-style week-scaled High/Low bar */}
                  <div className="col-span-5 sm:col-span-4 flex items-center gap-2">
                    <span className="w-8 text-right text-xs font-semibold" style={{ color: 'var(--np-muted)' }}>
                      {Math.round(d.tempMinC)}°
                    </span>
                    <div
                      className="relative flex-1 h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--np-surface-2)' }}
                    >
                      <div
                        className="absolute top-0 bottom-0 rounded-full"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          background: 'linear-gradient(90deg, #38bdf8, #f59e0b)',
                        }}
                      />
                    </div>
                    <span className="w-8 text-xs font-extrabold">{Math.round(d.tempMaxC)}°</span>
                  </div>

                  {/* Extra detail column on desktop */}
                  <div
                    className="hidden sm:flex sm:col-span-4 items-center justify-end gap-3 text-[11px]"
                    style={{ color: 'var(--np-muted)' }}
                  >
                    {d.snowfallSumCm != null && d.snowfallSumCm > 0 ? (
                      <span>{d.snowfallSumCm} cm snow</span>
                    ) : d.precipSumMm != null && d.precipSumMm > 0 ? (
                      <span>{d.precipSumMm} mm</span>
                    ) : (
                      <span>Dry</span>
                    )}
                    {d.windMaxKmh != null && (
                      <span>
                        Wind {d.windMaxKmh}
                        {d.gustsMaxKmh != null ? ` (g${d.gustsMaxKmh})` : ''}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
