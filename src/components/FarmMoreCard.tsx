import React from 'react';
import { CalendarDays, Leaf } from 'lucide-react';

interface Milestone {
  label: string;
  month: number; // 0-indexed
  day: number;
  color: string;
}

const MILESTONES: Milestone[] = [
  { label: 'Spring Frost Out', month: 4, day: 10, color: '#38bdf8' },
  { label: 'Corn Planting', month: 4, day: 15, color: '#22c55e' },
  { label: 'Wheat Harvest', month: 6, day: 20, color: '#f59e0b' },
  { label: 'Corn Silage', month: 8, day: 15, color: '#84cc16' },
  { label: 'Soy Harvest', month: 9, day: 5, color: '#eab308' },
  { label: 'First Fall Frost', month: 9, day: 10, color: '#0ea5e9' },
  { label: 'Corn Harvest', month: 9, day: 25, color: '#ea580c' },
];

const NUTRIENT_REMOVAL = [
  {
    crop: 'Corn (Grain)',
    basis: 'per 100 bu/ac',
    n: 80,
    p: 37,
    k: 27,
    tip: 'High N feeder — credits from manure or previous soybeans reduce synthetic N.',
    color: '#eab308',
  },
  {
    crop: 'Soybeans',
    basis: 'per 50 bu/ac',
    n: 0,
    p: 40,
    k: 70,
    tip: 'Fixes its own N and typically leaves +30 to 40 lb N/ac credit for next corn crop.',
    color: '#22c55e',
  },
  {
    crop: 'Winter Wheat',
    basis: 'per 100 bu/ac',
    n: 120,
    p: 55,
    k: 34,
    tip: 'Excellent cover-crop window after July harvest (red clover or oats).',
    color: '#f59e0b',
  },
];

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime();
  return Math.floor(diff / 86400000);
}

export const FarmMoreCard: React.FC = () => {
  const now = new Date();
  const year = now.getFullYear();
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const totalDays = isLeap ? 366 : 365;
  const todayDoy = dayOfYear(now);
  const todayPct = (todayDoy / totalDays) * 100;

  const milestonesWithDays = MILESTONES.map((m) => {
    const target = new Date(year, m.month, m.day);
    const doy = dayOfYear(target);
    let daysAway = doy - todayDoy;
    if (daysAway < 0) daysAway += totalDays;
    return {
      ...m,
      doy,
      pct: (doy / totalDays) * 100,
      dateLabel: target.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }),
      daysAway,
    };
  });

  const nextMilestone = [...milestonesWithDays].sort((a, b) => a.daysAway - b.daysAway)[0];

  return (
    <div className="space-y-4">
      {/* 1. Perth County Growing Season Timeline */}
      <section className="np-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
            <CalendarDays className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Perth County Crop Season Timeline</span>
          </h3>
          {nextMilestone && (
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent-ink)' }}
            >
              Next: {nextMilestone.label} in {nextMilestone.daysAway}d
            </span>
          )}
        </div>

        {/* Visual Year Progress Bar */}
        <div className="space-y-2">
          <div className="relative h-4 rounded-full" style={{ backgroundColor: 'var(--np-surface-2)' }}>
            {/* Growing season shaded band (May 10 – Oct 10) */}
            <div
              className="absolute top-0 bottom-0 rounded-full opacity-30"
              style={{
                left: `${(dayOfYear(new Date(year, 4, 10)) / totalDays) * 100}%`,
                width: `${((dayOfYear(new Date(year, 9, 10)) - dayOfYear(new Date(year, 4, 10))) / totalDays) * 100}%`,
                background: 'linear-gradient(90deg, #22c55e, #f59e0b)',
              }}
            />
            {milestonesWithDays.map((m) => (
              <div
                key={m.label}
                className="absolute top-1/2 -translate-y-1/2 -ml-1.5 w-3 h-3 rounded-full border-2 border-white shadow"
                style={{ left: `${m.pct}%`, backgroundColor: m.color }}
                title={`${m.label} — avg ${m.dateLabel}`}
              />
            ))}
            {/* Today Marker */}
            <div
              className="absolute -top-1 -bottom-1 -ml-0.5 w-1 rounded-full bg-slate-950 dark:bg-white shadow"
              style={{ left: `${todayPct}%` }}
              title={`Today: ${now.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}`}
            />
          </div>

          <div className="flex justify-between text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
            <span>Jan</span>
            <span>Apr</span>
            <span>Jul</span>
            <span>Oct</span>
            <span>Dec</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {milestonesWithDays.map((m) => (
            <div
              key={m.label}
              className="p-2 rounded-xl border text-center space-y-0.5"
              style={{
                backgroundColor: m.label === nextMilestone?.label ? 'var(--np-accent-soft)' : 'var(--np-surface-2)',
                borderColor: m.label === nextMilestone?.label ? 'var(--np-accent-border)' : 'var(--np-border)',
              }}
            >
              <div className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
              <div className="text-[10px] font-extrabold leading-tight">{m.label}</div>
              <div className="text-[10px]" style={{ color: 'var(--np-muted)' }}>{m.dateLabel}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Nutrient Removal & Crop Rotation Visual Guide */}
      <section className="np-card p-4 sm:p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
          <Leaf className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
          <span>Crop Nutrient Removal (OMAFRA Reference)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {NUTRIENT_REMOVAL.map((c) => (
            <div key={c.crop} className="np-well p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold">{c.crop}</span>
                <span className="text-[10px] font-semibold" style={{ color: 'var(--np-muted)' }}>{c.basis}</span>
              </div>

              <div className="space-y-1.5 text-[10px] font-bold">
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>N (Nitrogen)</span><span>{c.n === 0 ? 'Fixes own' : `${c.n} lb/ac`}</span></div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (c.n / 130) * 100)}%` }} />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>P₂O₅</span><span>{c.p} lb/ac</span></div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                    <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, (c.p / 80) * 100)}%` }} />
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>K₂O</span><span>{c.k} lb/ac</span></div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-surface)' }}>
                    <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, (c.k / 80) * 100)}%` }} />
                  </div>
                </div>
              </div>

              <p className="text-[11px] leading-snug" style={{ color: 'var(--np-muted)' }}>
                {c.tip}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
