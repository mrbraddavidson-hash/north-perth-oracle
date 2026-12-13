import React from 'react';
import { TrafficCone } from 'lucide-react';
import {
  Ontario511Report,
  Ontario511Event,
  eventKind,
  EVENT_STYLE,
  conditionLevel,
  CONDITION_STYLE,
  roadName,
} from '../services/ontario511';
import { formatUpdated } from './UpdatedStamp';

// Nearby = what matters for a trip around North Perth; the map still shows everything within 75 km
const NEARBY_KM = 50;

const showOnMap = (lat: number, lon: number) =>
  window.dispatchEvent(new CustomEvent('focus-coordinates', { detail: { coords: [lat, lon], zoom: 13 } }));

const Section: React.FC<{ title: string; empty: string; children: React.ReactNode[] }> = ({ title, empty, children }) => (
  <div className="space-y-1.5">
    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
    {children.length ? children : <div className="text-[11px] text-slate-500">{empty}</div>}
  </div>
);

const EventRow: React.FC<{ e: Ontario511Event }> = ({ e }) => {
  const style = EVENT_STYLE[eventKind(e)];
  return (
    <button
      type="button"
      onClick={() => showOnMap(e.lat, e.lon)}
      className="w-full text-left rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 px-2.5 py-2 cursor-pointer"
      title="Show on map"
    >
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: style.color }} />
        <span className="font-semibold" style={{ color: style.color }}>
          {style.label}
        </span>
        <span className="text-slate-300 font-semibold truncate">{roadName(e.road)}</span>
        <span className="ml-auto text-slate-500 tabular-nums flex-shrink-0">{e.distanceKm} km</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-300 line-clamp-2">{e.description}</div>
    </button>
  );
};

export const Highways511Card: React.FC<{ report: Ontario511Report | null }> = ({ report }) => {
  // Nothing to show until the site's 511 developer key is set
  if (!report?.configured) return null;

  const nearby = <T extends { distanceKm: number }>(list: T[] | null | undefined) => (list ?? []).filter((x) => x.distanceKm <= NEARBY_KM);
  const UNAVAILABLE = "Ontario 511 didn't send this just now; it will be retried in a few minutes.";
  const emptyText = (list: unknown[] | null | undefined, none: string) => (list == null ? UNAVAILABLE : none);
  const events = nearby(report.events);
  const closuresFirst = [...events].sort((a, b) => Number(eventKind(b) === 'closure') - Number(eventKind(a) === 'closure') || a.distanceKm - b.distanceKm);
  const construction = nearby(report.construction);
  const conditions = nearby(report.conditions);
  const loads = nearby(report.loads);

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <TrafficCone className="w-4 h-4 text-amber-400" />
        <span className="text-xs font-bold text-white">Highways near North Perth</span>
        <a
          href="https://511on.ca/map"
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto text-[10px] text-slate-400 hover:text-white underline"
        >
          Ontario 511
        </a>
      </div>

      {report.error && !report.fetchedAt ? (
        <div className="text-[11px] text-slate-400">Ontario 511 isn't responding right now. The site will try again in a few minutes.</div>
      ) : (
        <>
          <Section title="Closures and incidents" empty={emptyText(report.events, `None reported within ${NEARBY_KM} km.`)}>
            {closuresFirst.slice(0, 6).map((e) => (
              <EventRow key={`e-${e.id}`} e={e} />
            ))}
          </Section>

          <Section title="Road conditions" empty={emptyText(report.conditions, 'No winter road reports for nearby highways.')}>
            {conditions.slice(0, 8).map((c, i) => {
              const style = CONDITION_STYLE[conditionLevel(c)];
              const [lat, lon] = c.lines[0][Math.floor(c.lines[0].length / 2)];
              return (
                <button
                  key={`c-${i}`}
                  type="button"
                  onClick={() => showOnMap(lat, lon)}
                  className="w-full flex items-start gap-2 text-left text-[11px] px-1 py-0.5 rounded hover:bg-slate-900 cursor-pointer"
                  title="Show on map"
                >
                  <span className="mt-1 w-2.5 h-1 rounded-full flex-shrink-0" style={{ background: style.color }} />
                  <span className="flex-1 min-w-0">
                    <span className="font-semibold text-slate-200">{roadName(c.road)}</span>{' '}
                    <span className="text-slate-400">{c.location}</span>
                    <span className="block" style={{ color: style.color }}>
                      {c.condition.join(', ') || style.label}
                      {c.drifting && /yes/i.test(c.drifting) ? ' · drifting snow' : ''}
                      {c.visibility && !/good/i.test(c.visibility) ? ` · visibility ${c.visibility.toLowerCase()}` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </Section>

          <Section title="Construction" empty={emptyText(report.construction, `No highway construction within ${NEARBY_KM} km.`)}>
            {construction.slice(0, 4).map((e) => (
              <EventRow key={`k-${e.id}`} e={e} />
            ))}
          </Section>

          {loads.length > 0 && (
            <Section title="Seasonal load limits" empty="">
              {loads.map((l, i) => (
                <button
                  key={`l-${i}`}
                  type="button"
                  onClick={() => showOnMap(l.lat, l.lon)}
                  className="w-full text-left text-[11px] px-1 py-0.5 rounded hover:bg-slate-900 cursor-pointer"
                  title="Show on map"
                >
                  <span className="font-semibold text-violet-300">{roadName(l.road)}</span>{' '}
                  <span className="text-slate-400">{l.route}</span>
                  <span className="block text-slate-300">{l.status}</span>
                </button>
              ))}
            </Section>
          )}

          {report.fetchedAt && (
            <div className="text-[10px] text-slate-500">Provincial highways only · {formatUpdated(report.fetchedAt)}</div>
          )}
        </>
      )}
    </div>
  );
};
