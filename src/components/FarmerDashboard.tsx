import React, { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import {
  Sprout,
  CloudSun,
  CloudRain,
  Wind,
  Thermometer,
  Wheat,
  MapPin,
  RefreshCw,
  Globe,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Snowflake,
  Beef,
  Waves,
  Camera,
  Construction,
  Droplets,
  CalendarClock,
  TrendingUp,
  TrendingDown,
  Building2,
} from 'lucide-react';
import {
  ActiveLayers,
  RiverGaugeData,
  TrafficCamera,
  WeatherTelemetry,
} from '../services/types';
import { fetchEcccAlerts, getWeatherAlerts } from '../services/api';
import {
  calculateSprayWindow,
  calculateDairyHeatStress,
  calculateColdStress,
  calculateCashGrain,
  fetchLiveSoilTelemetry,
  fetchLiveCommodities,
  fetchLiveUsdCadRate,
  fetchLiveChuData,
  fetchSprayPlan,
  fetchRainfall,
  loadSavedBasis,
  saveBasis,
  GrainCrop,
  NORTH_PERTH_AGRI_HUBS,
  SoilTelemetry,
  CommodityFuture,
  ChuSeasonSummary,
} from '../services/agri';
import { usePolled } from '../hooks/usePolled';
import { BurnStatusCard } from './BurnStatusCard';
import { PowerOutagesCard } from './PowerOutagesCard';
import { SchoolBusCard } from './SchoolBusCard';
import { MvcaNoticeBlock } from './MvcaNoticeBlock';
import { MunicipalNoticesCard } from './MunicipalNoticesCard';
import { CropNewsCard } from './CropNewsCard';
import { AirQualityCard } from './AirQualityCard';
import { UpdatedStamp } from './UpdatedStamp';
import {
  DaylightCard,
  BrusselsLivestockCard,
  FuelBenchmarksCard,
  LocalNewsCard,
  TownServicesCard,
  FireScannerCard,
} from './LocalExtrasCards';
import {
  HomeLocalStatusStrip,
  GarbageReminderCard,
  LocalSportsCard,
  CommunityRecCard,
  QuickCallCard,
} from './NorthPerthLocalCards';

const MapView = lazy(() => import('./Map').then((m) => ({ default: m.MapView })));

type FarmerTab = 'today' | 'radar' | 'prices' | 'local';

interface FarmerDashboardProps {
  weather: WeatherTelemetry | null;
  weatherLoading: boolean;
  riverGauges: RiverGaugeData[];
  cameras: TrafficCamera[];
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenAdvancedMap: () => void;
  onOpenRoadsModal: () => void;
}

const SIMPLE_RADAR_LAYERS: ActiveLayers = {
  towns: true,
  agriHubs: true,
  cams: false,
  radar: true,
  squall: false,
  flights: false,
  military: false,
  river: true,
  weather: true,
  maritime: false,
  helipad: false,
  seismic: false,
  drought: false,
  satellites: false,
  lightning: false,
  clouds: false,
  wind: false,
  fires: false,
};

const hourLabel = (localIso: string, withDay: boolean) => {
  const [date, time] = localIso.split('T');
  const hour = Number(time.slice(0, 2));
  const h12 = `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
  return withDay
    ? `${new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' })} ${h12}`
    : h12;
};

const nextHourIso = (localIso: string) => {
  const [date, time] = localIso.split('T');
  const hour = Number(time.slice(0, 2)) + 1;
  return `${date}T${String(hour % 24).padStart(2, '0')}:00`;
};

function describeMoisture(pct: number): { label: string; color: string } {
  if (pct < 15) return { label: 'Dry', color: 'text-amber-300' };
  if (pct <= 30) return { label: 'Good', color: 'text-emerald-300' };
  return { label: 'Wet', color: 'text-sky-300' };
}

function plainSprayHeadline(status: string): { title: string; tone: 'good' | 'warn' | 'bad' } {
  switch (status) {
    case 'OPTIMAL':
      return { title: 'Good to Spray', tone: 'good' };
    case 'DRIFT_RISK':
      return { title: 'Hold — Too Windy', tone: 'bad' };
    case 'INVERSION_RISK':
      return { title: 'Hold — Air Too Calm (Inversion)', tone: 'bad' };
    case 'UNSUITABLE_EVAPORATION':
      return { title: 'Hold — Too Dry / Hot', tone: 'bad' };
    case 'CAUTION_HIGH':
      return { title: 'Caution — Use Coarse Nozzles', tone: 'warn' };
    default:
      return { title: 'Marginal — Damp / Cool Air', tone: 'warn' };
  }
}

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  weather,
  weatherLoading,
  riverGauges,
  cameras,
  isRefreshing,
  onRefresh,
  onOpenAdvancedMap,
  onOpenRoadsModal,
}) => {
  const [tab, setTab] = useState<FarmerTab>('today');
  const [soil, setSoil] = useState<SoilTelemetry | null>(null);
  const [commodities, setCommodities] = useState<CommodityFuture[]>([]);
  const [usdCadRate, setUsdCadRate] = useState<number | null>(null);
  const [chuData, setChuData] = useState<ChuSeasonSummary | null>(null);
  const [selectedCrop, setSelectedCrop] = useState<GrainCrop>('corn');
  const [basisInput, setBasisInput] = useState<Record<GrainCrop, string>>(() => {
    const corn = loadSavedBasis('corn');
    const soy = loadSavedBasis('soy');
    const wheat = loadSavedBasis('wheat');
    return {
      corn: corn !== null ? String(corn) : '',
      soy: soy !== null ? String(soy) : '',
      wheat: wheat !== null ? String(wheat) : '',
    };
  });
  const [fieldAcres, setFieldAcres] = useState<number>(100);
  const [fieldYield, setFieldYield] = useState<number>(195);

  const { data: sprayPlan } = usePolled(fetchSprayPlan, 60 * 60 * 1000);
  const { data: rainfall } = usePolled(fetchRainfall, 60 * 60 * 1000);
  const { data: ecccAlerts } = usePolled(fetchEcccAlerts, 15 * 60 * 1000);

  useEffect(() => {
    let alive = true;
    const year = new Date().getFullYear();
    Promise.allSettled([
      fetchLiveSoilTelemetry(),
      fetchLiveCommodities(),
      fetchLiveUsdCadRate(),
      fetchLiveChuData(`${year}-05-01`),
    ]).then(([soilR, commR, fxR, chuR]) => {
      if (!alive) return;
      if (soilR.status === 'fulfilled' && soilR.value) setSoil(soilR.value);
      if (commR.status === 'fulfilled' && commR.value) setCommodities(commR.value);
      if (fxR.status === 'fulfilled' && fxR.value !== null) setUsdCadRate(fxR.value.rate);
      if (chuR.status === 'fulfilled' && chuR.value) setChuData(chuR.value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const sprayInfo = weather
    ? calculateSprayWindow(weather.temperatureC, weather.humidityPercent, weather.windSpeedKmh)
    : null;
  const isColdSeason = weather ? weather.temperatureC < 12 : false;
  const coldStress = weather ? calculateColdStress(weather.temperatureC, weather.windSpeedKmh) : null;
  const heatStress = weather ? calculateDairyHeatStress(weather.temperatureC, weather.humidityPercent) : null;
  const localAlerts = getWeatherAlerts(weather, ecccAlerts);

  // Grain cash bid calculation (strictly live futures + live FX + user basis)
  const cropSymbol = selectedCrop === 'corn' ? 'ZC=F' : selectedCrop === 'soy' ? 'ZS=F' : 'ZW=F';
  const activeFuture = commodities.find((c) => c.symbol === cropSymbol) ?? null;
  const parsedBasis = basisInput[selectedCrop].trim() === '' ? null : Number(basisInput[selectedCrop]);
  const validBasis = parsedBasis !== null && Number.isFinite(parsedBasis) ? parsedBasis : null;
  const buPerTonne = selectedCrop === 'corn' ? 39.368 : 36.744;
  const cashPricing =
    activeFuture && usdCadRate !== null && validBasis !== null
      ? calculateCashGrain(activeFuture.price, validBasis, usdCadRate, buPerTonne)
      : null;

  const nearestCameras = useMemo(() => {
    // Only local cameras within ~40 km of Listowel (43.7317, -80.9525)
    const kmFromListowel = (c: TrafficCamera) => {
      if (typeof c.distanceKm === 'number') return c.distanceKm;
      const dLat = (c.latitude - 43.7317) * 111;
      const dLng = (c.longitude - -80.9525) * 80;
      return Math.hypot(dLat, dLng);
    };
    return [...cameras]
      .filter((c) => kmFromListowel(c) <= 40)
      .sort((a, b) => kmFromListowel(a) - kmFromListowel(b))
      .slice(0, 6);
  }, [cameras]);

  const handleBasisChange = (val: string) => {
    setBasisInput((prev) => ({ ...prev, [selectedCrop]: val }));
    const num = val.trim() === '' ? null : Number(val);
    if (num === null || Number.isFinite(num)) {
      saveBasis(selectedCrop, num);
    }
  };

  return (
    <div className="flex flex-col h-[100dvh] w-screen bg-slate-950 text-slate-100 overflow-hidden select-text">
      {/* Clean Top Header */}
      <header className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-900 border-b border-slate-800 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex-shrink-0">
            <Sprout className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
              North Perth Farm
            </h1>
            <p className="text-xs text-slate-400 truncate">
              Listowel • Atwood • Monkton
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs sm:text-sm font-medium cursor-pointer transition-colors disabled:opacity-60"
            title="Refresh live data"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={onOpenAdvancedMap}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-950/90 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-200 text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
            title="Switch to full 3D Globe & Tactical Map"
          >
            <Globe className="w-4 h-4 text-cyan-400" />
            <span>Advanced Map</span>
          </button>
        </div>
      </header>

      {/* 4 Big Thumb-Friendly Tabs */}
      <nav className="grid grid-cols-4 bg-slate-900/90 border-b border-slate-800 flex-shrink-0">
        {(
          [
            { id: 'today', label: 'Today', icon: CloudSun },
            { id: 'local', label: 'Local', icon: MapPin },
            { id: 'radar', label: 'Radar', icon: CloudRain },
            { id: 'prices', label: 'Prices', icon: Wheat },
          ] as { id: FarmerTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-2 py-3 text-sm sm:text-base font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-emerald-400 text-emerald-300 bg-slate-950/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${active ? 'text-emerald-400' : ''}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      {tab === 'radar' ? (
        <div className="flex-1 relative flex flex-col overflow-hidden">
          <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs sm:text-sm text-slate-300">
            <span>Live Exeter Weather Radar • Tap Play at bottom to animate rain/snow</span>
            <button
              onClick={onOpenAdvancedMap}
              className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer whitespace-nowrap ml-2"
            >
              Open 3D Map →
            </button>
          </div>
          <div className="flex-1 relative">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Loading live radar map…
                </div>
              }
            >
              <MapView
                layers={SIMPLE_RADAR_LAYERS}
                flights={[]}
                riverGauges={riverGauges}
                selectedFlight={null}
                onSelectFlight={() => {}}
                radarOpacity={0.7}
                cameras={cameras}
                onSwitchTo3D={onOpenAdvancedMap}
              />
            </Suspense>
          </div>
        </div>
      ) : (
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 pb-12">
            {/* ==================== TAB 1: TODAY ==================== */}
            {tab === 'today' && (
              <>
                {/* Instant Local Status Strip (Power, Buses, Fire Ban, Landfill, Roads) */}
                <HomeLocalStatusStrip
                  onJumpToLocal={() => setTab('local')}
                  onOpenRoadsModal={onOpenRoadsModal}
                />

                {/* Active Weather Alerts Banner (only if real warnings exist) */}
                {((ecccAlerts && ecccAlerts.length > 0) ||
                  localAlerts.some((a) => a.severity === 'CRITICAL')) && (
                  <div className="p-4 rounded-xl bg-rose-950/70 border border-rose-500/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-rose-200 font-bold text-base">
                      <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0" />
                      <span>Active Weather Alert — Perth County</span>
                    </div>
                    {ecccAlerts?.map((a, idx) => (
                      <div key={idx} className="text-sm text-rose-100">
                        <a
                          href={a.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-white font-semibold"
                        >
                          {a.title}
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {/* Top 3 Glanceable Status Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Card 1: Current Weather */}
                  <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between text-slate-400 text-sm font-medium">
                      <span className="flex items-center gap-1.5">
                        <CloudSun className="w-4 h-4 text-sky-400" />
                        Weather Now
                      </span>
                      <button
                        onClick={() => setTab('radar')}
                        className="text-xs text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                      >
                        See Radar →
                      </button>
                    </div>
                    {weather ? (
                      <>
                        <div className="flex items-baseline gap-3">
                          <span className="text-4xl font-bold text-white">
                            {Math.round(weather.temperatureC)}°C
                          </span>
                          <span className="text-base text-slate-300 font-medium">
                            {weather.conditionLabel}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-sm text-slate-300">
                          <div>
                            <span className="text-slate-400 block text-xs">Wind</span>
                            <span className="font-semibold text-white">
                              {weather.windSpeedKmh} km/h
                            </span>
                            {weather.windGustsKmh > weather.windSpeedKmh + 5 && (
                              <span className="text-xs text-slate-400">
                                {' '}
                                (gusts {weather.windGustsKmh})
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-400 block text-xs">Humidity</span>
                            <span className="font-semibold text-white">
                              {weather.humidityPercent}%
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-slate-400 py-4">
                        {weatherLoading ? 'Loading local weather…' : 'Weather feed unavailable right now.'}
                      </p>
                    )}
                  </section>

                  {/* Card 2: Spraying Status */}
                  <section
                    className={`p-5 rounded-2xl border space-y-3 ${
                      !sprayInfo
                        ? 'bg-slate-900 border-slate-800'
                        : sprayInfo.status === 'OPTIMAL'
                        ? 'bg-emerald-950/40 border-emerald-500/50'
                        : sprayInfo.status === 'CAUTION_HIGH' || sprayInfo.status === 'MARGINAL_LOW'
                        ? 'bg-amber-950/35 border-amber-500/50'
                        : 'bg-rose-950/35 border-rose-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-sm font-medium text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Wind className="w-4 h-4 text-emerald-400" />
                        Spraying Right Now
                      </span>
                      {sprayInfo && (
                        <span className="text-xs text-slate-400">
                          Delta-T {sprayInfo.deltaTCelsius}°C
                        </span>
                      )}
                    </div>

                    {sprayInfo ? (
                      (() => {
                        const h = plainSprayHeadline(sprayInfo.status);
                        return (
                          <>
                            <div className="flex items-center gap-2">
                              {h.tone === 'good' ? (
                                <CheckCircle2 className="w-6 h-6 text-emerald-400 flex-shrink-0" />
                              ) : h.tone === 'warn' ? (
                                <AlertTriangle className="w-6 h-6 text-amber-400 flex-shrink-0" />
                              ) : (
                                <XCircle className="w-6 h-6 text-rose-400 flex-shrink-0" />
                              )}
                              <span
                                className={`text-xl font-bold ${
                                  h.tone === 'good'
                                    ? 'text-emerald-300'
                                    : h.tone === 'warn'
                                    ? 'text-amber-200'
                                    : 'text-rose-200'
                                }`}
                              >
                                {h.title}
                              </span>
                            </div>
                            <p className="text-sm text-slate-300 leading-relaxed">
                              {sprayInfo.recommendation}
                            </p>
                          </>
                        );
                      })()
                    ) : (
                      <p className="text-sm text-slate-400 py-4">
                        {weatherLoading ? 'Checking spray conditions…' : 'Weather needed for spray check.'}
                      </p>
                    )}
                  </section>

                  {/* Card 3: Livestock / Barn Status */}
                  <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between text-sm font-medium text-slate-300">
                      <span className="flex items-center gap-1.5">
                        {isColdSeason ? (
                          <Snowflake className="w-4 h-4 text-sky-400" />
                        ) : (
                          <Beef className="w-4 h-4 text-blue-400" />
                        )}
                        Livestock & Barn
                      </span>
                      {weather && (
                        <span className="text-xs text-slate-400">
                          {isColdSeason && coldStress
                            ? `Wind chill ${coldStress.windChill}°C`
                            : heatStress
                            ? `THI ${heatStress.thi}`
                            : ''}
                        </span>
                      )}
                    </div>

                    {weather && isColdSeason && coldStress ? (
                      <>
                        <div className="text-xl font-bold text-white">{coldStress.label}</div>
                        <p className="text-sm text-slate-300 leading-relaxed">{coldStress.advice}</p>
                      </>
                    ) : weather && heatStress ? (
                      <>
                        <div
                          className={`text-xl font-bold ${
                            heatStress.level === 'COMFORT'
                              ? 'text-emerald-300'
                              : heatStress.level === 'MILD_STRESS'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                          }`}
                        >
                          {heatStress.label}
                        </div>
                        <p className="text-sm text-slate-300 leading-relaxed">
                          {heatStress.barnVentilationAdvice}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate-400 py-4">
                        {weatherLoading ? 'Checking barn comfort…' : 'Weather needed for livestock check.'}
                      </p>
                    )}
                  </section>
                </div>

                {/* Next Good Spray Windows (48h) */}
                <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-base font-bold text-white">
                    <CalendarClock className="w-5 h-5 text-emerald-400" />
                    <span>Best Spray Times — Next 48 Hours</span>
                  </div>
                  {!sprayPlan ? (
                    <p className="text-sm text-slate-400">Checking hourly forecast…</p>
                  ) : sprayPlan.windows.length === 0 ? (
                    <p className="text-sm text-amber-200">
                      No ideal daylight spray windows in the next 48 hours (wind, rain, or temperature out of range).
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {sprayPlan.windows.slice(0, 4).map((w) => (
                        <div
                          key={w.start}
                          className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-sm"
                        >
                          <span className="font-semibold text-emerald-200">
                            {hourLabel(w.start, true)} – {hourLabel(nextHourIso(w.end), false)}
                          </span>
                          <span className="text-xs text-slate-300">
                            {w.hours}h • ΔT {w.deltaTMin}–{w.deltaTMax}°C
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Soil, Rain & 3-Day Forecast */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Soil & Rain Summary */}
                  <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                    <div className="flex items-center gap-2 text-base font-bold text-white">
                      <Thermometer className="w-5 h-5 text-amber-400" />
                      <span>Soil & Rain (Listowel)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-xs text-slate-400">Soil Temp (Seed Depth)</div>
                        <div className="text-2xl font-bold text-amber-300 mt-1">
                          {soil ? `${soil.soilTemp6cm}°C` : '—'}
                        </div>
                        {soil && (
                          <div className="text-xs text-slate-400 mt-0.5">
                            Surface {soil.soilTemp0cm}°C • Deep {soil.soilTemp18cm}°C
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-xs text-slate-400">Topsoil Moisture</div>
                        {soil ? (
                          (() => {
                            const m = describeMoisture(soil.soilMoisture1to3cm);
                            return (
                              <>
                                <div className={`text-2xl font-bold mt-1 ${m.color}`}>
                                  {m.label}
                                </div>
                                <div className="text-xs text-slate-400 mt-0.5">
                                  {soil.soilMoisture1to3cm}% volumetric
                                </div>
                              </>
                            );
                          })()
                        ) : (
                          <div className="text-2xl font-bold text-slate-500 mt-1">—</div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-xs text-slate-400">Rain — Last 7 Days</div>
                        <div className="text-2xl font-bold text-sky-300 mt-1">
                          {rainfall ? `${rainfall.past7Mm} mm` : '—'}
                        </div>
                        {rainfall && (
                          <div className="text-xs text-slate-400 mt-0.5">
                            Next 7 days: ~{rainfall.next7Mm} mm
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-xs text-slate-400">Season Heat Units (CHU)</div>
                        <div className="text-2xl font-bold text-emerald-300 mt-1">
                          {chuData ? chuData.accumulatedChu.toLocaleString() : '—'}
                        </div>
                        {chuData && (
                          <div className="text-xs text-slate-400 mt-0.5">
                            Target 2,850 ({chuData.percentMaturity}%)
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 3-Day Weather Forecast */}
                  <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                    <div className="flex items-center gap-2 text-base font-bold text-white">
                      <Droplets className="w-5 h-5 text-sky-400" />
                      <span>Next 3 Days</span>
                    </div>

                    {weather?.dailyForecast && weather.dailyForecast.length > 0 ? (
                      <div className="space-y-2.5">
                        {weather.dailyForecast.slice(0, 3).map((d, idx) => (
                          <div
                            key={d.date}
                            className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800"
                          >
                            <div>
                              <div className="text-sm font-bold text-white">
                                {idx === 0
                                  ? 'Today'
                                  : new Date(`${d.date}T12:00:00`).toLocaleDateString('en-CA', {
                                      weekday: 'long',
                                      month: 'short',
                                      day: 'numeric',
                                    })}
                              </div>
                              <div className="text-xs text-slate-400">{d.conditionLabel}</div>
                            </div>
                            <div className="text-right">
                              <span className="text-lg font-bold text-white">
                                {Math.round(d.tempMaxC)}°
                              </span>
                              <span className="text-sm text-slate-400 ml-1.5">
                                / {Math.round(d.tempMinC)}°
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-400">Forecast loading…</p>
                    )}

                    <UpdatedStamp at={weather?.updatedAt} />
                  </section>
                </div>

                {/* Daylight & Chore Clock */}
                <DaylightCard />
              </>
            )}

            {/* ==================== TAB 2: PRICES ==================== */}
            {tab === 'prices' && (
              <>
                {/* Ontario Retail Pump Prices & Farm Fuel */}
                <FuelBenchmarksCard usdCadRate={usdCadRate} />

                {/* Brussels Livestock Weekly Market Report */}
                <BrusselsLivestockCard />

                {/* Simple Ontario Cash Price Calculator */}
                <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-base font-bold text-white">
                      Ontario Cash Price Calculator (CAD)
                    </div>
                    {usdCadRate !== null && (
                      <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-medium">
                        1 USD = ${usdCadRate.toFixed(4)} CAD
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-400">
                    Enter your local elevator basis (CAD/bu) to convert live CBOT futures to Ontario cash price.
                  </p>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['corn', 'Corn'],
                        ['soy', 'Soybeans'],
                        ['wheat', 'Wheat'],
                      ] as [GrainCrop, string][]
                    ).map(([crop, label]) => (
                      <button
                        key={crop}
                        onClick={() => setSelectedCrop(crop)}
                        className={`py-2.5 rounded-xl text-sm font-bold border cursor-pointer transition-colors ${
                          selectedCrop === crop
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Your Elevator Basis (CAD/bu)
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        placeholder="e.g. 1.25"
                        value={basisInput[selectedCrop]}
                        onChange={(e) => handleBasisChange(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-base focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Acres</label>
                      <input
                        type="number"
                        value={fieldAcres}
                        onChange={(e) => setFieldAcres(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-base focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Est. Yield (bu/ac)</label>
                      <input
                        type="number"
                        value={fieldYield}
                        onChange={(e) => setFieldYield(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-base focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  {cashPricing ? (
                    <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-emerald-300">Estimated Cash Price</div>
                        <div className="text-2xl font-bold text-white">
                          ${cashPricing.cashCadPerBu.toFixed(2)}{' '}
                          <span className="text-sm font-normal text-slate-300">CAD / bu</span>
                        </div>
                        <div className="text-sm text-slate-300">
                          ${cashPricing.cashCadPerTonne.toFixed(2)} CAD / tonne
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-400">
                          {fieldAcres} ac × {fieldYield} bu/ac
                        </div>
                        <div className="text-2xl font-bold text-emerald-300">
                          ${Math.round(fieldAcres * fieldYield * cashPricing.cashCadPerBu).toLocaleString()} CAD
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400">
                      Type a basis number above (for example <span className="text-white">1.25</span>) to calculate your CAD cash price.
                    </p>
                  )}
                </section>

                {/* Ontario Field Crop News */}
                <CropNewsCard />

                {/* Reference CBOT / CME Futures */}
                <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                  <div className="flex items-center gap-2 text-base font-bold text-white">
                    <Wheat className="w-5 h-5 text-amber-400" />
                    <span>Reference Futures (CBOT / CME — USD)</span>
                  </div>

                  {commodities.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {commodities.map((c) => {
                        const up = c.changePercent >= 0;
                        return (
                          <div
                            key={c.symbol}
                            className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between"
                          >
                            <div>
                              <div className="text-sm font-bold text-white">{c.name}</div>
                              <div className="text-xs text-slate-400">{c.exchange}</div>
                            </div>
                            <div className="text-right">
                              <div className="text-lg font-bold text-white">
                                ${c.price.toFixed(2)}{' '}
                                <span className="text-xs font-normal text-slate-400">{c.unit}</span>
                              </div>
                              <div
                                className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                                  up ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {up ? (
                                  <TrendingUp className="w-3.5 h-3.5" />
                                ) : (
                                  <TrendingDown className="w-3.5 h-3.5" />
                                )}
                                {up ? '+' : ''}
                                {c.changePercent.toFixed(2)}%
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400">
                      Loading live CBOT / CME prices…
                    </p>
                  )}
                </section>
              </>
            )}

            {/* ==================== TAB 3: LOCAL ==================== */}
            {tab === 'local' && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <BurnStatusCard variant="card" />
                  <PowerOutagesCard />
                  <SchoolBusCard />
                  <AirQualityCard />
                </div>

                {/* Landfill, Garbage Day, Hospital & Fire Radio Scanner */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GarbageReminderCard />
                  <TownServicesCard />
                </div>

                {/* North Perth Quick-Call Numbers */}
                <QuickCallCard />

                {/* Community Arenas/Events & Listowel Cyclones Sports */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <CommunityRecCard />
                  <LocalSportsCard />
                </div>

                {/* Local Fire Radio & Perth County / Listowel News */}
                <FireScannerCard />
                <LocalNewsCard />

                {/* Maitland River & Municipal Notices */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center gap-2 text-base font-bold text-white">
                      <Waves className="w-5 h-5 text-sky-400" />
                      <span>Maitland River Levels</span>
                    </div>
                    <MvcaNoticeBlock />
                    <div className="space-y-2">
                      {riverGauges.length > 0 ? (
                        riverGauges.map((g) => (
                          <div
                            key={g.stationId}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                          >
                            <span className="text-slate-200 truncate pr-2">
                              {g.stationName
                                .replace('Middle Maitland River', 'Mid-Maitland')
                                .replace('Maitland River', 'Maitland')}
                            </span>
                            <span className="font-bold text-white whitespace-nowrap">
                              {g.waterLevelMeters.toFixed(2)} m
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-sm text-slate-400">Loading river gauges…</p>
                      )}
                    </div>
                  </section>

                  <div className="space-y-4">
                    <MunicipalNoticesCard />
                    <button
                      onClick={onOpenRoadsModal}
                      className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/50 text-amber-200 font-semibold text-sm cursor-pointer transition-colors"
                    >
                      <Construction className="w-4 h-4" />
                      <span>Open North Perth Road Closures (Municipal511)</span>
                    </button>
                  </div>
                </div>

                {/* Nearest Highway Cameras */}
                {nearestCameras.length > 0 && (
                  <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center gap-2 text-base font-bold text-white">
                      <Camera className="w-5 h-5 text-sky-400" />
                      <span>Nearest Highway Cameras</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {nearestCameras.map((cam) => (
                        <div
                          key={cam.id}
                          className="rounded-xl overflow-hidden bg-slate-950 border border-slate-800"
                        >
                          <img
                            src={cam.imageUrl}
                            alt={cam.name}
                            loading="lazy"
                            className="w-full h-36 object-cover bg-slate-900"
                          />
                          <div className="p-2.5">
                            <div className="text-sm font-semibold text-white truncate">
                              {cam.highway}
                            </div>
                            <div className="text-xs text-slate-400 truncate">{cam.name}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Local Elevators & Feed Mills */}
                <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-base font-bold text-white">
                    <Building2 className="w-5 h-5 text-emerald-400" />
                    <span>Local Elevators, Feed Mills & Auction</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {NORTH_PERTH_AGRI_HUBS.map((hub) => (
                      <div
                        key={hub.id}
                        className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1"
                      >
                        <div className="text-sm font-bold text-white">{hub.name}</div>
                        <div className="text-xs text-emerald-400 font-medium">{hub.town}</div>
                        <p className="text-xs text-slate-400 leading-relaxed">{hub.description}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        </main>
      )}
    </div>
  );
};
