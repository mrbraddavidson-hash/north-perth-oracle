import React, { useEffect, useState } from 'react';
import {
  Activity,
  Droplets,
  Gauge,
  Orbit,
  Radio,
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

const MoonDisc: React.FC<{ phase: number; illumination: number; name: string }> = ({ phase, illumination, name }) => {
  const isWaxing = phase <= 0.5;
  const rx = Math.abs(Math.cos(phase * Math.PI * 2)) * 22;
  const sweepDark = phase < 0.25 || phase > 0.75;
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
      <svg width="52" height="52" viewBox="0 0 52 52" aria-label={`Moon phase ${name}`}>
        <circle cx="26" cy="26" r="22" fill="#1e293b" stroke="var(--np-border)" strokeWidth="1.5" />
        <path
          d={`M26 4 A22 22 0 0 ${isWaxing ? 1 : 0} 26 48 A${rx} 22 0 0 ${sweepDark ? (isWaxing ? 0 : 1) : (isWaxing ? 1 : 0)} 26 4`}
          fill="#fef3c7"
        />
      </svg>
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>Moon Phase</div>
        <div className="text-sm font-extrabold">{name}</div>
        <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{Math.round(illumination * 100)}% illuminated</div>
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

const SoilBar: React.FC<{ label: string; pct?: number }> = ({ label, pct }) => {
  const val = typeof pct === 'number' && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
  const barColor = val !== null && val < 15 ? '#d97706' : val !== null && val > 35 ? '#0284c7' : '#16a34a';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span style={{ color: 'var(--np-muted)' }}>{label}</span>
        <span>{val !== null ? `${val.toFixed(1)}%` : '—'}</span>
      </div>
      <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface-2)' }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${val !== null ? Math.min(100, val * 2) : 0}%`, backgroundColor: barColor }}
        />
      </div>
    </div>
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
      {/* Header Banner */}
      <div
        className="p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-extrabold text-base sm:text-lg tracking-tight">
            <Activity className="w-5 h-5" style={{ color: 'var(--np-accent)' }} />
            <span>Live Telemetry &amp; Field Sensors</span>
          </div>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--np-muted)' }}>
            Wind &amp; Barometer • Solar &amp; Burn Cutoff • 5-Layer Soil, Rain &amp; CHU • Kp &amp; ISS • Maitland Watershed
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-accent)' }}
        >
          <Radio className="w-3.5 h-3.5" />
          Live Public Feeds
        </span>
      </div>

      {/* 1. Visual Instrument Dials: Wind Compass + Barometer + Atmospheric Meters (no duplicate Temp/Feels headline) */}
      <section className="np-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Gauge className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Atmospheric Instruments (Listowel)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
          <WindCompassDial
            speed={weather?.windSpeedKmh ?? 0}
            gusts={weather?.windGustsKmh ?? 0}
            deg={weather?.windDirectionDeg ?? 0}
          />
          <PressureGauge hpa={weather?.barometricPressureHpa ?? 1013.2} />
          <div className="sm:col-span-2 grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Dew Point &amp; Spread</div>
              <div className="text-xl font-extrabold">
                {weather?.dewPointC != null ? `${weather.dewPointC.toFixed(1)}°C` : '—'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {dewSpread !== null ? `Dew spread Δ${dewSpread.toFixed(1)}°C` : 'Condensation spread'}
                {soil?.et0Mm != null ? ` · ET₀ ${soil.et0Mm.toFixed(2)} mm` : ''}
              </div>
            </div>
            <div className="p-3 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Humidity &amp; Cloud</div>
              <div className="text-xl font-extrabold">{weather ? `${weather.humidityPercent}%` : '—'}</div>
              <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${weather?.humidityPercent ?? 0}%` }} />
              </div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>Cloud cover {weather?.cloudCoverPercent ?? '—'}%</div>
            </div>
            <div className="p-3 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>UV Index</div>
              <div className="text-xl font-extrabold">{weather?.uv_index != null ? weather.uv_index.toFixed(1) : '—'}</div>
              <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${weather?.uv_index != null ? Math.min(100, (weather.uv_index / 11) * 100) : 0}%`,
                    backgroundColor: weather?.uv_index != null ? uvColor(weather.uv_index) : '#94a3b8',
                  }}
                />
              </div>
            </div>
            <div className="p-3 rounded-xl border space-y-1.5" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Solar, Snow &amp; VPD</div>
              <div className="text-lg font-extrabold truncate">
                {weather?.shortwave_radiation != null ? `${Math.round(weather.shortwave_radiation)} W/m²` : '—'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                Snow: {weather?.snow_depth != null ? `${(weather.snow_depth * 100).toFixed(1)} cm` : '—'} · VPD {soil ? `${soil.vpdKpa.toFixed(2)} kPa` : '—'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Solar Arc + Moon Disc & 5-Layer Soil Profile + Rain/CHU */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3">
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
          <MoonDisc phase={moon.phase} illumination={moon.illumination} name={moon.name} />
        </section>

        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Droplets className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Soil Profile, Rainfall &amp; Season CHU</span>
          </div>
          <div
            className="p-3 rounded-xl border grid grid-cols-3 gap-2 text-center"
            style={{ background: 'linear-gradient(90deg, rgba(217,119,6,0.14), rgba(22,163,74,0.12), rgba(2,132,199,0.14))', borderColor: 'var(--np-border)' }}
          >
            <div>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>0 cm</div>
              <div className="text-base font-extrabold">{soil ? `${soil.soilTemp0cm.toFixed(1)}°C` : '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>6 cm</div>
              <div className="text-base font-extrabold">{soil ? `${soil.soilTemp6cm.toFixed(1)}°C` : '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>18 cm</div>
              <div className="text-base font-extrabold">{soil ? `${soil.soilTemp18cm.toFixed(1)}°C` : '—'}</div>
            </div>
          </div>
          <div className="space-y-2 pt-0.5">
            <SoilBar label="0–1 cm surface" pct={soil?.soilMoisture0to1cm} />
            <SoilBar label="1–3 cm seedbed" pct={soil?.soilMoisture1to3cm} />
            <SoilBar label="3–9 cm shallow root" pct={soil?.soilMoisture3to9cm} />
            <SoilBar label="9–27 cm mid root" pct={soil?.soilMoisture9to27cm} />
            <SoilBar label="27–81 cm deep reserve" pct={soil?.soilMoisture27to81cm} />
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Rainfall (7d)</div>
              <div className="text-base font-extrabold">{rainfall ? `${rainfall.past7Mm} mm` : '—'}</div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {rainfall ? `Next 7d: ~${rainfall.next7Mm} mm` : 'Checking precip…'}
              </div>
            </div>
            <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Season CHU</div>
              <div className="text-base font-extrabold">
                {chuData ? chuData.accumulatedChu.toLocaleString() : '—'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {chuData ? `${Math.round(chuData.percentMaturity)}% of target` : 'From May 1'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 3. NOAA Kp Spectrum + ISS Radar & Watershed Gauges (incl. MVCA Status) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Orbit className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Geomagnetic Kp Spectrum &amp; ISS Orbit</span>
          </div>
          <KpSpectrum kp={aurora?.kpIndex ?? null} status={aurora?.status} likelihood={aurora?.auroraLikelihood} />
          <div className="flex items-center gap-3 p-3 rounded-xl border" style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}>
            <svg width="64" height="64" viewBox="0 0 64 64" className="flex-shrink-0" aria-label="ISS distance radar">
              <circle cx="32" cy="32" r="28" fill="none" stroke="var(--np-border)" strokeWidth="1" />
              <circle cx="32" cy="32" r="18" fill="none" stroke="var(--np-border)" strokeDasharray="2 3" strokeWidth="1" />
              <circle cx="32" cy="32" r="8" fill="none" stroke="var(--np-border)" strokeWidth="1" />
              <circle cx="32" cy="32" r="3" fill="var(--np-accent)" />
              {iss && (() => {
                const r = Math.min(26, Math.max(4, (iss.distanceKmToListowel / 12000) * 26));
                const ang = ((iss.longitude - NORTH_PERTH_COORDS[1]) * Math.PI) / 180;
                return <circle cx={32 + Math.sin(ang) * r} cy={32 - Math.cos(ang) * r} r="4" fill={iss.isOverhead ? '#16a34a' : '#f59e0b'} stroke="#ffffff" strokeWidth="1" />;
              })()}
            </svg>
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="font-extrabold text-sm">
                {iss ? `${Math.round(iss.distanceKmToListowel).toLocaleString()} km from Listowel` : 'Tracking ISS…'}
              </div>
              <div style={{ color: 'var(--np-muted)' }}>
                {iss ? `Alt ${Math.round(iss.altitudeKm)} km · ${Math.round(iss.velocityKmh).toLocaleString()} km/h` : 'Awaiting orbital feed'}
              </div>
              <div className="font-semibold" style={{ color: iss?.isOverhead ? '#16a34a' : 'var(--np-accent)' }}>
                {iss ? (iss.isOverhead ? 'OVERHEAD NOW' : `Lighting: ${iss.visibility}`) : ''}
              </div>
            </div>
          </div>
        </section>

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
            <div className="space-y-2.5">
              {riverGauges.map((g) => {
                const lvlPct = Math.max(8, Math.min(100, (g.waterLevelMeters / 3.5) * 100));
                const trendColor = g.trend === 'RISING' ? '#ea580c' : g.trend === 'FALLING' ? '#0284c7' : '#16a34a';
                return (
                  <div
                    key={g.stationId}
                    className="p-3 rounded-xl border space-y-1.5"
                    style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{g.stationName}</div>
                        <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                          #{g.stationId} · {g.dischargeM3s.toFixed(2)} m³/s
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="text-sm font-extrabold">{g.waterLevelMeters.toFixed(2)} m</div>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: `${trendColor}22`, color: trendColor }}
                        >
                          {g.trend}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${lvlPct}%`, backgroundColor: trendColor }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
