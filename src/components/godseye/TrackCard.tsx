import React from 'react';
import { Target, X, Lock, Unlock, Radar } from 'lucide-react';
import { Contact, KIND_STYLE, nearbyContacts, distanceKm, bearingDeg, compassPoint } from './contacts';
import { NORTH_PERTH_COORDS } from '../../services/api';

export const NEARBY_RADII = [25, 50, 100, 250, 1000] as const;

const fmtAlt = (m: number | null) => {
  if (m === null) return '—';
  if (m < 0) return `${Math.round(-m / 1000)} km deep`;
  if (m >= 100_000) return `${Math.round(m / 1000).toLocaleString()} km`;
  return `${Math.round(m / 0.3048).toLocaleString()} ft`;
};

interface TrackCardProps {
  target: Contact;
  all: Contact[];
  radiusKm: number;
  onRadius: (km: number) => void;
  onSelect: (c: Contact) => void;
  onClose: () => void;
  locked: boolean;
  onToggleLock: () => void;
  trailPoints: number;
  children?: React.ReactNode; // kind-specific details (flight/vessel summary, satellite passes)
}

// Track card: what is locked, where it is relative to Listowel, and everything within a chosen radius
export const TrackCard: React.FC<TrackCardProps> = ({
  target,
  all,
  radiusKm,
  onRadius,
  onSelect,
  onClose,
  locked,
  onToggleLock,
  trailPoints,
  children,
}) => {
  const style = KIND_STYLE[target.kind];
  const [hLat, hLon] = NORTH_PERTH_COORDS;
  const rangeKm = distanceKm(hLat, hLon, target.lat, target.lon);
  const brg = bearingDeg(hLat, hLon, target.lat, target.lon);
  const near = nearbyContacts(all, target, radiusKm);

  return (
    <div className="w-72 max-h-[calc(100%-8rem)] flex flex-col bg-slate-950/95 border border-cyan-400 rounded-lg font-mono text-xs shadow-[0_0_30px_rgba(0,242,254,0.25)] backdrop-blur-md">
      <div className="flex items-center justify-between px-3 pt-3 pb-1.5 border-b border-cyan-500/30">
        <div className="flex items-center gap-1.5 min-w-0">
          <Target className="w-4 h-4 shrink-0" style={{ color: style.color }} />
          <span className="font-tactical font-bold text-white text-xs truncate">
            TRACKING // {style.name.toUpperCase()}
          </span>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer" title="Stop tracking">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-2 space-y-1.5 overflow-y-auto">
        <div>
          <div className="text-sm font-bold" style={{ color: style.color }}>
            {target.label}
          </div>
          <div className="text-xs text-slate-400 truncate">{target.detail}</div>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-slate-400">Position</dt>
          <dd className="text-white tabular-nums">
            {target.lat.toFixed(3)}, {target.lon.toFixed(3)}
          </dd>
          <dt className="text-slate-400">From Listowel</dt>
          <dd className="text-white tabular-nums">
            {rangeKm < 1 ? '<1' : Math.round(rangeKm).toLocaleString()} km {compassPoint(brg)}
          </dd>
          <dt className="text-slate-400">Altitude</dt>
          <dd className="text-white tabular-nums">{fmtAlt(target.altM)}</dd>
          {target.speedKmh !== null && (
            <>
              <dt className="text-slate-400">Speed</dt>
              <dd className="text-white tabular-nums">
                {Math.round(target.speedKmh).toLocaleString()} km/h
                {target.headingDeg !== null && ` · ${Math.round(target.headingDeg)}°`}
              </dd>
            </>
          )}
        </dl>

        {children}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleLock}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-tactical font-bold cursor-pointer transition-colors ${
              locked ? 'bg-cyan-500 text-black shadow-[0_0_12px_#00f2fe]' : 'bg-black/60 text-cyan-400 border border-cyan-500/50 hover:bg-cyan-950/40'
            }`}
          >
            {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            {locked ? 'Following' : 'Follow'}
          </button>
          {trailPoints > 1 && <span className="text-[11px] text-slate-400">trail: {trailPoints} fixes</span>}
        </div>

        {/* Nearby */}
        <div className="pt-2 mt-1 border-t border-slate-800">
          <div className="flex items-center justify-between mb-1">
            <span className="flex items-center gap-1 text-xs font-bold text-cyan-300">
              <Radar className="w-3 h-3" /> NEARBY ({near.length})
            </span>
            <select
              value={radiusKm}
              onChange={(e) => onRadius(Number(e.target.value))}
              aria-label="Nearby radius"
              className="bg-slate-900 border border-slate-700 rounded text-xs text-slate-200 px-1 py-0.5"
            >
              {NEARBY_RADII.map((r) => (
                <option key={r} value={r}>
                  {r.toLocaleString()} km
                </option>
              ))}
            </select>
          </div>
          {near.length === 0 ? (
            <p className="text-xs text-slate-400">Nothing loaded within {radiusKm.toLocaleString()} km.</p>
          ) : (
            <ul className="space-y-0.5 max-h-44 overflow-y-auto pr-1">
              {near.map(({ c, km }) => (
                <li key={c.key}>
                  <button
                    type="button"
                    onClick={() => onSelect(c)}
                    className="w-full flex items-center gap-2 px-1.5 py-1 rounded hover:bg-cyan-950/50 text-left cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: KIND_STYLE[c.kind].color }} />
                    <span className="flex-1 min-w-0 truncate text-xs text-slate-200">{c.label}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">{km < 1 ? '<1' : Math.round(km)} km</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
