import React, { useState } from 'react';
import { Satellite, ChevronDown, ChevronUp, Eye } from 'lucide-react';
import { SAT_GROUPS, SatGroupId, SatPass } from '../../services/satellites';

export interface UpcomingPass extends SatPass {
  key: string; // contact key, satellite:<norad>
  name: string;
}

const clock = (d: Date) =>
  d.toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'short', hour: 'numeric', minute: '2-digit' });

interface SatellitePanelProps {
  enabled: Set<SatGroupId>;
  counts: Partial<Record<SatGroupId, number>>;
  loading: Set<SatGroupId>;
  onToggle: (g: SatGroupId) => void;
  passes: UpcomingPass[] | null; // null while computing
  onPick: (key: string) => void;
}

// Satellite groups to show, and the next naked-eye passes over Listowel
export const SatellitePanel: React.FC<SatellitePanelProps> = ({ enabled, counts, loading, onToggle, passes, onPick }) => {
  const [open, setOpen] = useState(false);
  const total = SAT_GROUPS.reduce((n, g) => n + (enabled.has(g.id) ? counts[g.id] ?? 0 : 0), 0);
  return (
    <div className="font-mono text-xs flex flex-col-reverse items-start gap-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-950/90 border border-purple-500/50 text-purple-200 hover:text-white cursor-pointer"
      >
        <Satellite className="w-3 h-3 text-purple-300" />
        SATELLITES {total > 0 && <span className="text-slate-400">{total.toLocaleString()}</span>}
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
      </button>
      {open && (
        <div className="w-64 max-h-[60vh] overflow-y-auto p-2 rounded bg-slate-950/95 border border-purple-500/50 backdrop-blur-md shadow-2xl space-y-2">
          <div className="space-y-1">
            {SAT_GROUPS.map((g) => (
              <label key={g.id} className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input type="checkbox" checked={enabled.has(g.id)} onChange={() => onToggle(g.id)} className="accent-purple-400" />
                <span className="w-2 h-2 rounded-full" style={{ background: g.color }} />
                <span className="flex-1">{g.name}</span>
                <span className="text-slate-400 tabular-nums">
                  {loading.has(g.id) ? 'loading…' : counts[g.id] !== undefined ? counts[g.id]!.toLocaleString() : ''}
                </span>
              </label>
            ))}
          </div>
          <div className="pt-1.5 border-t border-slate-800">
            <div className="flex items-center gap-1 text-purple-200 font-bold mb-1">
              <Eye className="w-3 h-3" /> VISIBLE PASSES OVER LISTOWEL
            </div>
            {passes === null ? (
              <p className="text-slate-400">Working out passes…</p>
            ) : passes.length === 0 ? (
              <p className="text-slate-400">No naked-eye passes of space stations or bright satellites in the next 24 h.</p>
            ) : (
              <ul className="space-y-0.5">
                {passes.map((p) => (
                  <li key={p.key + p.rise.getTime()}>
                    <button
                      type="button"
                      onClick={() => onPick(p.key)}
                      className="w-full text-left px-1 py-0.5 rounded hover:bg-purple-950/50 cursor-pointer"
                    >
                      <span className="text-white">{p.name}</span>
                      <span className="block text-slate-400">
                        {clock(p.rise)} · up to {p.maxElevationDeg}° high
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-[11px] text-slate-400">Computed from CelesTrak orbits (SGP4). Sunlit satellite, dark sky, 10°+ above the horizon.</p>
          </div>
        </div>
      )}
    </div>
  );
};
