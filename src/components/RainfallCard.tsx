import React from 'react';
import { CloudRain } from 'lucide-react';
import { fetchRainfall } from '../services/agri';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';

const REFRESH_MS = 60 * 60 * 1000;

const weekday = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' }).replace('.', '');

// Rain totals for the last 7 / 30 days and the coming week (Open-Meteo model estimates for Listowel).
export const RainfallCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchRainfall, REFRESH_MS);
  const maxDay = Math.max(5, ...(data?.days.map((d) => d.mm) ?? [0]));

  return (
    <div className="p-3 rounded bg-slate-900/90 border border-sky-500/40 shadow-sm space-y-2">
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <CloudRain className="w-3.5 h-3.5 text-sky-400" />
          Rainfall
        </span>
        <span className="text-[11px] text-slate-400 font-mono">mm, rain + melted snow</span>
      </div>

      {!data ? (
        <p className="text-xs text-slate-400">{failed ? 'Rainfall data unavailable right now.' : 'Loading rainfall…'}</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center font-mono">
            {(
              [
                ['Last 7 days', data.past7Mm],
                ['Last 30 days', data.past30Mm],
                ['Next 7 days', data.next7Mm],
              ] as [string, number][]
            ).map(([label, mm]) => (
              <div key={label} className="p-1.5 rounded bg-slate-950/70 border border-slate-800">
                <div className="text-[10px] text-slate-400">{label}</div>
                <div className="text-sm font-bold text-sky-300">{mm}</div>
              </div>
            ))}
          </div>

          <div className="flex items-end gap-1 h-12" role="img" aria-label="Forecast rain for each of the next 7 days">
            {data.days.map((d, i) => (
              <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.mm} mm`}>
                <div className="w-full rounded-sm bg-sky-500/70" style={{ height: `${Math.max(2, (d.mm / maxDay) * 100)}%` }} />
                <span className="text-[10px] text-slate-400 font-mono mt-0.5">{i === 0 ? 'Today' : weekday(d.date)}</span>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-400">
            {data.next7SnowCm > 0 && `Includes about ${data.next7SnowCm} cm of snow in the next 7 days. `}
            Model estimates from Open-Meteo, not a rain gauge.
          </p>
          <UpdatedStamp at={updatedAt} />
        </>
      )}
    </div>
  );
};
