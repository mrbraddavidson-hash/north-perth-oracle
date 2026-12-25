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
import type { SoilTelemetry } from '../services/agri';
import { fetchAuroraKp, fetchLiveIss, type AuroraData, type IssTelemetry } from '../services/space';
import {
  formatDuration,
  formatLocalClock,
  getListowelDaylight,
  getMoonPhaseInfo,
  getSolarPositionDeg,
} from '../services/sun';
import { NORTH_PERTH_COORDS } from '../services/api';

const COMPASS_POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function degToCompass(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS_POINTS[idx];
}

function pressureLabel(hpa: number): string {
  if (hpa >= 1024) return 'High (fair/settled)';
  if (hpa <= 1005) return 'Low (unsettled/stormy)';
  return 'Normal';
}

function uvLabel(uv: number): string {
  if (uv >= 8) return 'Very High';
  if (uv >= 6) return 'High';
  if (uv >= 3) return 'Moderate';
  return 'Low';
}

const MetricTile: React.FC<{
  label: string;
  value: string;
  sub?: string;
}> = ({ label, value, sub }) => (
  <div
    className="p-3 rounded-xl border"
    style={{
      backgroundColor: 'var(--np-surface-2)',
      borderColor: 'var(--np-border)',
    }}
  >
    <div className="text-[10px] font-bold uppercase tracking-wider truncate" style={{ color: 'var(--np-muted)' }}>
      {label}
    </div>
    <div className="text-lg font-extrabold mt-0.5 leading-tight truncate">{value}</div>
    {sub && (
      <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--np-muted)' }}>
        {sub}
      </div>
    )}
  </div>
);

const SoilBar: React.FC<{ label: string; pct?: number }> = ({ label, pct }) => {
  const val = typeof pct === 'number' && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span style={{ color: 'var(--np-muted)' }}>{label}</span>
        <span>{val !== null ? `${val.toFixed(1)}%` : '—'}</span>
      </div>
      <div
        className="h-2 rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--np-surface-2)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${val !== null ? Math.min(100, val * 2) : 0}%`,
            backgroundColor: val !== null && val < 15 ? '#d97706' : val !== null && val > 35 ? '#0284c7' : '#16a34a',
          }}
        />
      </div>
    </div>
  );
};

export const DeepTelemetryPanel: React.FC<{
  weather: WeatherTelemetry | null;
  soil: SoilTelemetry | null;
  riverGauges: RiverGaugeData[];
}> = ({ weather, soil, riverGauges }) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [aurora, setAurora] = useState<AuroraData | null>(null);
  const [iss, setIss] = useState<IssTelemetry | null>(null);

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
            <span>North Perth Live Telemetry Console</span>
          </div>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--np-muted)' }}>
            Atmosphere • Root-Zone Soil Profile • Astronomy &amp; Moon • River Gauges • Space Weather &amp; ISS
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold"
          style={{
            backgroundColor: 'var(--np-surface-2)',
            borderColor: 'var(--np-border)',
            color: 'var(--np-accent)',
          }}
        >
          <Radio className="w-3.5 h-3.5" />
          Live Public Feeds
        </span>
      </div>

      {/* 1. Atmospheric & Surface Sensors */}
      <section className="np-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Gauge className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Atmospheric &amp; Surface Sensors (Listowel)</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <MetricTile
            label="Temperature"
            value={weather ? `${weather.temperatureC.toFixed(1)}°C` : '—'}
            sub={weather ? `Feels ${weather.apparentTempC.toFixed(1)}°C` : undefined}
          />
          <MetricTile
            label="Dew Point"
            value={weather && weather.dewPointC !== null ? `${weather.dewPointC.toFixed(1)}°C` : '—'}
            sub={dewSpread !== null ? `Spread ${dewSpread.toFixed(1)}°C` : undefined}
          />
          <MetricTile
            label="Barometric"
            value={weather ? `${weather.barometricPressureHpa.toFixed(1)} hPa` : '—'}
            sub={weather ? pressureLabel(weather.barometricPressureHpa) : undefined}
          />
          <MetricTile
            label="Humidity"
            value={weather ? `${weather.humidityPercent}%` : '—'}
            sub={weather ? `Cloud cover ${weather.cloudCoverPercent}%` : undefined}
          />
          <MetricTile
            label="Wind / Gusts"
            value={weather ? `${weather.windSpeedKmh} / ${weather.windGustsKmh}` : '—'}
            sub={
              weather
                ? `km/h • ${degToCompass(weather.windDirectionDeg)} (${Math.round(weather.windDirectionDeg)}°)`
                : undefined
            }
          />
          <MetricTile
            label="UV Index"
            value={weather?.uv_index != null ? weather.uv_index.toFixed(1) : '—'}
            sub={weather?.uv_index != null ? uvLabel(weather.uv_index) : 'Awaiting feed'}
          />
          <MetricTile
            label="Solar Radiation"
            value={weather?.shortwave_radiation != null ? `${Math.round(weather.shortwave_radiation)} W/m²` : '—'}
            sub="Shortwave direct + diffuse"
          />
          <MetricTile
            label="Snow Depth"
            value={weather?.snow_depth != null ? `${(weather.snow_depth * 100).toFixed(1)} cm` : '—'}
            sub="Ground snowpack"
          />
          <MetricTile
            label="Vapor Pressure (VPD)"
            value={soil ? `${soil.vpdKpa.toFixed(2)} kPa` : '—'}
            sub="Drying demand"
          />
          <MetricTile
            label="Evapotranspiration (ET₀)"
            value={soil?.et0Mm != null ? `${soil.et0Mm.toFixed(2)} mm` : '—'}
            sub="Reference crop loss"
          />
        </div>
      </section>

      {/* 2. Deep Soil Profile & Astronomy Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Droplets className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Soil Profile (Temperature &amp; Moisture by Depth)</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <MetricTile label="Surface 0 cm" value={soil ? `${soil.soilTemp0cm.toFixed(1)}°C` : '—'} />
            <MetricTile label="Seed 6 cm" value={soil ? `${soil.soilTemp6cm.toFixed(1)}°C` : '—'} />
            <MetricTile label="Root 18 cm" value={soil ? `${soil.soilTemp18cm.toFixed(1)}°C` : '—'} />
          </div>
          <div className="space-y-2.5 pt-1">
            <SoilBar label="0–1 cm surface" pct={soil?.soilMoisture0to1cm} />
            <SoilBar label="1–3 cm seedbed" pct={soil?.soilMoisture1to3cm} />
            <SoilBar label="3–9 cm shallow root" pct={soil?.soilMoisture3to9cm} />
            <SoilBar label="9–27 cm mid root" pct={soil?.soilMoisture9to27cm} />
            <SoilBar label="27–81 cm deep reserve" pct={soil?.soilMoisture27to81cm} />
          </div>
        </section>

        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Sun className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Astronomy, Sun Position &amp; Moon</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <MetricTile
              label="Solar Elevation"
              value={`${solar.elevationDeg.toFixed(1)}°`}
              sub={solar.elevationDeg > 0 ? 'Above horizon' : 'Below horizon'}
            />
            <MetricTile
              label="Solar Azimuth"
              value={`${solar.azimuthDeg.toFixed(1)}°`}
              sub={degToCompass(solar.azimuthDeg)}
            />
            <MetricTile
              label="Moon Phase"
              value={moon.name}
              sub={`${Math.round(moon.illumination * 100)}% illuminated`}
            />
            <MetricTile
              label="Day Length"
              value={formatDuration(daylight.dayLengthMinutes)}
              sub={daylight.isDaylight ? `${formatDuration(daylight.remainingMinutes)} left` : 'After sunset'}
            />
            <MetricTile label="Sunrise" value={formatLocalClock(daylight.sunrise)} sub="America/Toronto" />
            <MetricTile label="Sunset / Burn Cutoff" value={formatLocalClock(daylight.sunset)} sub={`Cutoff ${formatLocalClock(daylight.burnCutoff)}`} />
          </div>
        </section>
      </div>

      {/* 3. Space Weather, ISS Orbit & Hydrology Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Orbit className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Space Weather &amp; Live ISS Telemetry</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <MetricTile
              label="Geomagnetic Kp"
              value={aurora ? `Kp ${aurora.kpIndex.toFixed(1)}` : '—'}
              sub={aurora ? aurora.status.replace('_', ' ') : 'NOAA SWPC'}
            />
            <MetricTile
              label="Aurora Likelihood"
              value={aurora ? aurora.auroraLikelihood.replace('_', ' ') : '—'}
              sub="Southern Ontario sky"
            />
            <MetricTile
              label="ISS Distance"
              value={iss ? `${Math.round(iss.distanceKmToListowel).toLocaleString()} km` : '—'}
              sub={iss ? (iss.isOverhead ? 'OVERHEAD NOW' : iss.visibility) : 'Tracking orbit…'}
            />
            <MetricTile
              label="ISS Alt / Speed"
              value={iss ? `${Math.round(iss.altitudeKm)} km` : '—'}
              sub={iss ? `${Math.round(iss.velocityKmh).toLocaleString()} km/h` : undefined}
            />
          </div>
        </section>

        <section className="np-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Waves className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Active Watershed Gauges ({riverGauges.length})</span>
          </div>
          {riverGauges.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
              Awaiting Environment Canada hydrometric feed…
            </p>
          ) : (
            <div className="space-y-2">
              {riverGauges.map((g) => (
                <div
                  key={g.stationId}
                  className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{g.stationName}</div>
                    <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                      Station #{g.stationId} • {g.trend}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-sm font-extrabold">{g.waterLevelMeters.toFixed(2)} m</div>
                    <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                      {g.dischargeM3s.toFixed(2)} m³/s
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
