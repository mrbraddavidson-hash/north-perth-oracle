import React from 'react';
import {
  Sun,
  Moon,
  CloudSun,
  CloudMoon,
  Cloud,
  CloudFog,
  CloudDrizzle,
  CloudRain,
  CloudSnow,
  CloudLightning,
  Navigation2,
  Droplets,
  Gauge,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';
import { WeatherTelemetry } from '../services/types';
import { UpdatedStamp } from './UpdatedStamp';

// WMO weather code -> icon and colour
export function weatherIcon(code: number, isDay = true): { Icon: LucideIcon; color: string } {
  if (code === 0) return isDay ? { Icon: Sun, color: 'text-amber-300' } : { Icon: Moon, color: 'text-slate-200' };
  if (code <= 2) return isDay ? { Icon: CloudSun, color: 'text-amber-200' } : { Icon: CloudMoon, color: 'text-slate-300' };
  if (code === 3) return { Icon: Cloud, color: 'text-slate-300' };
  if (code === 45 || code === 48) return { Icon: CloudFog, color: 'text-slate-400' };
  if (code >= 51 && code <= 57) return { Icon: CloudDrizzle, color: 'text-sky-300' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { Icon: CloudRain, color: 'text-sky-400' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { Icon: CloudSnow, color: 'text-cyan-100' };
  if (code >= 95) return { Icon: CloudLightning, color: 'text-violet-300' };
  return { Icon: Cloud, color: 'text-slate-300' };
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

const round = (c: number) => Math.round(c);

// "14:00" -> "2 p.m."
const hourLabel = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12} ${h < 12 ? 'a.m.' : 'p.m.'}`;
};

const dayLabel = (date: string, i: number) =>
  i === 0 ? 'Today' : new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' }).replace('.', '');

// Current conditions, the next 12 hours and the next 3 days for Listowel (Open-Meteo model forecast).
// hideNow: the summary page already shows the current conditions large, so start at the details
export const WeatherNowCard: React.FC<{ weather: WeatherTelemetry; hideNow?: boolean }> = ({ weather, hideNow = false }) => {
  const now = weatherIcon(weather.weatherCode, weather.isDay);
  const today = weather.dailyForecast?.[0];
  const hours = weather.hourlyForecast ?? [];
  const days = weather.dailyForecast ?? [];

  // Shared scale for the 3-day temperature bars
  const lo = Math.min(...days.map((d) => d.tempMinC));
  const hi = Math.max(...days.map((d) => d.tempMaxC));
  const span = Math.max(1, hi - lo);

  return (
    <section className="rounded-lg bg-gradient-to-b from-slate-900 to-slate-950 border border-cyan-500/30 shadow-sm overflow-hidden">
      {/* Now */}
      {!hideNow && (
      <div className="p-4 flex items-center gap-4">
        <now.Icon className={`w-14 h-14 shrink-0 ${now.color}`} strokeWidth={1.5} aria-hidden />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] text-slate-400">Listowel now</div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-bold text-white leading-none">{round(weather.temperatureC)}°</span>
            <span className="text-sm text-slate-200 truncate">{weather.conditionLabel}</span>
          </div>
          <div className="text-[13px] text-slate-400 mt-1">
            Feels like {round(weather.apparentTempC)}°
            {today && (
              <>
                {' '}
                · High {round(today.tempMaxC)}° · Low {round(today.tempMinC)}°
              </>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Details */}
      <dl className={`grid grid-cols-2 gap-px bg-slate-800/60 border-slate-800 text-xs ${hideNow ? 'border-b' : 'border-y'}`}>
        <div className="bg-slate-950 px-3 py-2">
          <dt className="text-slate-400 flex items-center gap-1">
            <Navigation2
              className="w-3 h-3 text-cyan-400"
              style={{ transform: `rotate(${weather.windDirectionDeg + 180}deg)` }}
              aria-hidden
            />
            Wind
          </dt>
          <dd className="text-white font-semibold">
            {weather.windSpeedKmh} km/h {compass(weather.windDirectionDeg)}
            <span className="block text-slate-400 font-normal">gusts {weather.windGustsKmh}</span>
          </dd>
        </div>
        <div className="bg-slate-950 px-3 py-2">
          <dt className="text-slate-400 flex items-center gap-1">
            <Droplets className="w-3 h-3 text-cyan-400" aria-hidden />
            Humidity
          </dt>
          <dd className="text-white font-semibold">{weather.humidityPercent}%</dd>
        </div>
        <div className="bg-slate-950 px-3 py-2">
          <dt className="text-slate-400 flex items-center gap-1">
            <Thermometer className="w-3 h-3 text-cyan-400" aria-hidden />
            Dewpoint
          </dt>
          <dd className="text-white font-semibold">{weather.dewPointC !== null ? `${round(weather.dewPointC)}°` : '—'}</dd>
        </div>
        <div className="bg-slate-950 px-3 py-2">
          <dt className="text-slate-400 flex items-center gap-1">
            <Gauge className="w-3 h-3 text-cyan-400" aria-hidden />
            Pressure
          </dt>
          <dd className="text-white font-semibold">{(weather.barometricPressureHpa / 10).toFixed(1)} kPa</dd>
        </div>
      </dl>

      {/* Next 12 hours */}
      {hours.length > 0 && (
        <div className="px-3 pt-3">
          <h3 className="text-[11px] text-slate-400 mb-1.5">Next 12 hours</h3>
          <ol className="flex overflow-x-auto pb-2 -mx-1">
            {hours.map((h, i) => {
              const { Icon, color } = weatherIcon(h.weatherCode, h.isDay);
              return (
                <li key={h.time + i} className="flex-1 min-w-[46px] flex flex-col items-center gap-1 px-1 text-center">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">{i === 0 ? 'Now' : hourLabel(h.time)}</span>
                  <Icon className={`w-5 h-5 ${color}`} aria-hidden />
                  <span className="text-xs font-semibold text-white">{round(h.tempC)}°</span>
                  <span className={`text-[11px] ${h.precipProb >= 30 ? 'text-sky-300 font-semibold' : 'text-slate-500'}`}>
                    {h.precipProb}%
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Next 3 days */}
      {days.length > 0 && (
        <div className="px-3 pb-2 pt-1 border-t border-slate-800/70">
          <ul className="divide-y divide-slate-800/70">
            {days.map((d, i) => {
              const { Icon, color } = weatherIcon(d.weatherCode);
              const left = ((d.tempMinC - lo) / span) * 100;
              const width = Math.max(4, ((d.tempMaxC - d.tempMinC) / span) * 100);
              return (
                <li key={d.date} className="flex items-center gap-2 py-2 text-[13px]">
                  <span className="w-16 shrink-0 text-slate-200 font-semibold">{dayLabel(d.date, i)}</span>
                  <Icon className={`w-4 h-4 shrink-0 ${color}`} aria-hidden />
                  <span className="flex-1 min-w-0 truncate text-slate-400">{d.conditionLabel}</span>
                  <span className={`w-8 shrink-0 text-right text-xs ${(d.precipProbMax ?? 0) >= 30 ? 'text-sky-300' : 'text-slate-500'}`}>
                    {d.precipProbMax !== null ? `${d.precipProbMax}%` : ''}
                  </span>
                  <span className="w-6 shrink-0 text-right text-slate-400">{round(d.tempMinC)}°</span>
                  <span className="relative w-10 h-1 shrink-0 rounded-full bg-slate-800" aria-hidden>
                    <span
                      className="absolute h-1 rounded-full bg-gradient-to-r from-cyan-400 to-amber-300"
                      style={{ left: `${left}%`, width: `${width}%` }}
                    />
                  </span>
                  <span className="w-6 shrink-0 text-white font-semibold">{round(d.tempMaxC)}°</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="px-3 pb-3 space-y-0.5">
        <p className="text-[11px] text-slate-400">Open-Meteo model forecast · % = chance of rain or snow</p>
        <UpdatedStamp at={weather.updatedAt} />
      </div>
    </section>
  );
};
