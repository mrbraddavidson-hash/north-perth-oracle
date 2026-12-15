import React from 'react';
import { Play, Pause, Clock3 } from 'lucide-react';

// Timeline steps in minutes from "now": every 10 min over the last 3 h (satellite clouds and lightning are
// observed every 10 min), then hourly for the next 24 h (HRDPS forecast wind).
export const WX_STEPS: number[] = [
  ...Array.from({ length: 19 }, (_, i) => -180 + i * 10),
  ...Array.from({ length: 24 }, (_, i) => (i + 1) * 60),
];
export const WX_NOW_INDEX = 18;

const fmt = (ms: number) =>
  new Date(ms).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'short', hour: 'numeric', minute: '2-digit' });

interface Weather4DControlProps {
  index: number;
  onIndex: (i: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  baseMs: number; // "now", snapped to 10 min
  status: string[]; // e.g. ["Clouds 2:40 p.m.", "Wind: forecast 5 p.m."]
}

export const Weather4DControl: React.FC<Weather4DControlProps> = ({ index, onIndex, playing, onTogglePlay, baseMs, status }) => {
  const offset = WX_STEPS[index];
  const at = baseMs + offset * 60_000;
  const phase = offset < 0 ? 'OBSERVED' : offset === 0 ? 'NOW' : 'FORECAST';
  return (
    <div className="w-[min(30rem,calc(100vw-1.5rem))] px-3 py-2 rounded-xl bg-slate-950/95 border border-cyan-500/50 font-mono text-xs text-slate-300 shadow-[0_0_15px_rgba(0,242,254,0.15)] backdrop-blur-md space-y-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className="flex items-center justify-center w-6 h-6 rounded-full bg-cyan-950 border border-cyan-500/60 text-cyan-300 hover:text-white cursor-pointer shrink-0"
          title={playing ? 'Pause' : 'Play the weather timeline'}
        >
          {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        </button>
        <Clock3 className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden />
        <span className="text-white font-bold tabular-nums">{fmt(at)}</span>
        <span
          className={`px-1.5 rounded font-bold ${
            phase === 'FORECAST' ? 'bg-amber-500/20 text-amber-300' : phase === 'NOW' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-cyan-500/20 text-cyan-300'
          }`}
        >
          {phase}
        </span>
        <button
          type="button"
          onClick={() => onIndex(WX_NOW_INDEX)}
          className="ml-auto text-cyan-400 hover:text-white cursor-pointer"
          title="Jump to the latest observation"
        >
          NOW
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={WX_STEPS.length - 1}
        value={index}
        onChange={(e) => onIndex(Number(e.target.value))}
        aria-label="Weather timeline"
        className="w-full accent-cyan-400 cursor-pointer"
      />
      {/* Tick labels at their real positions (past steps are 10 min, future steps are 1 h) */}
      <div className="relative h-3 text-[11px] text-slate-400" aria-hidden>
        {(
          [
            [0, '−3 h'],
            [WX_NOW_INDEX, 'now'],
            [WX_NOW_INDEX + 12, '+12 h'],
            [WX_STEPS.length - 1, '+24 h'],
          ] as [number, string][]
        ).map(([i, label]) => {
          const pct = (i / (WX_STEPS.length - 1)) * 100;
          return (
            <span
              key={label}
              className="absolute top-0"
              style={{ left: `${pct}%`, transform: `translateX(${pct === 0 ? '0' : pct === 100 ? '-100%' : '-50%'})` }}
            >
              {label}
            </span>
          );
        })}
      </div>
      {status.length > 0 && <div className="text-[11px] text-slate-400 leading-snug">{status.join(' · ')}</div>}
    </div>
  );
};
