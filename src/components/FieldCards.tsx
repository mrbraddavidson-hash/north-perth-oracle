import React from 'react';
import { ExternalLink, Snowflake, Sun, Tractor } from 'lucide-react';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';
import {
  fetchFieldConditions,
  assessManure,
  assessWheat,
  dryingOutlook,
  dayName,
  Rating,
  WINTER_MANURE_URL,
} from '../services/field';

// Three farm cards that share one Open-Meteo request (src/services/field.ts):
// manure spreading check, winter wheat and field check, hay and harvest drying days.

const REFRESH_MS = 30 * 60 * 1000;

const BADGE: Record<Rating, string> = {
  good: 'bg-emerald-950/90 text-emerald-300 border-emerald-500',
  fair: 'bg-amber-950/90 text-amber-300 border-amber-500',
  poor: 'bg-rose-950/90 text-rose-300 border-rose-500',
};
const DOT: Record<Rating, string> = { good: 'bg-emerald-400', fair: 'bg-amber-400', poor: 'bg-rose-400' };
const TEXT: Record<Rating, string> = { good: 'text-emerald-300', fair: 'text-amber-300', poor: 'text-rose-300' };

const Card: React.FC<{ border: string; icon: React.ReactNode; title: string; badge?: { rating: Rating; label: string }; children: React.ReactNode }> = ({
  border,
  icon,
  title,
  badge,
  children,
}) => (
  <div className={`p-3 rounded bg-slate-900/90 border ${border} shadow-sm space-y-2`}>
    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
      <span className="flex items-center gap-1.5 text-xs font-bold text-white">
        {icon}
        {title}
      </span>
      {badge && <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${BADGE[badge.rating]}`}>{badge.label}</span>}
    </div>
    {children}
  </div>
);

const useField = () => usePolled(fetchFieldConditions, REFRESH_MS);

const Waiting: React.FC<{ failed: boolean; what: string }> = ({ failed, what }) => (
  <p className="text-xs text-slate-400">{failed ? `${what} unavailable right now.` : 'Loading…'}</p>
);

// ---- Manure spreading check ----
export const ManureCheckCard: React.FC = () => {
  const { data, failed, updatedAt } = useField();
  const check = data ? assessManure(data) : null;
  return (
    <Card
      border="border-lime-600/40"
      icon={<Tractor className="w-3.5 h-3.5 text-lime-400" />}
      title="Manure spreading check"
      badge={check ? { rating: check.rating, label: check.rating === 'good' ? 'Looks OK' : check.rating === 'fair' ? 'Take care' : 'Hold off' } : undefined}
    >
      {!check ? (
        <Waiting failed={failed} what="Field conditions" />
      ) : (
        <>
          <p className={`text-sm font-semibold ${TEXT[check.rating]}`}>{check.headline}</p>
          <ul className="space-y-1">
            {check.reasons.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-slate-200">
                <span className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${DOT[r.tone]}`} />
                {r.text}
              </li>
            ))}
          </ul>
          <div className="text-[11px] text-slate-300 bg-slate-950/70 border border-slate-800 rounded p-2 leading-relaxed">
            {check.winterPeriod
              ? "Ontario's winter rules apply December 1 to March 31, and any time the ground is frozen or has 5 cm or more of snow. Follow your nutrient management plan or strategy."
              : "Ontario's winter rules also apply any time the ground is frozen or has 5 cm or more of snow."}{' '}
            <a href={WINTER_MANURE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-cyan-400 hover:text-cyan-300">
              Ontario's guidance <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <p className="text-[11px] text-slate-400">
            Snow and frozen ground are model estimates for Listowel (Open-Meteo), not a field check. Low spots and slopes near water need extra care.
          </p>
          <UpdatedStamp at={updatedAt} />
        </>
      )}
    </Card>
  );
};

// ---- Winter wheat and field check ----
export const WheatFieldCard: React.FC = () => {
  const { data, failed, updatedAt } = useField();
  const check = data ? assessWheat(data) : null;
  const snow = data?.now.snowDepthCm;
  const soil6 = data?.now.soilTemp6;
  return (
    <Card
      border="border-sky-600/40"
      icon={<Snowflake className="w-3.5 h-3.5 text-sky-300" />}
      title="Fields and winter wheat"
      badge={check?.inSeason ? { rating: check.rating, label: check.rating === 'good' ? 'Low risk' : check.rating === 'fair' ? 'Some risk' : 'At risk' } : undefined}
    >
      {!data || !check ? (
        <Waiting failed={failed} what="Field conditions" />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ['Snow on ground', snow === null || snow === undefined ? '—' : `${Math.round(snow)} cm`],
                ['Ground at 6 cm', soil6 === null || soil6 === undefined ? '—' : soil6 <= 0 ? 'Frozen' : `${Math.round(soil6 * 10) / 10}°`],
                ['Coldest night ahead', `${check.coldestAhead}°`],
              ] as [string, string][]
            ).map(([label, value]) => (
              <div key={label} className="p-1.5 rounded bg-slate-950/70 border border-slate-800">
                <div className="text-[11px] text-slate-400 leading-tight">{label}</div>
                <div className="text-sm font-bold text-sky-200">{value}</div>
              </div>
            ))}
          </div>
          {check.inSeason ? (
            <ul className="space-y-1">
              {(
                [
                  ['Winterkill', check.winterkill],
                  ['Heaving', check.heaving],
                ] as const
              ).map(([label, r]) => (
                <li key={label} className="flex items-start gap-2 text-xs text-slate-200">
                  <span className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${DOT[r.rating]}`} />
                  <span>
                    <span className="font-semibold text-white">{label}: </span>
                    {r.text}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-300">
              {check.freezeThawPast14 + check.freezeThawNext7 > 0
                ? `${check.freezeThawPast14} freeze-thaw days in the past 2 weeks, ${check.freezeThawNext7} ahead.`
                : 'No freezing in the past 2 weeks or the week ahead.'}{' '}
              Winter wheat risks are shown from November to April.
            </p>
          )}
          <p className="text-[11px] text-slate-400">
            Rules of thumb: hardened wheat usually survives down to about -18° without snow, and 5 cm of snow insulates it. A freeze-thaw day goes
            down to -2° or colder and up to +2° or warmer (air). Model estimates for Listowel, not a field check.
          </p>
          <UpdatedStamp at={updatedAt} />
        </>
      )}
    </Card>
  );
};

// ---- Hay and harvest drying days ----
export const DryingDaysCard: React.FC = () => {
  const { data, failed, updatedAt } = useField();
  const outlook = data ? dryingOutlook(data) : null;
  const goodCount = outlook?.days.filter((d) => d.rating === 'good').length ?? 0;
  return (
    <Card
      border="border-yellow-600/40"
      icon={<Sun className="w-3.5 h-3.5 text-yellow-300" />}
      title="Hay and harvest drying days"
      badge={outlook ? { rating: goodCount >= 3 ? 'good' : outlook.bestStretch ? 'fair' : 'poor', label: `${goodCount} good day${goodCount === 1 ? '' : 's'}` } : undefined}
    >
      {!outlook ? (
        <Waiting failed={failed} what="The drying outlook" />
      ) : (
        <>
          <p className="text-sm font-semibold text-white">
            {outlook.bestStretch
              ? `Best stretch: ${dayName(outlook.bestStretch.start, outlook.days.findIndex((d) => d.date === outlook.bestStretch!.start))} to ${dayName(
                  outlook.bestStretch.end,
                  outlook.days.findIndex((d) => d.date === outlook.bestStretch!.end),
                )} (${outlook.bestStretch.length} days without much rain)`
              : 'No 3-day dry stretch in the next week'}
          </p>
          <ol className="grid grid-cols-7 gap-1 text-center">
            {outlook.days.map((d, i) => (
              <li key={d.date} title={d.why} className="flex flex-col items-center gap-1">
                <span className="text-[11px] text-slate-400">{dayName(d.date, i)}</span>
                <span className={`w-full h-6 rounded ${d.rating === 'good' ? 'bg-emerald-500/80' : d.rating === 'fair' ? 'bg-amber-500/70' : 'bg-rose-500/60'}`} />
                <span className={`text-[10px] ${TEXT[d.rating]}`}>{d.rating === 'good' ? 'Good' : d.rating === 'fair' ? 'Fair' : 'Poor'}</span>
              </li>
            ))}
          </ol>
          {new Set(outlook.days.map((d) => d.why)).size === 1 ? (
            <p className="text-xs text-slate-300">All week: {outlook.days[0].why.toLowerCase()}.</p>
          ) : (
          <ul className="space-y-0.5 text-[11px] text-slate-300">
            {outlook.days.map((d, i) => (
              <li key={d.date}>
                <span className="text-slate-400">{dayName(d.date, i)}:</span> {d.why}
              </li>
            ))}
          </ul>
          )}
          <p className="text-[11px] text-slate-400">
            {!outlook.inSeason && 'Mostly useful from May to October. '}
            Good = little chance of rain, humidity 70% or lower and strong drying. Hay usually needs 3 or more drying days. Model forecast for
            Listowel (Open-Meteo).
          </p>
          <UpdatedStamp at={updatedAt} />
        </>
      )}
    </Card>
  );
};
