import React, { useEffect, useState } from 'react';
import {
  Zap,
  Bus,
  Flame,
  Wind,
  Waves,
  FileText,
  Construction,
  Trash2,
  Recycle,
  Phone,
  Trophy,
  Calendar,
  Newspaper,
  Radio,
  Sun,
  Sunrise,
  Sunset,
  Beef,
  Fuel,
  Sprout,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  Building2,
  Tractor,
  Gavel,
  Briefcase,
  Landmark,
  TreePine,
} from 'lucide-react';
import {
  fetchHydroOutages,
  fetchSchoolBusStatus,
  fetchAirQuality,
  fetchMvcaNotice,
  fetchMunicipalNotices,
  HYDRO_ONE_OUTAGE_MAP_URL,
} from '../services/api';
import {
  fetchBurnBanStatus,
  fetchCropNews,
  NORTH_PERTH_BURN_PERMITS_URL,
  NORTH_PERTH_FIRE_PHONE,
  NORTH_PERTH_AGRI_HUBS,
} from '../services/agri';
import {
  fetchBrusselsLivestockReport,
  fetchLocalNews,
  fetchLocalSports,
  fetchFuelBenchmarks,
  fetchOntarioRetailFuel,
  fetchNorthPerthPortal,
  getElmaLandfillStatus,
  getNextGarbagePickup,
  NORTH_PERTH_GARBAGE_ZONES,
  NorthPerthGarbageZoneId,
  FuelBenchmark,
} from '../services/local';
import { getListowelDaylight, formatDuration } from '../services/sun';
import { SunArcWidget } from './VisualWidgets';
import {
  ArenaKey,
  NORTH_PERTH_ARENAS,
  PUBLIC_SKATING_SCHEDULE_2026_27,
  SKATING_PROGRAM_URL,
  SKATING_SPONSOR_EMAIL,
  SkateSlot,
  getActiveTodaySkate,
  getUpcomingSkates,
  todayTorontoIso,
} from '../services/skating';
import {
  COURSES_AND_CAMPS,
  DROP_IN_PROGRAMS,
  getUpcomingEvents,
  NEWSLETTER_PDF_URL,
  NEWSLETTER_TOWN_NOTES,
  SENIORS_THURSDAY_MUSIC,
} from '../services/communityNewsletter';
import { RiverGaugeData } from '../services/types';
import { usePolled } from '../hooks/usePolled';

const GARBAGE_ZONE_KEY = 'np_garbage_zone';

// Reusable semantic status pill
export const StatusPill: React.FC<{
  tone: 'good' | 'warn' | 'danger' | 'neutral' | 'sky';
  children: React.ReactNode;
}> = ({ tone, children }) => {
  const styles: Record<typeof tone, React.CSSProperties> = {
    good: {
      backgroundColor: 'var(--np-accent-soft)',
      borderColor: 'var(--np-accent-border)',
      color: 'var(--np-accent-ink)',
    },
    warn: {
      backgroundColor: 'var(--np-amber-soft)',
      borderColor: 'var(--np-amber-border)',
      color: 'var(--np-amber-ink)',
    },
    danger: {
      backgroundColor: 'var(--np-danger-soft)',
      borderColor: 'var(--np-danger-border)',
      color: 'var(--np-danger-ink)',
    },
    sky: {
      backgroundColor: 'var(--np-sky-soft)',
      borderColor: 'var(--np-sky-border)',
      color: 'var(--np-sky-ink)',
    },
    neutral: {
      backgroundColor: 'var(--np-surface-2)',
      borderColor: 'var(--np-border)',
      color: 'var(--np-muted)',
    },
  };
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap"
      style={styles[tone]}
    >
      {children}
    </span>
  );
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Toronto',
  });

// ============================================================================
// 1. HOME LOCAL STATUS TILES (fancy tactile status bar under Weather Hero)
// ============================================================================
export const HomeStatusChips: React.FC<{
  onJumpToLocal: () => void;
  onJumpToSkating?: () => void;
  onOpenRoadsModal: () => void;
}> = ({ onJumpToLocal, onJumpToSkating, onOpenRoadsModal }) => {
  const { data: outages } = usePolled(fetchHydroOutages, 5 * 60 * 1000);
  const { data: buses } = usePolled(fetchSchoolBusStatus, 5 * 60 * 1000);
  const { data: burn } = usePolled(fetchBurnBanStatus, 30 * 60 * 1000);
  const elma = getElmaLandfillStatus();

  const outageCount = outages?.outages.length ?? 0;
  const busAlertCount = buses?.alerts.filter((a) => a.nearListowel).length ?? 0;
  const hasBan = burn?.status === 'BAN';

  const todaySkate = getActiveTodaySkate();
  const hasFreeSkateToday = Boolean(
    todaySkate &&
      ((todaySkate.listowel && todaySkate.listowel !== 'NO_SKATING') ||
        (todaySkate.wallace && todaySkate.wallace !== 'NO_SKATING') ||
        (todaySkate.monkton && todaySkate.monkton !== 'NO_SKATING'))
  );

  type TileTone = 'good' | 'warn' | 'danger' | 'sky' | 'neutral';

  const toneStyles: Record<
    TileTone,
    { bg: string; border: string; iconBg: string; iconColor: string; valueColor: string; dot: string; pulse?: boolean }
  > = {
    good: {
      bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-accent-soft) 100%)',
      border: 'var(--np-accent-border)',
      iconBg: 'var(--np-accent-soft)',
      iconColor: 'var(--np-accent)',
      valueColor: 'var(--np-accent-ink)',
      dot: '#16a34a',
    },
    warn: {
      bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-amber-soft) 100%)',
      border: 'var(--np-amber-border)',
      iconBg: 'var(--np-amber-soft)',
      iconColor: 'var(--np-amber-ink)',
      valueColor: 'var(--np-amber-ink)',
      dot: '#d97706',
      pulse: true,
    },
    danger: {
      bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-danger-soft) 100%)',
      border: 'var(--np-danger-border)',
      iconBg: 'var(--np-danger-soft)',
      iconColor: 'var(--np-danger-ink)',
      valueColor: 'var(--np-danger-ink)',
      dot: '#dc2626',
      pulse: true,
    },
    sky: {
      bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-sky-soft) 100%)',
      border: 'var(--np-sky-border)',
      iconBg: 'var(--np-sky-soft)',
      iconColor: 'var(--np-sky-ink)',
      valueColor: 'var(--np-sky-ink)',
      dot: '#0284c7',
      pulse: hasFreeSkateToday,
    },
    neutral: {
      bg: 'var(--np-surface-2)',
      border: 'var(--np-border)',
      iconBg: 'var(--np-surface)',
      iconColor: 'var(--np-muted)',
      valueColor: 'var(--np-ink)',
      dot: '#78716c',
    },
  };

  const tiles: {
    key: string;
    label: string;
    value: string;
    tone: TileTone;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }[] = [
    {
      key: 'power',
      label: 'Hydro One',
      value: !outages ? 'Checking…' : outageCount === 0 ? 'Power OK' : `${outageCount} Outage${outageCount > 1 ? 's' : ''}`,
      tone: !outages ? 'neutral' : outageCount > 0 ? 'warn' : 'good',
      icon: Zap,
      onClick: onJumpToLocal,
    },
    {
      key: 'buses',
      label: 'School Buses',
      value: !buses ? 'Checking…' : busAlertCount === 0 ? 'On Time' : `${busAlertCount} Alert${busAlertCount > 1 ? 's' : ''}`,
      tone: !buses ? 'neutral' : busAlertCount > 0 ? 'danger' : 'good',
      icon: Bus,
      onClick: onJumpToLocal,
    },
    {
      key: 'burn',
      label: 'Fire Ban',
      value: !burn ? 'Checking…' : hasBan ? 'Ban Active' : 'No Ban',
      tone: !burn ? 'neutral' : hasBan ? 'danger' : 'good',
      icon: Flame,
      onClick: onJumpToLocal,
    },
    {
      key: 'landfill',
      label: 'Elma Landfill',
      value: elma.open ? 'Open Now' : 'Closed',
      tone: elma.open ? 'good' : 'neutral',
      icon: Trash2,
      onClick: onJumpToLocal,
    },
    {
      key: 'roads',
      label: 'Roads',
      value: 'Closures',
      tone: 'warn',
      icon: Construction,
      onClick: onOpenRoadsModal,
    },
    ...(onJumpToSkating
      ? [
          {
            key: 'skating',
            label: 'Public Skating',
            value: hasFreeSkateToday ? 'FREE Today' : 'Schedule',
            tone: 'sky' as TileTone,
            icon: Calendar,
            onClick: onJumpToSkating,
          },
        ]
      : []),
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {tiles.map(({ key, label, value, tone, icon: Icon, onClick }) => {
        const s = toneStyles[tone];
        return (
          <button
            key={key}
            onClick={onClick}
            className="group relative flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0"
            style={{ background: s.bg, borderColor: s.border }}
          >
            <div
              className="relative flex items-center justify-center w-9 h-9 rounded-lg flex-shrink-0 border"
              style={{
                backgroundColor: s.iconBg,
                borderColor: s.border,
                color: s.iconColor,
              }}
            >
              <Icon className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                {s.pulse && (
                  <span
                    className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                    style={{ backgroundColor: s.dot }}
                  />
                )}
                <span
                  className="relative inline-flex rounded-full h-2.5 w-2.5 ring-2 ring-white dark:ring-slate-900"
                  style={{ backgroundColor: s.dot }}
                />
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div
                className="text-[10px] font-bold uppercase tracking-wider truncate"
                style={{ color: 'var(--np-muted)' }}
              >
                {label}
              </div>
              <div
                className="text-xs sm:text-sm font-extrabold truncate leading-tight"
                style={{ color: s.valueColor }}
              >
                {value}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

// ============================================================================
// 2. DAYLIGHT & CHORE CLOCK
// ============================================================================
export const DaylightCard: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const info = getListowelDaylight(now);

  return (
    <section className="np-card p-5 space-y-3 h-full">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Sun className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
          <span>Daylight &amp; Burn Cutoff</span>
        </h3>
        <StatusPill tone={info.isDaylight ? 'warn' : 'neutral'}>
          {info.isDaylight ? `${formatDuration(info.remainingMinutes)} left` : 'After sunset'}
        </StatusPill>
      </div>

      <SunArcWidget info={info} />
    </section>
  );
};

// ============================================================================
// 3. UNIFIED TOWN STATUS CARDS (Outages, Buses, Fire Ban, Air Quality)
// ============================================================================
export const UnifiedOutagesCard: React.FC = () => {
  const { data: report, failed } = usePolled(fetchHydroOutages, 5 * 60 * 1000);
  const outages = report?.outages ?? [];
  const customers = outages.reduce((s, o) => s + o.customers, 0);

  return (
    <section className="np-card p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Zap className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
          <span>Power Outages</span>
        </h3>
        <div className="flex items-center gap-2">
          <StatusPill tone={!report ? 'neutral' : outages.length ? 'warn' : 'good'}>
            {!report ? (failed ? 'Unavailable' : 'Checking…') : outages.length === 0 ? 'All Clear' : `${outages.length} Active`}
          </StatusPill>
        </div>
      </div>

      {!report ? (
        <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'Hydro One map unavailable right now.' : 'Checking Hydro One around North Perth…'}
        </p>
      ) : outages.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          No Hydro One outages reported around North Perth.
        </p>
      ) : (
        <div className="space-y-1.5">
          <p className="text-sm font-semibold">
            {customers} customer{customers === 1 ? '' : 's'} affected across {outages.length} area{outages.length === 1 ? '' : 's'}.
          </p>
          {outages.slice(0, 3).map((o, i) => (
            <div key={i} className="np-well px-3 py-2 text-xs flex items-center justify-between gap-2">
              <span className="truncate">{o.cause || o.status || 'Outage reported'}</span>
              <span className="font-semibold whitespace-nowrap">
                {o.estimatedRestoration ? `ETR ${o.estimatedRestoration}` : `${o.customers} cust.`}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const UnifiedSchoolBusCard: React.FC = () => {
  const { data, failed } = usePolled(fetchSchoolBusStatus, 5 * 60 * 1000);
  const localAlerts = data?.alerts.filter((a) => a.nearListowel) ?? [];
  const otherCount = (data?.alerts.length ?? 0) - localAlerts.length;

  return (
    <section className="np-card p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Bus className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>School Buses (HPSTS)</span>
        </h3>
        <div className="flex items-center gap-2">
          <StatusPill tone={!data ? 'neutral' : localAlerts.length ? 'danger' : 'good'}>
            {!data ? (failed ? 'Unavailable' : 'Checking…') : localAlerts.length === 0 ? 'Normal' : `${localAlerts.length} Local`}
          </StatusPill>
        </div>
      </div>

      {!data ? (
        <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'HPSTS alerts unavailable right now.' : 'Checking Huron-Perth bus alerts…'}
        </p>
      ) : localAlerts.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          No cancellations or delays posted for North Perth schools.
          {otherCount > 0 ? ` (${otherCount} elsewhere in Huron-Perth.)` : ''}
        </p>
      ) : (
        <div className="space-y-1.5">
          {localAlerts.slice(0, 3).map((a, i) => (
            <div key={i} className="np-well px-3 py-2 text-xs">
              <div className="font-semibold">{a.schools.join(', ') || a.title}</div>
              <div style={{ color: a.cancelled ? 'var(--np-danger-ink)' : 'var(--np-amber-ink)' }}>
                {a.status}
                {a.reason ? ` — ${a.reason}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const UnifiedBurnBanCard: React.FC = () => {
  const { data: status, failed } = usePolled(fetchBurnBanStatus, 30 * 60 * 1000);
  const ban = status?.status === 'BAN';

  return (
    <section className="np-card p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Flame className="w-4 h-4" style={{ color: ban ? 'var(--np-danger-ink)' : 'var(--np-amber-ink)' }} />
          <span>Open-Air Fire Ban</span>
        </h3>
        <StatusPill tone={!status ? 'neutral' : ban ? 'danger' : 'good'}>
          {!status ? (failed ? 'Unknown' : 'Checking…') : ban ? 'Fire Ban' : 'No Ban Posted'}
        </StatusPill>
      </div>

      <p className="text-sm leading-relaxed" style={{ color: 'var(--np-muted)' }}>
        {!status
          ? failed
            ? `Couldn't check North Perth notices. Call ${NORTH_PERTH_FIRE_PHONE} before burning.`
            : 'Checking North Perth notices…'
          : ban
          ? `Open-air fire ban in effect since ${shortDate(status.notice!.date)}. No burning, even with a permit.`
          : `${status.notice ? `Last ban lifted ${shortDate(status.notice.date)}. ` : ''}Rural burns still require a North Perth permit (24h notice).`}
      </p>
    </section>
  );
};

export const UnifiedAirQualityCard: React.FC = () => {
  const { data, failed } = usePolled(fetchAirQuality, 30 * 60 * 1000);
  const val = data?.current ?? null;
  const risk =
    val === null
      ? { label: 'Unavailable', tone: 'neutral' as const }
      : val <= 3
      ? { label: `Low Risk (${val}/10)`, tone: 'good' as const }
      : val <= 6
      ? { label: `Moderate (${val}/10)`, tone: 'warn' as const }
      : { label: `High Risk (${val}/10)`, tone: 'danger' as const };

  return (
    <section className="np-card p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Wind className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
          <span>Air Quality (AQHI)</span>
        </h3>
        <StatusPill tone={!data ? 'neutral' : risk.tone}>
          {!data ? (failed ? 'Unavailable' : 'Checking…') : risk.label}
        </StatusPill>
      </div>

      <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
        {!data
          ? failed
            ? 'AQHI reading unavailable right now.'
            : 'Checking Environment Canada air quality…'
          : data.specialNote
          ? data.specialNote
          : `Nearest station: ${data.location}. Good air quality for outdoor work.`}
      </p>

      {val !== null && (
        <div className="space-y-1">
          <div className="relative h-2 rounded-full overflow-hidden" style={{ background: 'linear-gradient(90deg, #16a34a 0%, #eab308 45%, #f97316 70%, #dc2626 100%)' }}>
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-slate-900 shadow-xs transition-all duration-500"
              style={{ left: `calc(${Math.min(100, Math.max(4, (val / 10) * 100))}% - 6px)` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-medium" style={{ color: 'var(--np-subtle)' }}>
            <span>1 Low</span>
            <span>5 Moderate</span>
            <span>10+ High</span>
          </div>
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 4. GARBAGE & RECYCLING DAY + ELMA LANDFILL
// ============================================================================
export const GarbageReminderCard: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [zoneId, setZoneId] = useState<NorthPerthGarbageZoneId>(() => {
    try {
      const saved = localStorage.getItem(GARBAGE_ZONE_KEY) as NorthPerthGarbageZoneId | null;
      if (saved && NORTH_PERTH_GARBAGE_ZONES.some((z) => z.id === saved)) return saved;
    } catch {}
    return 'listowel-n';
  });

  const zone = NORTH_PERTH_GARBAGE_ZONES.find((z) => z.id === zoneId) ?? NORTH_PERTH_GARBAGE_ZONES[0];
  const next = getNextGarbagePickup(zone);

  const selectZone = (id: NorthPerthGarbageZoneId) => {
    setZoneId(id);
    try {
      localStorage.setItem(GARBAGE_ZONE_KEY, id);
    } catch {}
  };

  return (
    <section className="np-card p-4 sm:px-5 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        aria-expanded={open}
      >
        <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold min-w-0">
          <Recycle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
          <span className="truncate">Garbage &amp; Recycling</span>
        </h3>
        <div className="flex items-center gap-2 flex-shrink-0">
          <StatusPill tone="good">{next.dateLabel.replace(/^[A-Za-z]+,\s*/, '')}</StatusPill>
          {open ? (
            <ChevronUp className="w-4 h-4" style={{ color: 'var(--np-muted)' }} />
          ) : (
            <ChevronDown className="w-4 h-4" style={{ color: 'var(--np-muted)' }} />
          )}
        </div>
      </button>

      {open && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-2">
            {NORTH_PERTH_GARBAGE_ZONES.map((z) => {
              const active = z.id === zone.id;
              return (
                <button
                  key={z.id}
                  onClick={() => selectZone(z.id)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold border text-left cursor-pointer transition-colors"
                  style={
                    active
                      ? { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent-ink)' }
                      : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                  }
                >
                  {z.label}
                </button>
              );
            })}
          </div>

          <div className="np-well p-3.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-sm font-bold">Next: {next.dateLabel}</span>
              <span className="text-xs font-semibold" style={{ color: 'var(--np-accent-ink)' }}>
                {next.countdown}
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
              {zone.areas} • Set Black &amp; Blue bins out by <strong>7:00 AM</strong>.
            </p>
          </div>
        </div>
      )}
    </section>
  );
};

export const LandfillCard: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const elma = getElmaLandfillStatus(now);

  return (
    <section className="np-card p-4 sm:px-5 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        aria-expanded={open}
      >
        <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold min-w-0">
          <Trash2 className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
          <span className="truncate">Elma Landfill (Atwood)</span>
        </h3>
        <div className="flex items-center gap-2 flex-shrink-0">
          <StatusPill tone={elma.open ? 'good' : 'neutral'}>{elma.label}</StatusPill>
          {open ? (
            <ChevronUp className="w-4 h-4" style={{ color: 'var(--np-muted)' }} />
          ) : (
            <ChevronDown className="w-4 h-4" style={{ color: 'var(--np-muted)' }} />
          )}
        </div>
      </button>

      {open && (
        <div className="np-well p-3.5 space-y-1">
          <div className="text-sm font-semibold">7080 Road 166 • {elma.nextNote}</div>
          <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
            Tue–Fri 8:30 AM–1:00 PM (closed Tue after holiday Mon) • Sat 8:30 AM–2:00 PM. Wallace Landfill is permanently closed.
          </p>
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 5. MAITLAND RIVER & MUNICIPAL NOTICES
// ============================================================================
export const UnifiedRiverCard: React.FC<{ riverGauges: RiverGaugeData[] }> = ({ riverGauges }) => {
  const { data: mvca } = usePolled(fetchMvcaNotice, 30 * 60 * 1000);

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Waves className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
          <span>Maitland River Levels</span>
        </h3>
        <StatusPill tone={mvca?.current ? 'warn' : 'good'}>
          {mvca?.current ? 'MVCA Notice Active' : 'Normal Flow'}
        </StatusPill>
      </div>

      {mvca?.current && mvca.notice && (
        <a
          href={mvca.notice.link}
          target="_blank"
          rel="noopener noreferrer"
          className="block p-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--np-amber-soft)',
            borderColor: 'var(--np-amber-border)',
            color: 'var(--np-amber-ink)',
          }}
        >
          {mvca.notice.title} →
        </a>
      )}

      <div className="space-y-2">
        {riverGauges.length > 0 ? (
          riverGauges.map((g) => {
            const pct = Math.min(100, Math.max(12, (g.waterLevelMeters / 6) * 100));
            return (
              <div key={g.stationId} className="np-well px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="truncate pr-2 font-medium">
                    {g.stationName.replace('Middle Maitland River', 'Mid-Maitland').replace('Maitland River', 'Maitland')}
                  </span>
                  <span className="font-extrabold whitespace-nowrap" style={{ color: 'var(--np-sky-ink)' }}>
                    {g.waterLevelMeters.toFixed(2)} m
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-border)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${pct}%`,
                      background: 'linear-gradient(90deg, #0ea5e9, #1d5c3a)',
                    }}
                  />
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-sm" style={{ color: 'var(--np-muted)' }}>Loading river gauges…</p>
        )}
      </div>
    </section>
  );
};

export const UnifiedMunicipalCard: React.FC<{ onOpenRoadsModal: () => void }> = ({ onOpenRoadsModal }) => {
  const { data } = usePolled(fetchMunicipalNotices, 15 * 60 * 1000);
  const notices = data?.notices ?? [];

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <FileText className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Roads &amp; Town Notices</span>
        </h3>
        <button
          onClick={onOpenRoadsModal}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: 'var(--np-amber-soft)',
            borderColor: 'var(--np-amber-border)',
            color: 'var(--np-amber-ink)',
          }}
        >
          <Construction className="w-3.5 h-3.5" />
          <span>Road Closures</span>
        </button>
      </div>

      {notices.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          No active North Perth road or watermain notices posted.
        </p>
      ) : (
        <div className="space-y-2">
          {notices.slice(0, 4).map((n, i) => (
            <a
              key={i}
              href={n.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block np-well p-3 hover:opacity-90 transition-opacity"
            >
              <div className="text-sm font-semibold leading-snug">{n.title}</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>
                {shortDate(n.date)}
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 6. QUICK-CALL NUMBERS, NEWS, CYCLONES & ARENAS
// ============================================================================
const QUICK_CONTACTS = [
  { label: 'North Perth After-Hours', sub: 'Urgent roads, water & sewer', phone: '519-291-2940', urgent: true },
  { label: 'Hydro One Outages', sub: '24/7 reporting', phone: '1-800-434-1235', urgent: true },
  { label: 'Enbridge Gas Emergency', sub: 'Gas smell / line strike', phone: '1-866-763-5427', urgent: true },
  { label: 'Listowel Memorial Hospital', sub: '255 Elizabeth St E', phone: '519-291-3120', urgent: false },
  { label: 'OPP Non-Emergency', sub: 'Perth County', phone: '1-888-310-1122', urgent: false },
  { label: 'North Perth Town Office', sub: '330 Wallace Ave N', phone: '519-291-2950', urgent: false },
  { label: 'Bluewater Recycling', sub: 'Missed pickup', phone: '1-800-265-9799', urgent: false },
];

export const QuickCallCard: React.FC = () => (
  <section className="np-card p-5 space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Phone className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
        <span>Quick-Call Numbers</span>
      </h3>
      <StatusPill tone="danger">Emergency: 911</StatusPill>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {QUICK_CONTACTS.map((c) => (
        <a
          key={c.phone}
          href={`tel:${c.phone.replace(/[^0-9]/g, '')}`}
          className="group p-3 rounded-xl border flex items-center justify-between gap-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
          style={
            c.urgent
              ? {
                  background: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-danger-soft) 100%)',
                  borderColor: 'var(--np-danger-border)',
                }
              : {
                  background: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-surface-2) 100%)',
                  borderColor: 'var(--np-border)',
                }
          }
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex items-center justify-center w-8 h-8 rounded-lg flex-shrink-0 border"
              style={
                c.urgent
                  ? { backgroundColor: 'var(--np-danger-soft)', borderColor: 'var(--np-danger-border)', color: 'var(--np-danger-ink)' }
                  : { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent)' }
              }
            >
              <Phone className="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{c.label}</div>
              <div className="text-xs truncate" style={{ color: 'var(--np-muted)' }}>{c.sub}</div>
            </div>
          </div>
          <span
            className="text-xs font-extrabold whitespace-nowrap"
            style={{ color: c.urgent ? 'var(--np-danger-ink)' : 'var(--np-accent-ink)' }}
          >
            {c.phone}
          </span>
        </a>
      ))}
    </div>
  </section>
);

export const LocalNewsCard: React.FC = () => {
  const { data, failed } = usePolled(fetchLocalNews, 15 * 60 * 1000);

  return (
    <section className="np-card p-5 space-y-3">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Newspaper className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
        <span>North Perth &amp; Perth County News</span>
      </h3>

      {!data ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'Local news unavailable right now.' : 'Loading local headlines…'}
        </p>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--np-border)' }}>
          {data.items.slice(0, 6).map((item, idx) => (
            <a
              key={idx}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block py-2.5 first:pt-0 last:pb-0 hover:opacity-80 transition-opacity"
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-0.5" style={{ color: 'var(--np-muted)' }}>
                <span className="font-semibold" style={{ color: 'var(--np-accent-ink)' }}>{item.source}</span>
                <span>{shortDate(item.date)}</span>
              </div>
              <div className="text-sm font-semibold leading-snug">{item.title}</div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
};

export const LocalSportsCard: React.FC = () => {
  const { data, failed } = usePolled(fetchLocalSports, 30 * 60 * 1000);

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Trophy className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
          <span>Listowel Cyclones &amp; Sports</span>
        </h3>
        <a
          href="https://cyclones.gohl.ca/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
          style={{ color: 'var(--np-accent)' }}
        >
          Schedule <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {!data ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'Local sports unavailable right now.' : 'Loading Cyclones & local sports…'}
        </p>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--np-border)' }}>
          {data.items.slice(0, 5).map((item, i) => (
            <a
              key={i}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block py-2.5 first:pt-0 last:pb-0 hover:opacity-80 transition-opacity"
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-0.5" style={{ color: 'var(--np-muted)' }}>
                <span className="font-semibold" style={{ color: item.isCyclones ? 'var(--np-amber-ink)' : 'var(--np-muted)' }}>
                  {item.isCyclones ? 'Listowel Cyclones' : 'Local Sports'}
                </span>
                <span>{shortDate(item.date)}</span>
              </div>
              <div className="text-sm font-semibold leading-snug">{item.title}</div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
};

export const PublicSkatingCard: React.FC = () => {
  const [arenaFilter, setArenaFilter] = useState<'all' | ArenaKey>('all');
  const [showAllDates, setShowAllDates] = useState(false);

  const todayIso = todayTorontoIso();
  const upcoming = getUpcomingSkates();
  const rows = showAllDates ? PUBLIC_SKATING_SCHEDULE_2026_27 : upcoming.slice(0, 8);
  const visibleArenas = arenaFilter === 'all' ? NORTH_PERTH_ARENAS : NORTH_PERTH_ARENAS.filter((a) => a.key === arenaFilter);

  const renderSlot = (slot: SkateSlot) => {
    if (slot === 'NO_SKATING') {
      return (
        <span className="text-xs font-medium" style={{ color: 'var(--np-subtle)' }}>
          No Skating
        </span>
      );
    }
    if (slot === null) {
      return (
        <span className="text-xs font-medium" style={{ color: 'var(--np-muted)' }}>
          $5 / $16 fam
        </span>
      );
    }
    return (
      <div className="space-y-0.5">
        <span
          className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold mr-1.5"
          style={{
            backgroundColor: 'var(--np-accent-soft)',
            color: 'var(--np-accent-ink)',
            border: '1px solid var(--np-accent-border)',
          }}
        >
          FREE
        </span>
        <span className="text-xs font-semibold">{slot}</span>
      </div>
    );
  };

  const formatRowDate = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('en-CA', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

  return (
    <section className="np-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Calendar className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
            <span>North Perth Public Skating (2026/27)</span>
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>
            12:00–1:20 PM • Cash only: $5/person, $16 family (2 guardians + up to 5 kids; under 3 free) • <strong>Free when sponsored</strong>
          </p>
        </div>
      </div>

      {/* Arena Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', 'All 3 Arenas'],
            ['listowel', 'Listowel (SKMC)'],
            ['wallace', 'Wallace (WCC)'],
            ['monkton', 'Monkton (ELRC)'],
          ] as ['all' | ArenaKey, string][]
        ).map(([key, label]) => {
          const active = arenaFilter === key;
          return (
            <button
              key={key}
              onClick={() => setArenaFilter(key)}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent-ink)' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Schedule Table */}
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b text-xs" style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}>
              <th className="py-2 pr-3 font-semibold whitespace-nowrap">Date (12:00–1:20 PM)</th>
              {visibleArenas.map((a) => (
                <th key={a.key} className="py-2 px-2 font-semibold">
                  {a.shortName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--np-border)' }}>
            {rows.map((row) => {
              const isToday = row.date === todayIso;
              return (
                <tr
                  key={row.date}
                  style={isToday ? { backgroundColor: 'var(--np-accent-soft)' } : undefined}
                >
                  <td className="py-2.5 pr-3 font-semibold whitespace-nowrap text-xs sm:text-sm">
                    {formatRowDate(row.date)}
                  </td>
                  {visibleArenas.map((a) => (
                    <td key={a.key} className="py-2.5 px-2 align-top">
                      {renderSlot(row[a.key])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          onClick={() => setShowAllDates((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
          style={{ color: 'var(--np-accent)' }}
        >
          <span>{showAllDates ? 'Show upcoming dates only' : `Show full 2026/27 schedule (${PUBLIC_SKATING_SCHEDULE_2026_27.length} dates)`}</span>
          {showAllDates ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <span className="text-xs" style={{ color: 'var(--np-muted)' }}>
          Sponsor a skate:{' '}
          <a href={`mailto:${SKATING_SPONSOR_EMAIL}`} className="underline">
            {SKATING_SPONSOR_EMAIL}
          </a>
        </span>
      </div>

      {/* Free Weekday Skates & Steve Kerr Indoor Walking Track */}
      <div className="np-well p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div>
          <div className="font-bold" style={{ color: 'var(--np-accent-ink)' }}>Free Parent &amp; Tot</div>
          <div style={{ color: 'var(--np-muted)' }}>SKMC Tue/Thu 10–12 • ELRC Mon/Wed 10–12</div>
        </div>
        <div>
          <div className="font-bold" style={{ color: 'var(--np-accent-ink)' }}>Free Senior Skate</div>
          <div style={{ color: 'var(--np-muted)' }}>SKMC Tue 12–1 • ELRC Mon/Wed 12–1</div>
        </div>
        <div>
          <div className="font-bold" style={{ color: 'var(--np-accent-ink)' }}>Free Senior Stick &amp; Puck</div>
          <div style={{ color: 'var(--np-muted)' }}>SKMC Fridays 11 AM–12 PM (no game play)</div>
        </div>
        <div>
          <div className="font-bold">SKMC Indoor Walking Track</div>
          <div style={{ color: 'var(--np-muted)' }}>Oct–Apr • Mon–Fri 8 AM–6 PM (4.5 laps = 1 km)</div>
        </div>
      </div>

      {/* Arena Addresses */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--np-border)' }}>
        {NORTH_PERTH_ARENAS.map((a) => (
          <div key={a.key} className="np-well p-2.5">
            <div className="font-bold">{a.name}</div>
            <div style={{ color: 'var(--np-muted)' }}>{a.address}</div>
          </div>
        ))}
      </div>
    </section>
  );
};

export const CommunityNewsletterCard: React.FC = () => {
  const [section, setSection] = useState<'events' | 'dropin' | 'seniors' | 'notes'>('events');
  const todayIso = todayTorontoIso();
  const eventsToShow = getUpcomingEvents(todayIso);

  return (
    <section className="np-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Calendar className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>North Perth Events, Drop-In &amp; Community (Jan/Feb 2027)</span>
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>
            From the Municipality of North Perth Community Connection Newsletter
          </p>
        </div>
      </div>

      {/* Section Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['events', `Upcoming Events (${eventsToShow.length})`],
            ['dropin', 'Drop-In Sports & Camps'],
            ['seniors', 'Seniors & EarlyON'],
            ['notes', 'Town Notes'],
          ] as ['events' | 'dropin' | 'seniors' | 'notes', string][]
        ).map(([key, label]) => {
          const active = section === key;
          return (
            <button
              key={key}
              onClick={() => setSection(key)}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)', color: 'var(--np-accent-ink)' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Upcoming Events */}
      {section === 'events' && (
        eventsToShow.length === 0 ? (
          <div className="np-well p-4 text-xs" style={{ color: 'var(--np-muted)' }}>
            No upcoming events listed right now — past events are hidden automatically.
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {eventsToShow.map((ev) => (
            <div key={`${ev.date}-${ev.title}`} className="np-well p-3.5 space-y-1 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{ color: 'var(--np-accent-ink)' }}>
                    {ev.dateLabel} • {ev.time}
                  </span>
                </div>
                <div className="text-sm font-bold leading-snug">{ev.title}</div>
                <div className="text-xs font-medium" style={{ color: 'var(--np-muted)' }}>{ev.location}</div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>{ev.details}</p>
              </div>
              {ev.url && (
                <a
                  href={ev.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline pt-1"
                  style={{ color: 'var(--np-accent)' }}
                >
                  Details / Register <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
        )
      )}

      {/* Tab 2: Drop-In Sports, Courses & Camps */}
      {section === 'dropin' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {DROP_IN_PROGRAMS.map((p) => (
              <div key={p.name} className="np-well p-3 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{p.name}</span>
                  <span
                    className="text-[11px] font-bold px-1.5 py-0.5 rounded"
                    style={
                      p.cost === 'FREE'
                        ? { backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }
                        : { backgroundColor: 'var(--np-surface)', color: 'var(--np-muted)' }
                    }
                  >
                    {p.cost}
                  </span>
                </div>
                <div className="text-xs" style={{ color: 'var(--np-muted)' }}>{p.schedule}</div>
                <div className="text-xs" style={{ color: 'var(--np-subtle)' }}>{p.location}</div>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--np-border)' }}>
            <div className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--np-muted)' }}>
              Courses &amp; 2027 School Day Camps
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COURSES_AND_CAMPS.map((c) => (
                <div key={c.name} className="np-well p-3">
                  <div className="text-sm font-bold">{c.name}</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>{c.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Seniors & EarlyON */}
      {section === 'seniors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="np-well p-3.5 space-y-2">
            <div className="text-sm font-bold">North Perth Seniors — Live Music (Thu 2–4 PM)</div>
            <div className="text-xs" style={{ color: 'var(--np-muted)' }}>
              Listowel Agricultural Hall • $5 admission • Door prizes, refreshments &amp; 50/50 (Keith Gilbert: 519-949-8376)
            </div>
            <div className="grid grid-cols-2 gap-1 text-xs pt-1">
              {SENIORS_THURSDAY_MUSIC.map((m) => (
                <div key={m} className="font-medium">{m}</div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="np-well p-3.5 space-y-1">
              <div className="text-sm font-bold">VON Adult Day Program &amp; Wellness</div>
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                Adult Day Program: Mon–Thu 9:30 AM–3 PM at 975 Wallace Ave N ($15 incl. hot lunch • 1-800-811-5146). SMART Exercise, Line Dancing (Steve Kerr) &amp; Blood Pressure Clinics: 519-291-5898 ext. 6360.
              </p>
            </div>

            <div className="np-well p-3.5 space-y-1">
              <div className="text-sm font-bold">North Perth EarlyON (Ages 0–6)</div>
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                Binning (955 Binning St W), Tremaine (1209 Tremaine Ave) &amp; Monkton (200 Nelson St) • 519-291-6626 • earlyon@northperth.ca. Nourishing Connections (moms &amp; kids 0–6): last Sun/month 5–7 PM at Kin Station.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Town Notes */}
      {section === 'notes' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {NEWSLETTER_TOWN_NOTES.map((n) => (
            <div key={n.title} className="np-well p-3.5 space-y-1">
              <div className="text-sm font-bold">{n.title}</div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>{n.body}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

const HUB_CATEGORY_META: Record<string, { label: string; bg: string; fg: string }> = {
  ELEVATOR: { label: 'Grain Elevator', bg: 'var(--np-accent-soft)', fg: 'var(--np-accent-ink)' },
  FEED_MILL: { label: 'Feed Mill', bg: 'var(--np-amber-soft, rgba(245,158,11,0.14))', fg: 'var(--np-amber-ink)' },
  LIVESTOCK_AUCTION: { label: 'Livestock Auction', bg: 'var(--np-danger-soft)', fg: 'var(--np-danger-ink)' },
  AG_FERTILIZER: { label: 'Agronomy & Inputs', bg: 'var(--np-sky-soft)', fg: 'var(--np-sky-ink)' },
};

export const AgriHubsCard: React.FC = () => (
  <section className="np-card p-5 space-y-3">
    <h3 className="flex items-center gap-2 text-base font-bold">
      <Building2 className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
      <span>Local Elevators, Feed Mills &amp; Livestock Auction ({NORTH_PERTH_AGRI_HUBS.length})</span>
    </h3>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {NORTH_PERTH_AGRI_HUBS.map((hub) => {
        const cat = HUB_CATEGORY_META[hub.category] ?? { label: hub.category, bg: 'var(--np-surface)', fg: 'var(--np-muted)' };
        return (
          <div key={hub.id} className="np-well p-3.5 space-y-1.5 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-bold leading-snug">{hub.name}</div>
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: cat.bg, color: cat.fg }}
                >
                  {cat.label}
                </span>
              </div>
              <div className="text-xs font-medium" style={{ color: 'var(--np-accent-ink)' }}>{hub.town}</div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{hub.address}</div>
              <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>{hub.description}</p>
            </div>
            <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-1.5 text-[11px]" style={{ borderColor: 'var(--np-border)' }}>
              {hub.hours && <span style={{ color: 'var(--np-muted)' }}>{hub.hours}</span>}
              {hub.phone && (
                <a
                  href={`tel:${hub.phone.replace(/[^0-9]/g, '')}`}
                  className="font-bold hover:underline"
                  style={{ color: 'var(--np-accent-ink)' }}
                >
                  {hub.phone}
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  </section>
);

export const CommunityAndMoreCard: React.FC = () => (
  <section className="np-card p-5 space-y-4">
    <div className="flex items-center justify-between">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Calendar className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
        <span>Arenas, Events &amp; Local Links</span>
      </h3>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {[
        { name: 'Steve Kerr & Arenas', sub: 'Facilities, ice & rentals • Listowel', url: 'https://www.northperth.ca/recreation-culture-community/facilities-and-rentals/' },
        { name: 'Skating & Rec Programs', sub: 'Public skating, shinny & programs', url: 'https://www.northperth.ca/recreation-culture-community/recreation-and-community-programs/' },
        { name: 'North Perth Events', sub: 'Community calendar & events', url: 'https://events.northperth.ca/' },
      ].map((l) => (
        <a
          key={l.name}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer"
          className="np-well p-3 flex items-center justify-between gap-2 hover:opacity-85 transition-opacity"
        >
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{l.name}</div>
            <div className="text-xs truncate" style={{ color: 'var(--np-muted)' }}>{l.sub}</div>
          </div>
          <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
        </a>
      ))}
    </div>

    <div className="text-xs" style={{ color: 'var(--np-muted)' }}>
      <Radio className="w-3.5 h-3.5 inline mr-1" />
      Handheld VHF Scanner: North Perth Fire Dispatch <strong>154.680 MHz</strong> (PL 107.2) • Fireground <strong>158.430 MHz</strong> (OPP/EMS encrypted).
    </div>
  </section>
);

// ============================================================================
// 7. PRICES TAB CARDS (Ontario Pump Prices, Brussels Livestock, Field Crop News)
// ============================================================================
interface LocalGasStation {
  id: string;
  name: string;
  brand: string;
  address: string;
  distanceKm: number | null;
  centsPerLitre: number;
  payment: string | null;
  postedAt: string | null;
}

interface LocalGasResponse {
  configured: boolean;
  asOf: string | null;
  fuel: string;
  error?: string;
  stations: LocalGasStation[];
}

export const OntarioFuelCard: React.FC<{ usdCadRate: number | null }> = ({ usdCadRate }) => {
  const { data: retail } = usePolled(fetchOntarioRetailFuel, 6 * 60 * 60 * 1000);
  const [fuels, setFuels] = useState<FuelBenchmark[]>([]);
  const [showWholesale, setShowWholesale] = useState(false);
  const [localFuelType, setLocalFuelType] = useState<'regular' | 'diesel' | 'premium'>('regular');
  const [localGas, setLocalGas] = useState<LocalGasResponse | null>(null);
  const [loadingLocal, setLoadingLocal] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchFuelBenchmarks(usdCadRate).then((list) => {
      if (alive) setFuels(list);
    });
    return () => {
      alive = false;
    };
  }, [usdCadRate]);

  useEffect(() => {
    let alive = true;
    setLoadingLocal(true);
    fetch(`/api/local-gas?fuel=${localFuelType}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (alive && json) setLocalGas(json as LocalGasResponse);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoadingLocal(false);
      });
    return () => {
      alive = false;
    };
  }, [localFuelType]);

  return (
    <section className="np-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Fuel className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Ontario &amp; Listowel Pump Prices</span>
        </h3>
      </div>

      {/* Live Listowel Station Prices (Cardog API) */}
      {localGas && localGas.configured && localGas.stations.length > 0 && (
        <div className="space-y-2.5 pb-3 border-b" style={{ borderColor: 'var(--np-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--np-accent-ink)' }}>
                North Perth Stations
              </span>
              {localGas.asOf && (
                <span className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                  · {localGas.asOf}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {(['regular', 'diesel', 'premium'] as const).map((ft) => (
                <button
                  key={ft}
                  onClick={() => setLocalFuelType(ft)}
                  className="px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize cursor-pointer"
                  style={
                    localFuelType === ft
                      ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                      : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                  }
                >
                  {ft}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {localGas.stations.map((s, idx) => (
              <div
                key={s.id}
                className="p-3 rounded-xl border flex items-center justify-between gap-2"
                style={
                  idx === 0
                    ? { backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }
                }
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">{s.name}</div>
                  <div className="text-[10px] truncate" style={{ color: 'var(--np-muted)' }}>
                    {s.address}
                    {s.distanceKm !== null ? ` · ${s.distanceKm} km` : ''}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-base font-extrabold" style={{ color: idx === 0 ? 'var(--np-accent-ink)' : 'var(--np-ink)' }}>
                    {s.centsPerLitre.toFixed(1)}
                    <span className="text-[10px] font-semibold ml-0.5" style={{ color: 'var(--np-muted)' }}>¢</span>
                  </div>
                  {idx === 0 && (
                    <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-accent-ink)' }}>
                      Lowest
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loadingLocal && !localGas && (
        <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
          Checking Listowel station prices…
        </p>
      )}

      {retail && retail.fuels.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--np-muted)' }}>
            <span>London / Southern ON retail avg (taxes included)</span>
            <span>Survey {retail.surveyDate}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {retail.fuels.map((item) => {
              const chg = item.weekChangeCents;
              const palette =
                item.key === 'regular'
                  ? { bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-accent-soft) 100%)', border: 'var(--np-accent-border)', accent: 'var(--np-accent-ink)' }
                  : item.key === 'diesel'
                  ? { bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-amber-soft) 100%)', border: 'var(--np-amber-border)', accent: 'var(--np-amber-ink)' }
                  : { bg: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-sky-soft) 100%)', border: 'var(--np-sky-border)', accent: 'var(--np-sky-ink)' };
              return (
                <div
                  key={item.key}
                  className="p-4 rounded-xl border space-y-1.5 transition-all hover:-translate-y-0.5 hover:shadow-md"
                  style={{ background: palette.bg, borderColor: palette.border }}
                >
                  <div className="text-xs font-bold uppercase tracking-wider" style={{ color: palette.accent }}>
                    {item.label}
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-3xl font-extrabold tracking-tight">
                      {item.londonCentsPerL.toFixed(1)}
                      <span className="text-xs font-semibold ml-0.5" style={{ color: 'var(--np-muted)' }}>¢/L</span>
                    </span>
                    {chg !== null && (
                      <StatusPill tone={chg > 0 ? 'danger' : chg < 0 ? 'good' : 'neutral'}>
                        {chg > 0 ? '+' : ''}{chg.toFixed(1)}¢ wk
                      </StatusPill>
                    )}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--np-muted)' }}>
                    Southern ON avg: <strong>{item.southernAvgCentsPerL.toFixed(1)}¢/L</strong>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>Loading Ontario retail fuel survey…</p>
      )}

      {fuels.length > 0 && (
        <div className="pt-2 border-t" style={{ borderColor: 'var(--np-border)' }}>
          <button
            onClick={() => setShowWholesale((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            style={{ color: 'var(--np-muted)' }}
          >
            <span>Wholesale Futures (Diesel, Gas, Natural Gas)</span>
            {showWholesale ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showWholesale && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2.5">
              {fuels.map((f) => {
                const up = f.changePercent >= 0;
                return (
                  <div key={f.symbol} className="np-well p-3 space-y-0.5">
                    <div className="text-xs font-semibold">{f.label}</div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-bold">
                        {f.cadPerLitre !== null ? `$${f.cadPerLitre.toFixed(2)} CAD/L` : `$${f.usdPrice.toFixed(2)}`}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold" style={{ color: up ? 'var(--np-danger-ink)' : 'var(--np-accent-ink)' }}>
                        {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {up ? '+' : ''}{f.changePercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export const BrusselsLivestockCard: React.FC = () => {
  const { data, failed } = usePolled(fetchBrusselsLivestockReport, 60 * 60 * 1000);

  return (
    <section className="np-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Beef className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
          <span>Brussels Livestock — Weekly Report</span>
        </h3>
      </div>

      {!data ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'Brussels Livestock report unavailable right now.' : 'Loading latest sale report…'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {(data.weekEnding || data.receipts) && (
            <div className="np-well p-3">
              {data.weekEnding && <div className="text-sm font-bold">{data.weekEnding}</div>}
              {data.receipts && <div className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>{data.receipts}</div>}
            </div>
          )}
          <ul className="space-y-2 text-sm">
            {data.days.map((line, i) => {
              const parts = line.split(/\s*[–—-]\s*/);
              const day = parts.length > 1 ? parts[0] : null;
              const body = parts.length > 1 ? parts.slice(1).join(' — ') : line;
              return (
                <li key={i} className="np-well p-3 flex items-start gap-2.5 leading-relaxed">
                  {day && <StatusPill tone="warn">{day}</StatusPill>}
                  <span style={{ color: 'var(--np-ink)' }}>{body}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};

export const UnifiedCropNewsCard: React.FC = () => {
  const { data, failed } = usePolled(fetchCropNews, 60 * 60 * 1000);

  return (
    <section className="np-card p-5 space-y-3">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Sprout className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
        <span>Ontario Field Crop News</span>
      </h3>

      {!data ? (
        <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
          {failed ? 'Field Crop News unavailable right now.' : 'Loading Ontario agronomy articles…'}
        </p>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--np-border)' }}>
          {data.slice(0, 4).map((p, i) => (
            <a
              key={i}
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block py-2.5 first:pt-0 last:pb-0 hover:opacity-80 transition-opacity"
            >
              <div className="text-sm font-semibold leading-snug">{p.title}</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--np-muted)' }}>{shortDate(p.date)}</div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 8. LIVE NORTH PERTH TOWN & FARM OPPORTUNITIES (northperth.ca scraper + rural links)
// ============================================================================
type OpportunityTab = 'farm' | 'roads' | 'jobs' | 'rural';

const RURAL_PROGRAM_LINKS = [
  {
    title: 'Tile Drainage Loans',
    desc: 'Municipal financing program for Ontario agricultural tile drainage.',
    url: 'https://www.northperth.ca/home-property-roads/water-and-drainage/tile-drainage-loans/',
    tag: 'Farm Finance',
  },
  {
    title: 'Livestock & Wildlife Damage',
    desc: 'Ontario Wildlife Damage Compensation Program & deadstock info.',
    url: 'https://www.northperth.ca/home-property-roads/animal-services/livestock/',
    tag: 'Livestock',
  },
  {
    title: 'Winter Maintenance & Plowing Maps',
    desc: 'Snowplow routes, priority road clearing & winter parking rules.',
    url: 'https://www.northperth.ca/home-property-roads/roads-and-bridges/winter-maintenance/',
    tag: 'Winter Roads',
  },
  {
    title: 'North Perth Tree Sale',
    desc: 'Annual municipal discounted trees & windbreak planting orders.',
    url: 'https://www.northperth.ca/home-property-roads/garbage-and-recycling/tree-sale/',
    tag: 'Seasonal',
  },
  {
    title: 'Curbside Leaf Pickup',
    desc: 'Fall curbside leaf collection dates & yard waste guidelines.',
    url: 'https://www.northperth.ca/home-property-roads/garbage-and-recycling/curbside-leaf-pickup/',
    tag: 'Curbside',
  },
  {
    title: 'Curbside Treasure Hunt Days',
    desc: 'Community curb-side giveaway weekends across North Perth.',
    url: 'https://www.northperth.ca/home-property-roads/curbside-treasure-hunt-days/',
    tag: 'Community',
  },
];

export const TownOpportunitiesCard: React.FC = () => {
  const { data, failed } = usePolled(fetchNorthPerthPortal, 60 * 60 * 1000);
  const [tab, setTab] = useState<OpportunityTab>('farm');

  const leaseCount = data?.farmLeases.items.length ?? 0;
  const projectCount = data?.construction.items.length ?? 0;
  const taxCount = data?.taxSales.items.length ?? 0;

  return (
    <section className="np-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--np-accent-soft)',
              borderColor: 'var(--np-accent-border)',
              color: 'var(--np-accent-ink)',
            }}
          >
            <Landmark className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-extrabold leading-tight">North Perth Town &amp; Farm Opportunities</h3>
            <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
              Live from northperth.ca · Farm leases, surplus auctions, road projects &amp; rural programs
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {leaseCount > 0 && <StatusPill tone="good">{leaseCount} Farm Lease{leaseCount === 1 ? '' : 's'}</StatusPill>}
          {projectCount > 0 && <StatusPill tone="warn">{projectCount} Road Notice{projectCount === 1 ? '' : 's'}</StatusPill>}
        </div>
      </div>

      {/* Category Switcher */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['farm', 'Farm & Sales', Tractor],
            ['roads', 'Roads & Council', Construction],
            ['jobs', 'Jobs & Newsletter', Briefcase],
            ['rural', 'Rural Programs', TreePine],
          ] as [OpportunityTab, string, React.ComponentType<{ className?: string }>][]
        ).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer"
              style={
                active
                  ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: FARM LAND LEASES, SURPLUS EQUIPMENT & TAX SALES */}
      {tab === 'farm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* Municipal Farm Land Leases */}
          <div className="np-well p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Tractor className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                Municipal Farm Land Leases
              </span>
              <a
                href={data?.farmLeases.pageUrl ?? 'https://www.northperth.ca/municipal-government/bids-and-tenders/farm-lease/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                style={{ color: 'var(--np-accent)' }}
              >
                Page <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {!data ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                {failed ? 'Could not load live farm lease listings.' : 'Checking northperth.ca for active farm leases…'}
              </p>
            ) : data.farmLeases.items.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                No active municipal farm land lease PDFs posted right now.
              </p>
            ) : (
              <div className="space-y-2">
                {data.farmLeases.items.map((item, i) => (
                  <a
                    key={i}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all hover:-translate-y-0.5"
                    style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold leading-snug">{item.title}</div>
                      <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>Official Lease Tender PDF</div>
                    </div>
                    <StatusPill tone="good">PDF ↗</StatusPill>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Surplus Equipment & Property Tax Sales */}
          <div className="space-y-3">
            <a
              href={
                data?.equipmentSales.auctionUrl ??
                'https://www.govdeals.ca/index.cfm?fa=Main.AdvSearchResultsNew&searchPg=Classic&agency=8395'
              }
              target="_blank"
              rel="noopener noreferrer"
              className="block np-well p-4 transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <Gavel className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
                  Surplus Town Equipment Auctions
                </span>
                <StatusPill tone="warn">GovDeals ↗</StatusPill>
              </div>
              <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                Live North Perth surplus trucks, plows, shop tools &amp; municipal gear listed on GovDeals (Agency #8395).
              </p>
            </a>

            <div className="np-well p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <FileText className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
                  Property Tax Sales
                </span>
                <StatusPill tone={taxCount > 0 ? 'warn' : 'neutral'}>
                  {taxCount > 0 ? `${taxCount} Active` : 'None Posted'}
                </StatusPill>
              </div>
              {data && data.taxSales.items.length > 0 ? (
                <div className="space-y-1.5">
                  {data.taxSales.items.map((item, i) => (
                    <a
                      key={i}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 text-xs font-semibold hover:underline"
                      style={{ color: 'var(--np-accent)' }}
                    >
                      <span className="truncate">{item.title}</span>
                      <ExternalLink className="w-3 h-3 flex-shrink-0" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                  No active tax sale tenders posted right now.{' '}
                  <a
                    href={data?.taxSales.pageUrl ?? 'https://www.northperth.ca/municipal-government/budget-and-finance/tax-sales/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold hover:underline"
                    style={{ color: 'var(--np-accent)' }}
                  >
                    View Tax Sales page →
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE ROAD CONSTRUCTION & COUNCIL */}
      {tab === 'roads' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="np-well p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Construction className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
                Active Road &amp; Bridge Projects
              </span>
              <a
                href={data?.construction.pageUrl ?? 'https://www.northperth.ca/home-property-roads/roads-and-bridges/road-closures-and-construction-projects/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                style={{ color: 'var(--np-accent)' }}
              >
                All Projects <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {!data ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>
                {failed ? 'Construction notices unavailable right now.' : 'Loading active construction projects…'}
              </p>
            ) : data.construction.items.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>No active project PDFs posted.</p>
            ) : (
              <div className="space-y-2">
                {data.construction.items.slice(0, 5).map((item, i) => (
                  <a
                    key={i}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all hover:-translate-y-0.5"
                    style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                  >
                    <span className="text-xs sm:text-sm font-semibold leading-snug">{item.title}</span>
                    <StatusPill tone={item.kind === 'pdf' ? 'warn' : 'sky'}>
                      {item.kind === 'pdf' ? 'PDF' : 'Project'}
                    </StatusPill>
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="np-well p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <Landmark className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                Council &amp; Committee Meetings
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                Check upcoming North Perth Council agendas, bylaw minutes, zoning hearings, or watch live council meetings on YouTube.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={data?.council.calendarUrl ?? 'https://www.northperth.ca/municipal-government/mayor-and-council/council-and-committee-calendar/'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--np-accent)',
                  borderColor: 'var(--np-accent)',
                  color: '#ffffff',
                }}
              >
                <Calendar className="w-3.5 h-3.5" />
                Agendas &amp; Calendar
              </a>
              <a
                href={data?.council.youtubeUrl ?? 'https://www.youtube.com/channel/UC78K8yYnoGQ7owDuMURzXlw'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--np-surface)',
                  borderColor: 'var(--np-border)',
                  color: 'var(--np-ink)',
                }}
              >
                <Radio className="w-3.5 h-3.5" style={{ color: 'var(--np-danger-ink)' }} />
                Watch on YouTube
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TOWN JOBS & AUTO-DETECTED LATEST NEWSLETTERS */}
      {tab === 'jobs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="np-well p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <Briefcase className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                  Municipality of North Perth Jobs
                </span>
                <StatusPill tone="good">ADP Live</StatusPill>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                Public works operators, equipment &amp; plow drivers, arenas, aquatics, firefighting, and municipal office openings.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={
                  data?.careers.portalUrl ??
                  'https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=0939b7ee-dace-4f4a-8077-8b915b316ffc&ccId=19000101_000001&lang=en_CA'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all hover:-translate-y-0.5"
                style={{ backgroundColor: 'var(--np-accent)', color: '#ffffff' }}
              >
                View Open Town Jobs <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={data?.careers.pageUrl ?? 'https://www.northperth.ca/municipal-government/careers-and-volunteering/career-opportunities/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold"
                style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
              >
                Careers Info
              </a>
            </div>
          </div>

          <div className="np-well p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Newspaper className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
                Latest Community Newsletters
              </span>
              <StatusPill tone="sky">Auto-Updated</StatusPill>
            </div>
            {!data ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>Checking latest newsletter PDFs…</p>
            ) : data.newsletters.items.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--np-muted)' }}>No newsletter PDFs found.</p>
            ) : (
              <div className="space-y-2">
                {data.newsletters.items.map((item, i) => (
                  <a
                    key={i}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all hover:-translate-y-0.5"
                    style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                  >
                    <span className="text-xs sm:text-sm font-semibold leading-snug">{item.title}</span>
                    <StatusPill tone={i === 0 ? 'good' : 'neutral'}>{i === 0 ? 'Newest' : 'PDF'}</StatusPill>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: RURAL & FARM QUICK-LINKS (TIER 3) */}
      {tab === 'rural' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {RURAL_PROGRAM_LINKS.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group np-well p-3.5 space-y-1.5 transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold group-hover:underline" style={{ color: 'var(--np-ink)' }}>
                  {item.title}
                </span>
                <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                {item.desc}
              </p>
              <div className="pt-0.5">
                <StatusPill tone="good">{item.tag}</StatusPill>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
};
