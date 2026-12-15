import React, { useRef } from 'react';
import { AlertTriangle, ChevronRight, Construction, Map as MapIcon, Sprout, TrafficCone } from 'lucide-react';
import { WeatherTelemetry } from '../services/types';
import { calculateSprayWindow } from '../services/agri';
import { Ontario511Report, conditionLevel, eventKind, roadName } from '../services/ontario511';
import { weatherIcon } from './WeatherNowCard';
import { formatUpdated } from './UpdatedStamp';

// The page the site opens on: what it's like out, what matters today, then the detail cards
// (passed in as children). The map is one tap away.

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const windFrom = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

// Plain sentence for the spray window
const SPRAY_SENTENCE: Record<string, string> = {
  OPTIMAL: 'Good conditions for spraying right now.',
  MARGINAL_LOW: 'Spraying is possible but not ideal: the air is very humid.',
  CAUTION_HIGH: 'Take care spraying: warm, dry air dries droplets quickly.',
  UNSUITABLE_EVAPORATION: 'Too hot and dry to spray well right now.',
  DRIFT_RISK: 'Too windy to spray: spray will drift.',
  INVERSION_RISK: 'Hold off spraying: calm air may carry spray a long way.',
};

const NEARBY_KM = 50;

interface Line {
  key: string;
  tone: 'ok' | 'warn' | 'bad';
  icon: React.ReactNode;
  title: string;
  text: string;
  action?: { label: string; onClick: () => void };
}

const TONE: Record<Line['tone'], string> = {
  ok: 'border-emerald-600/40 bg-emerald-950/30',
  warn: 'border-amber-500/50 bg-amber-950/30',
  bad: 'border-rose-500/60 bg-rose-950/40',
};

interface TodayPageProps {
  weather: WeatherTelemetry | null;
  weatherLoading: boolean;
  ontario511: Ontario511Report | null;
  criticalAlert: string | null;
  onOpenMap: () => void;
  onOpenTownRoads: () => void;
  onOpenFarm: () => void;
  children: React.ReactNode;
}

export const TodayPage: React.FC<TodayPageProps> = ({
  weather,
  weatherLoading,
  ontario511,
  criticalAlert,
  onOpenMap,
  onOpenTownRoads,
  onOpenFarm,
  children,
}) => {
  const lines: Line[] = [];
  const detailsRef = useRef<HTMLElement>(null);
  const showFarm = () => {
    onOpenFarm();
    detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (criticalAlert) {
    lines.push({ key: 'alert', tone: 'bad', icon: <AlertTriangle className="w-5 h-5 text-rose-300" />, title: 'Heads up', text: `${criticalAlert}.` });
  }

  // Highways (Ontario 511)
  if (ontario511?.configured) {
    const closures = (ontario511.events ?? []).filter((e) => eventKind(e) === 'closure' && e.distanceKm <= NEARBY_KM);
    const near = (ontario511.conditions ?? []).filter((c) => c.distanceKm <= 25);
    const worst = near.map(conditionLevel).filter((l) => l !== 'unknown');
    const rank = ['good', 'fair', 'poor', 'bad', 'closed'];
    const worstLevel = worst.sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0];
    const roadText =
      worstLevel === undefined
        ? ''
        : worstLevel === 'good'
          ? 'Highways nearby are bare and dry.'
          : worstLevel === 'fair'
            ? 'Some highways nearby are wet or partly snow covered.'
            : worstLevel === 'poor'
              ? 'Some highways nearby are snow covered. Drive carefully.'
              : 'Some highways nearby are icy, snow packed or closed. Drive carefully.';
    const closureText = closures.length
      ? `${closures.length === 1 ? '1 highway closure' : `${closures.length} highway closures`} within ${NEARBY_KM} km, nearest on ${roadName(closures[0].road)}.`
      : `No highway closures within ${NEARBY_KM} km.`;
    if (ontario511.events !== null || ontario511.conditions !== null) {
      lines.push({
        key: 'roads',
        tone: closures.length || (worstLevel && worstLevel !== 'good' && worstLevel !== 'fair') ? 'warn' : 'ok',
        icon: <TrafficCone className="w-5 h-5 text-amber-300" />,
        title: 'Roads',
        text: `${roadText} ${closureText}`.trim(),
      });
    }
  }

  // Spraying
  if (weather) {
    const spray = calculateSprayWindow(weather.temperatureC, weather.humidityPercent, weather.windSpeedKmh);
    lines.push({
      key: 'spray',
      tone: spray.status === 'OPTIMAL' ? 'ok' : spray.status === 'DRIFT_RISK' || spray.status === 'INVERSION_RISK' ? 'bad' : 'warn',
      icon: <Sprout className="w-5 h-5 text-emerald-300" />,
      title: 'Spraying',
      text: SPRAY_SENTENCE[spray.status] ?? '',
      action: { label: 'Farm details', onClick: showFarm },
    });
  }

  const now = weather ? weatherIcon(weather.weatherCode, weather.isDay) : null;
  const today = weather?.dailyForecast?.[0];

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Right now */}
        <section className="rounded-xl border border-slate-700 bg-slate-900/80 p-4 sm:p-5">
          <h2 className="text-sm text-slate-300">Right now in Listowel</h2>
          {weather && now ? (
            <div className="mt-2 flex items-center gap-4">
              <now.Icon className={`w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 ${now.color}`} />
              <div className="min-w-0">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <span className="text-5xl sm:text-6xl font-semibold text-white">{Math.round(weather.temperatureC)}°</span>
                  <span className="text-xl sm:text-2xl text-slate-200">{weather.conditionLabel}</span>
                </div>
                <p className="mt-1 text-base text-slate-300">
                  Feels like {Math.round(weather.apparentTempC)}°
                  {today && (
                    <>
                      {' '}
                      · High {Math.round(today.tempMaxC)}° · Low {Math.round(today.tempMinC)}°
                    </>
                  )}
                </p>
                <p className="text-base text-slate-300">
                  Wind {weather.windSpeedKmh} km/h from the {windFrom(weather.windDirectionDeg)}
                  {weather.windGustsKmh > weather.windSpeedKmh + 5 ? `, gusts to ${weather.windGustsKmh}` : ''}
                </p>
                <p className="mt-1 text-xs text-slate-400">Updated {formatUpdated(weather.updatedAt)}</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-base text-slate-300">{weatherLoading ? 'Loading the weather…' : 'The weather is not available right now.'}</p>
          )}
        </section>

        {/* What matters today */}
        {lines.length > 0 && (
          <section className="grid gap-2 sm:grid-cols-2">
            {lines.map((l) => (
              <div key={l.key} className={`flex items-start gap-3 rounded-xl border p-3 ${TONE[l.tone]}`}>
                <span className="mt-0.5 flex-shrink-0">{l.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-white">{l.title}</div>
                  <p className="text-sm text-slate-200 leading-snug">{l.text}</p>
                  {l.action && (
                    <button
                      onClick={l.action.onClick}
                      className="mt-1.5 inline-flex items-center gap-0.5 text-sm font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      {l.action.label}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* The map */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={onOpenMap}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-xl whitespace-nowrap bg-cyan-600 hover:bg-cyan-500 text-white text-base font-semibold cursor-pointer"
          >
            <MapIcon className="w-5 h-5" />
            Open the map
          </button>
          <button
            onClick={onOpenTownRoads}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-xl whitespace-nowrap bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-base font-semibold cursor-pointer"
          >
            <Construction className="w-5 h-5 text-amber-300" />
            Town roads
          </button>
        </div>

        {/* Detail cards: weather, farm, prices */}
        <section ref={detailsRef} className="scroll-mt-2">{children}</section>
      </div>
    </div>
  );
};
