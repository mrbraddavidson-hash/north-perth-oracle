import React, { useState } from 'react';
import { ChevronDown, ChevronUp, TrafficCone } from 'lucide-react';
import { CONDITION_ORDER, CONDITION_STYLE, EVENT_STYLE, ROAD_CASING } from '../services/ontario511';

// Key for the Ontario 511 highway colours and markers on both maps.
export const RoadConditionKey: React.FC = () => {
  // Open on tablets/desktop; start collapsed on phones where map space is tight
  const [isOpen, setIsOpen] = useState<boolean>(() => typeof window === 'undefined' || window.innerWidth >= 640);

  return (
    <div className="pointer-events-auto w-56 rounded-lg bg-slate-950/90 border border-amber-500/40 text-xs text-slate-200 shadow-xl backdrop-blur-md">
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer"
        title="What the highway colours mean"
      >
        <span className="flex items-center gap-1.5 font-semibold text-amber-200">
          <TrafficCone className="w-3.5 h-3.5 text-amber-400" />
          Highway conditions
        </span>
        {isOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
      </button>
      {isOpen && (
        <div className="px-2.5 pb-2 space-y-1">
          {CONDITION_ORDER.map((level) => (
            <div key={level} className="flex items-center gap-2">
              {/* A short road line with the same dark outline as on the map */}
              <span
                className="w-7 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: CONDITION_STYLE[level].color, boxShadow: `0 0 0 2px ${ROAD_CASING}` }}
              />
              <span>{CONDITION_STYLE[level].label}</span>
            </div>
          ))}
          <div className="pt-1.5 mt-1 border-t border-slate-800 grid grid-cols-2 gap-x-2 gap-y-1">
            {(
              [
                ['⛔', EVENT_STYLE.closure.color, 'Closure'],
                ['!', EVENT_STYLE.incident.color, 'Collision'],
                ['⚒', EVENT_STYLE.roadwork.color, 'Roadwork'],
                ['½', '#a78bfa', 'Load limit'],
              ] as const
            ).map(([glyph, color, label]) => (
              <span key={label} className="flex items-center gap-1.5">
                <span
                  className="flex items-center justify-center w-4 h-4 rounded border border-slate-950 text-[10px] font-black text-slate-950"
                  style={{ backgroundColor: color }}
                >
                  {glyph}
                </span>
                {label}
              </span>
            ))}
          </div>
          <p className="pt-1 text-[11px] text-slate-400 leading-snug">Provincial highways, from Ontario 511. Tap a road for details.</p>
        </div>
      )}
    </div>
  );
};
