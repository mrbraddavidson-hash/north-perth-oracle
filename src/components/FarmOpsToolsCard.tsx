import React, { useMemo, useState } from 'react';
import { Fan, Snowflake, Sun, Tractor, Wheat } from 'lucide-react';
import type { WeatherTelemetry } from '../services/types';
import type { SoilTelemetry } from '../services/agri';

// Approximate Equilibrium Moisture Content (EMC %) using Chung-Pfost-inspired curve
function estimateEmcPct(tempC: number, rhPct: number, crop: 'corn' | 'soy' | 'wheat'): number {
  const rh = Math.max(5, Math.min(98, rhPct)) / 100;
  // Base equilibrium curve calibrated for typical grain storage temperatures
  const base = 100 * Math.pow(-Math.log(1 - rh), 0.42) * 0.145;
  const tempAdj = (20 - tempC) * 0.08;
  const cropOffset = crop === 'soy' ? -1.8 : crop === 'wheat' ? -0.4 : 0;
  return Math.max(6, Math.min(28, Math.round((base + tempAdj + cropOffset) * 10) / 10));
}

const TARGET_STORAGE_PCT: Record<'corn' | 'soy' | 'wheat', number> = {
  corn: 15.0,
  soy: 13.0,
  wheat: 14.0,
};

function dayLabel(dateStr: string, idx: number): string {
  if (idx === 0) return 'Today';
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' });
}

export const FarmOpsToolsCard: React.FC<{
  weather: WeatherTelemetry | null;
  soil: SoilTelemetry | null;
}> = ({ weather, soil }) => {
  const [binCrop, setBinCrop] = useState<'corn' | 'soy' | 'wheat'>('corn');

  const daily = weather?.dailyForecast ?? [];

  const fieldwork = useMemo(() => {
    return daily.map((d, idx) => {
      const precipProb = d.precipProbMax ?? 0;
      const precipMm = d.precipSumMm ?? 0;
      const wind = d.windMaxKmh ?? 0;
      const frost = d.tempMinC <= 0;
      const hardFreeze = d.tempMinC <= -4;
      const dry = precipProb <= 25 && precipMm < 1;
      const fieldStatus: 'good' | 'caution' | 'hold' =
        precipMm >= 4 || precipProb >= 65
          ? 'hold'
          : dry && wind <= 28
          ? 'good'
          : 'caution';
      const hayGood = dry && d.tempMaxC >= 16 && wind >= 8;
      const sprayGood = dry && wind <= 18 && d.tempMaxC >= 8;
      return {
        date: d.date,
        label: dayLabel(d.date, idx),
        tempMaxC: d.tempMaxC,
        tempMinC: d.tempMinC,
        precipProb,
        precipMm,
        wind,
        frost,
        hardFreeze,
        fieldStatus,
        hayGood,
        sprayGood,
      };
    });
  }, [daily]);

  const emc = weather ? estimateEmcPct(weather.temperatureC, weather.humidityPercent, binCrop) : null;
  const target = TARGET_STORAGE_PCT[binCrop];
  const fanAction: { label: string; color: string; bg: string; advice: string } | null =
    emc === null
      ? null
      : emc <= target - 0.5
      ? {
          label: 'GOOD TO AERATE / DRY',
          color: 'var(--np-accent-ink)',
          bg: 'var(--np-accent-soft)',
          advice: `Outside air pulls ${binCrop} down toward ~${emc.toFixed(1)}% (below ${target}% target).`,
        }
      : emc <= target + 1.0
      ? {
          label: 'HOLD / COOLING ONLY',
          color: 'var(--np-amber-ink)',
          bg: 'var(--np-amber-soft, rgba(245,158,11,0.14))',
          advice: `Near target (${emc.toFixed(1)}% vs ${target}%). Short cooling runs only.`,
        }
      : {
          label: 'OFF — RE-WETTING RISK',
          color: 'var(--np-danger-ink)',
          bg: 'var(--np-danger-soft)',
          advice: `Humid air equilibrium (~${emc.toFixed(1)}%) will add moisture above ${target}%.`,
        };

  const frostNights = fieldwork.filter((d) => d.frost).length;
  const soilTemp = soil?.soilTemp0cm ?? null;
  const frozenGround = soilTemp !== null ? soilTemp <= 0 : (weather?.temperatureC ?? 10) <= 0;

  return (
    <div className="space-y-4">
      {/* 1. 7-Day Fieldwork & Hay-Drying Window Planner */}
      <section className="np-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Tractor className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>7-Day Fieldwork &amp; Frost Planner</span>
          </h3>
          <div className="flex items-center gap-2 text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Go</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Caution</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" />Hold</span>
          </div>
        </div>

        {fieldwork.length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--np-muted)' }}>Loading 7-day forecast…</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {fieldwork.map((d) => {
              const barColor =
                d.fieldStatus === 'good'
                  ? '#10b981'
                  : d.fieldStatus === 'caution'
                  ? '#f59e0b'
                  : '#ef4444';
              return (
                <div
                  key={d.date}
                  className="p-2.5 rounded-xl border flex flex-col justify-between gap-2 text-center"
                  style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                >
                  <div>
                    <div className="text-xs font-extrabold">{d.label}</div>
                    <div className="h-1.5 rounded-full mt-1" style={{ backgroundColor: barColor }} />
                  </div>
                  <div className="text-xs font-bold">
                    {Math.round(d.tempMaxC)}°{' '}
                    <span className="font-normal" style={{ color: 'var(--np-muted)' }}>/ {Math.round(d.tempMinC)}°</span>
                  </div>
                  <div className="text-[10px] space-y-0.5" style={{ color: 'var(--np-muted)' }}>
                    <div className="text-sky-500 font-semibold">{d.precipProb}% precip</div>
                    <div>Wind {d.wind} km/h</div>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1">
                    {d.sprayGood && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        Spray
                      </span>
                    )}
                    {d.hayGood && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        Hay
                      </span>
                    )}
                    {d.frost && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400">
                        Frost
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Grain Bin Aeration / EMC Check + Ground Freeze / Runoff Check */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="np-card p-4 sm:p-5 space-y-3 h-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
              <Fan className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
              <span>Grain Bin Aeration Check</span>
            </h3>
            <div className="flex gap-1">
              {(['corn', 'soy', 'wheat'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setBinCrop(c)}
                  className="px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize cursor-pointer"
                  style={
                    binCrop === c
                      ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                      : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                  }
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {emc !== null && fanAction ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl border space-y-1" style={{ backgroundColor: fanAction.bg, borderColor: 'var(--np-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold" style={{ color: fanAction.color }}>
                    {fanAction.label}
                  </span>
                  <span className="text-sm font-extrabold">EMC ~{emc.toFixed(1)}%</span>
                </div>
                <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                  {fanAction.advice}
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
                  <span>Dry (8%)</span>
                  <span>Target ({target}%)</span>
                  <span>Wet (24%)</span>
                </div>
                <div className="relative h-3 rounded-full overflow-hidden" style={{ background: 'linear-gradient(90deg, #10b981 0%, #f59e0b 55%, #ef4444 100%)' }}>
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-white shadow"
                    style={{ left: `${Math.max(0, Math.min(100, ((target - 8) / 16) * 100))}%` }}
                    title={`Safe storage target: ${target}%`}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-2.5 h-2.5 my-auto -ml-1 rounded-full bg-slate-950 border-2 border-white"
                    style={{ left: `${Math.max(0, Math.min(100, ((emc - 8) / 16) * 100))}%` }}
                    title={`Current air EMC: ${emc.toFixed(1)}%`}
                  />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm" style={{ color: 'var(--np-muted)' }}>Waiting for live air temp &amp; humidity…</p>
          )}
        </section>

        <section className="np-card p-4 sm:p-5 space-y-3 h-full">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
            {frozenGround ? (
              <Snowflake className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
            ) : (
              <Sun className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            )}
            <span>Frost, Freeze &amp; Manure Runoff Check</span>
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="np-well p-3 space-y-0.5">
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Frost Nights (7d)</div>
              <div className="text-2xl font-extrabold">{frostNights} / {fieldwork.length || 7}</div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {frostNights === 0 ? 'No frost expected' : 'Low ≤ 0°C overnight'}
              </div>
            </div>
            <div className="np-well p-3 space-y-0.5">
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Surface Ground</div>
              <div className="text-lg font-extrabold" style={{ color: frozenGround ? 'var(--np-sky-ink)' : 'var(--np-accent-ink)' }}>
                {frozenGround ? 'Frozen' : 'Thawed'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {soilTemp !== null ? `Soil 0 cm: ${soilTemp.toFixed(1)}°C` : 'Using air temp'}
              </div>
            </div>
          </div>

          <div
            className="p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2"
            style={
              frozenGround
                ? { backgroundColor: 'var(--np-danger-soft)', borderColor: 'var(--np-danger-border)', color: 'var(--np-danger-ink)' }
                : { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent-ink)' }
            }
          >
            <Wheat className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>
              {frozenGround
                ? 'Avoid surface nutrient / manure spreading on frozen or snow-covered ground — high runoff risk.'
                : 'Ground is above freezing. Check upcoming 48h rainfall and tile setbacks before application.'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
