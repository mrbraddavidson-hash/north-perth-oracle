import React from 'react';
import { Snowflake } from 'lucide-react';
import { calculateColdStress, ColdStress } from '../services/agri';
import { UpdatedStamp } from './UpdatedStamp';

const BADGE: Record<ColdStress['level'], string> = {
  NONE: 'bg-emerald-950/90 text-emerald-300 border-emerald-500',
  NEWBORN: 'bg-sky-950/90 text-sky-300 border-sky-500',
  YOUNG_STOCK: 'bg-amber-950/90 text-amber-300 border-amber-500',
  ALL_STOCK: 'bg-orange-950/90 text-orange-300 border-orange-500',
  SEVERE: 'bg-rose-950/90 text-rose-300 border-rose-500',
};

// Winter counterpart of the dairy THI card: wind chill and cold stress guidance for cattle.
export const ColdStressCard: React.FC<{ tempC: number; windKmh: number; updatedAt?: string }> = ({ tempC, windKmh, updatedAt }) => {
  const c = calculateColdStress(tempC, windKmh);
  return (
    <div className="p-3 rounded bg-slate-900/90 border border-blue-500/40 shadow-sm space-y-2">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Snowflake className="w-3.5 h-3.5 text-blue-300" />
          Livestock cold stress
        </span>
        <span className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider text-right ${BADGE[c.level]}`}>
          {c.label}
        </span>
      </div>
      <div className="flex items-center justify-between bg-slate-950/70 p-2 rounded border border-slate-800 font-mono">
        <div>
          <div className="text-[10px] text-slate-400">WIND CHILL</div>
          <div className="text-xl font-bold text-blue-300">{c.windChill}°C</div>
        </div>
        <div className="text-right text-[10px] text-slate-300">
          Air: <span className="text-white font-bold">{tempC}°C</span>
          <br />
          Wind: <span className="text-white font-bold">{windKmh} km/h</span>
        </div>
      </div>
      <p className="text-[10px] text-slate-300 leading-relaxed">{c.advice}</p>
      <p className="text-[9px] text-slate-500">General guidance for cattle outdoors or in open housing; not veterinary advice.</p>
      <UpdatedStamp at={updatedAt} />
    </div>
  );
};
