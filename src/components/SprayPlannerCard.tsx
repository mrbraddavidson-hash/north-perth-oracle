import React from 'react';
import { CalendarClock } from 'lucide-react';
import { fetchSprayPlan, SprayPlan } from '../services/agri';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';

const REFRESH_MS = 60 * 60 * 1000;

// Forecast hours are local Toronto time without an offset, so format them as written
const hourLabel = (localIso: string, withDay: boolean) => {
  const [date, time] = localIso.split('T');
  const hour = Number(time.slice(0, 2));
  const h12 = `${hour % 12 || 12} ${hour < 12 ? 'a.m.' : 'p.m.'}`;
  return withDay ? `${new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' })} ${h12}` : h12;
};

const nextHour = (localIso: string) => {
  const [date, time] = localIso.split('T');
  const hour = Number(time.slice(0, 2)) + 1;
  return `${date}T${String(hour % 24).padStart(2, '0')}:00`;
};

function mainReason(plan: SprayPlan) {
  const b = plan.blockedBy;
  const ranked = (
    [
      [b.rain, 'rain likely'],
      [b.wind, 'too windy (drift)'],
      [b.calm, 'too calm (inversion risk)'],
      [b.deltaT, 'Delta-T out of range (too humid, cold or dry)'],
    ] as [number, string][]
  ).sort((x, y) => y[0] - x[0]);
  return ranked[0][0] > 0 ? `Mostly ${ranked[0][1]}.` : '';
}

// Upcoming daylight spray windows over the next 48 h, using the same Delta-T and wind check as the live card.
export const SprayPlannerCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchSprayPlan, REFRESH_MS);

  return (
    <div className="p-3 rounded bg-slate-900/90 border border-emerald-500/30 shadow-sm space-y-2">
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
          Spray windows, next 48 h
        </span>
      </div>

      {!data ? (
        <p className="text-[10px] text-slate-400">{failed ? 'Forecast unavailable right now.' : 'Checking the forecast…'}</p>
      ) : data.windows.length === 0 ? (
        <p className="text-[10px] text-amber-300">No good daylight spray hours in the next 48 h. {mainReason(data)}</p>
      ) : (
        <div className="space-y-1">
          {data.windows.slice(0, 4).map((w) => (
            <div
              key={w.start}
              className="flex items-center justify-between px-2 py-1 rounded bg-emerald-950/30 border border-emerald-500/30 text-[10px] font-mono"
            >
              <span className="text-emerald-300 font-bold">
                {hourLabel(w.start, true)} – {hourLabel(nextHour(w.end), false)}
              </span>
              <span className="text-slate-400">
                {w.hours} h · ΔT {w.deltaTMin === w.deltaTMax ? w.deltaTMin : `${w.deltaTMin}–${w.deltaTMax}`}°C
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="text-[9px] text-slate-500">
        Daylight hours with Delta-T 2–8 °C, wind 4–22 km/h and rain unlikely for 3 h, from the Open-Meteo forecast. Always
        follow the product label.
      </p>
      <UpdatedStamp at={updatedAt} label="Forecast updated" />
    </div>
  );
};
