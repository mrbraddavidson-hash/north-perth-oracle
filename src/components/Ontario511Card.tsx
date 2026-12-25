import React, { useState } from 'react';
import {
  AlertTriangle,
  Construction,
  Fuel,
  Navigation,
  RefreshCw,
  Route,
  Snowflake,
} from 'lucide-react';
import { usePolled } from '../hooks/usePolled';
import { fetchOntario511Regional } from '../services/ontario511';

type SubTab = 'alerts' | 'events' | 'roads' | 'construction' | 'centres' | 'roundabouts';

export const Ontario511Card: React.FC<{ onOpenRoadsModal?: () => void }> = ({
  onOpenRoadsModal,
}) => {
  const { data, failed, updatedAt } = usePolled(fetchOntario511Regional, 5 * 60 * 1000);
  const [subTab, setSubTab] = useState<SubTab>('events');
  const [manualData, setManualData] = useState<Awaited<ReturnType<typeof fetchOntario511Regional>> | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const activeData = manualData ?? data;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      setManualData(await fetchOntario511Regional());
    } finally {
      setRefreshing(false);
    }
  };

  const counts = {
    alerts: activeData?.alerts.length ?? 0,
    events: activeData?.events.length ?? 0,
    roads: activeData?.roadConditions.length ?? 0,
    construction: activeData?.construction.length ?? 0,
    centres: activeData?.serviceCentres.length ?? 0,
    roundabouts: activeData?.roundabouts.length ?? 0,
  };

  const tabs: { key: SubTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'events', label: 'Events', count: counts.events, icon: AlertTriangle },
    { key: 'roads', label: 'Road Cond.', count: counts.roads, icon: Snowflake },
    { key: 'construction', label: 'Construction', count: counts.construction, icon: Construction },
    { key: 'alerts', label: 'Alerts', count: counts.alerts, icon: AlertTriangle },
    { key: 'centres', label: 'Service Ctrs', count: counts.centres, icon: Fuel },
    { key: 'roundabouts', label: 'Roundabouts', count: counts.roundabouts, icon: Navigation },
  ];

  const renderBody = () => {
    if (!activeData && !failed) {
      return (
        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
          Loading live Ontario 511 data for Perth County…
        </p>
      );
    }
    if (!activeData) {
      return (
        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
          Ontario 511 feed is unavailable right now.
        </p>
      );
    }
    const data = activeData;

    if (subTab === 'alerts') {
      if (data.alerts.length === 0) {
        return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No active highway alerts for this region.</p>;
      }
      return (
        <div className="space-y-2">
          {data.alerts.map((a) => (
            <div
              key={a.id}
              className="p-3 rounded-xl border text-sm space-y-1"
              style={
                a.highImportance
                  ? {
                      backgroundColor: 'var(--np-danger-soft)',
                      borderColor: 'var(--np-danger-border)',
                      color: 'var(--np-danger-ink)',
                    }
                  : {
                      backgroundColor: 'var(--np-surface-2)',
                      borderColor: 'var(--np-border)',
                    }
              }
            >
              <div className="font-bold">{a.message}</div>
              {a.notes && <div className="text-xs opacity-85">{a.notes}</div>}
              {a.regions.length > 0 && (
                <div className="text-[11px] opacity-75">{a.regions.join(' · ')}</div>
              )}
            </div>
          ))}
        </div>
      );
    }

    if (subTab === 'events') {
      if (data.events.length === 0) {
        return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No active traffic events in the Listowel / Perth County area.</p>;
      }
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {data.events.map((e) => (
            <div
              key={e.id}
              className="np-well p-3 space-y-1"
              style={
                e.isFullClosure
                  ? { borderColor: 'var(--np-danger-border)' }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold truncate">{e.road}</span>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                  style={
                    e.isFullClosure
                      ? { backgroundColor: 'var(--np-danger-soft)', color: 'var(--np-danger-ink)' }
                      : { backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }
                  }
                >
                  {e.isFullClosure ? 'Closure' : e.eventType}
                </span>
              </div>
              <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>
                {e.description}
              </p>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--np-muted)' }}>
                {e.direction}
                {e.distanceKm !== null ? ` · ${e.distanceKm} km from Listowel` : ''}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (subTab === 'roads') {
      if (data.roadConditions.length === 0) {
        return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No road condition reports for local highways right now.</p>;
      }
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {data.roadConditions.map((r) => (
            <div key={r.id} className="np-well p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold truncate">{r.road}</span>
                <span className="text-[10px] font-bold" style={{ color: 'var(--np-accent-ink)' }}>
                  {r.condition}
                </span>
              </div>
              {r.location && (
                <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>
                  {r.location}
                </p>
              )}
              {(r.visibility || r.drifting) && (
                <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                  {r.visibility ? `Visibility: ${r.visibility}` : ''}
                  {r.visibility && r.drifting ? ' · ' : ''}
                  {r.drifting ? `Drifting: ${r.drifting}` : ''}
                </div>
              )}
            </div>
          ))}
        </div>
      );
    }

    if (subTab === 'construction') {
      if (data.construction.length === 0) {
        return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No active MTO construction projects in this area.</p>;
      }
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {data.construction.map((c) => (
            <div key={c.id} className="np-well p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold truncate">{c.road}</span>
                {c.workType && (
                  <span className="text-[10px] font-semibold" style={{ color: 'var(--np-amber-ink)' }}>
                    {c.workType}
                  </span>
                )}
              </div>
              <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>
                {c.description}
              </p>
              <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>
                {c.distanceKm !== null ? `${c.distanceKm} km away` : c.direction}
                {c.plannedEnd ? ` · Est. end: ${c.plannedEnd}` : ''}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (subTab === 'centres') {
      if (data.serviceCentres.length === 0) {
        return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No Ontario 511 service centres listed within this box.</p>;
      }
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {data.serviceCentres.map((s) => (
            <div key={s.id} className="np-well p-3 space-y-1">
              <div className="text-xs font-extrabold truncate">{s.name}</div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                {s.road}
                {s.location ? ` · ${s.location}` : ''}
              </div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--np-accent-ink)' }}>
                {s.type}
                {s.distanceKm !== null ? ` · ${s.distanceKm} km` : ''}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (data.roundabouts.length === 0) {
      return <p className="text-sm py-2" style={{ color: 'var(--np-muted)' }}>No Ontario 511 roundabouts listed within this box.</p>;
    }
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
        {data.roundabouts.map((rb) => (
          <div key={rb.id} className="np-well p-3 space-y-1">
            <div className="text-xs font-extrabold truncate">{rb.road}</div>
            <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{rb.location}</div>
            {rb.distanceKm !== null && (
              <div className="text-[10px] font-semibold" style={{ color: 'var(--np-accent-ink)' }}>
                {rb.distanceKm} km from Listowel
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Route className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Ontario 511 — North Perth &amp; Surrounding Highways</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            Live events, road conditions, construction, alerts, service centres &amp; roundabouts (Perth / Huron / Wellington box)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenRoadsModal && (
            <button
              onClick={onOpenRoadsModal}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: 'var(--np-surface-2)',
                borderColor: 'var(--np-border)',
                color: 'var(--np-ink)',
              }}
            >
              Municipal Map
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
            title={updatedAt ? `Refresh Ontario 511 (updated ${updatedAt.toLocaleTimeString('en-CA')})` : 'Refresh Ontario 511'}
            aria-label="Refresh Ontario 511"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map(({ key, label, count, icon: Icon }) => {
          const active = subTab === key;
          return (
            <button
              key={key}
              onClick={() => setSubTab(key)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--np-accent)',
                      borderColor: 'var(--np-accent)',
                      color: '#ffffff',
                    }
                  : {
                      backgroundColor: 'var(--np-surface-2)',
                      borderColor: 'var(--np-border)',
                      color: 'var(--np-ink)',
                    }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.22)' : 'var(--np-surface)',
                  color: active ? '#ffffff' : 'var(--np-muted)',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {renderBody()}
    </section>
  );
};
