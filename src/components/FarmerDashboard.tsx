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
  Camera,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  TrendingDown,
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
  SoilTelemetry,
  CommodityFuture,
  ChuSeasonSummary,
} from '../services/agri';
import { usePolled } from '../hooks/usePolled';
import {
  HomeStatusChips,
  DaylightCard,
  UnifiedOutagesCard,
  UnifiedSchoolBusCard,
  UnifiedBurnBanCard,
  UnifiedAirQualityCard,
  GarbageReminderCard,
  LandfillCard,
  UnifiedRiverCard,
  UnifiedMunicipalCard,
  QuickCallCard,
  LocalNewsCard,
  LocalSportsCard,
  CommunityAndMoreCard,
  OntarioFuelCard,
  BrusselsLivestockCard,
  UnifiedCropNewsCard,
  StatusPill,
} from './LocalAppCards';

const MapView = lazy(() => import('./Map').then((m) => ({ default: m.MapView })));

type FarmerTab = 'today' | 'local' | 'radar' | 'prices';

const THEME_STORAGE_KEY = 'np_theme';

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

function describeMoisture(pct: number): { label: string; tone: 'good' | 'warn' | 'sky' } {
  if (pct < 15) return { label: 'Dry', tone: 'warn' };
  if (pct <= 30) return { label: 'Good', tone: 'good' };
  return { label: 'Wet', tone: 'sky' };
}

function plainSprayHeadline(status: string): { title: string; tone: 'good' | 'warn' | 'danger' } {
  switch (status) {
    case 'OPTIMAL':
      return { title: 'Good to Spray', tone: 'good' };
    case 'DRIFT_RISK':
      return { title: 'Hold — Too Windy', tone: 'danger' };
    case 'INVERSION_RISK':
      return { title: 'Hold — Air Too Calm', tone: 'danger' };
    case 'UNSUITABLE_EVAPORATION':
      return { title: 'Hold — Too Dry / Hot', tone: 'danger' };
    case 'CAUTION_HIGH':
      return { title: 'Caution — Coarse Nozzles', tone: 'warn' };
    default:
      return { title: 'Marginal — Damp / Cool', tone: 'warn' };
  }
}

const TABS: { id: FarmerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', icon: CloudSun },
  { id: 'local', label: 'Local', icon: MapPin },
  { id: 'radar', label: 'Radar', icon: CloudRain },
  { id: 'prices', label: 'Prices', icon: Wheat },
];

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
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [showFutures, setShowFutures] = useState(false);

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

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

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
    const kmFromListowel = (c: TrafficCamera) => {
      if (typeof c.distanceKm === 'number') return c.distanceKm;
      return Math.hypot((c.latitude - 43.7317) * 111, (c.longitude - -80.9525) * 80);
    };
    return [...cameras]
      .filter((c) => kmFromListowel(c) <= 40)
      .sort((a, b) => kmFromListowel(a) - kmFromListowel(b))
      .slice(0, 6);
  }, [cameras]);

  const handleBasisChange = (val: string) => {
    setBasisInput((prev) => ({ ...prev, [selectedCrop]: val }));
    const num = val.trim() === '' ? null : Number(val);
    if (num === null || Number.isFinite(num)) saveBasis(selectedCrop, num);
  };

  return (
    <div className={`np-app ${darkMode ? 'np-dark' : ''} flex flex-col h-[100dvh] w-screen overflow-hidden select-text`}>
      {/* Clean Top Bar (Desktop Nav integrated right inside header) */}
      <header
        className="flex items-center justify-between gap-3 px-4 sm:px-6 h-16 border-b flex-shrink-0"
        style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="flex items-center justify-center w-9 h-9 rounded-xl flex-shrink-0"
            style={{ backgroundColor: 'var(--np-accent)', color: '#ffffff' }}
          >
            <Sprout className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight truncate leading-tight">
              North Perth
            </h1>
            <p className="text-xs truncate leading-tight" style={{ color: 'var(--np-muted)' }}>
              Listowel • Atwood • Monkton
            </p>
          </div>
        </div>

        {/* Desktop Segmented Navigation */}
        <nav
          className="hidden md:flex items-center gap-1 p-1 rounded-xl border"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer transition-all"
                style={
                  active
                    ? { backgroundColor: 'var(--np-surface)', color: 'var(--np-accent)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
                    : { color: 'var(--np-muted)' }
                }
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-lg border cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            title="Refresh live data"
            aria-label="Refresh live data"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border cursor-pointer transition-opacity hover:opacity-80"
            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            title={darkMode ? 'Switch to Daylight theme' : 'Switch to Dark theme'}
            aria-label={darkMode ? 'Switch to Daylight theme' : 'Switch to Dark theme'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onOpenAdvancedMap}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
            title="Open Advanced 3D Globe & Tactical Map"
          >
            <Globe className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span className="hidden sm:inline">3D Map</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {tab === 'radar' ? (
        <div className="flex-1 relative flex flex-col overflow-hidden pb-16 md:pb-0">
          <div
            className="px-4 py-2 border-b flex items-center justify-between text-xs sm:text-sm"
            style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
          >
            <span>Live Exeter Doppler Radar • Tap Play below to animate</span>
            <button
              onClick={onOpenAdvancedMap}
              className="font-semibold cursor-pointer whitespace-nowrap ml-2 hover:underline"
              style={{ color: 'var(--np-accent)' }}
            >
              Full 3D Map →
            </button>
          </div>
          <div className="flex-1 relative">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--np-muted)' }}>
                  Loading live radar…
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
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-24 md:pb-12">
            {/* ==================== TAB 1: TODAY ==================== */}
            {tab === 'today' && (
              <>
                {/* Active Environment Canada Weather Alert Banner */}
                {((ecccAlerts && ecccAlerts.length > 0) ||
                  localAlerts.some((a) => a.severity === 'CRITICAL')) && (
                  <div
                    className="p-4 rounded-2xl border space-y-1"
                    style={{
                      backgroundColor: 'var(--np-danger-soft)',
                      borderColor: 'var(--np-danger-border)',
                      color: 'var(--np-danger-ink)',
                    }}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
                      <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                      <span>Active Weather Alert — Perth County</span>
                    </div>
                    {ecccAlerts?.map((a, idx) => (
                      <div key={idx} className="text-sm">
                        <a href={a.link} target="_blank" rel="noopener noreferrer" className="underline font-semibold">
                          {a.title}
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {/* Hero Weather + 3-Day Strip + Local Status Chips */}
                <section className="np-card p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                    {/* Left: Current Weather */}
                    <div className="lg:col-span-5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--np-muted)' }}>
                        <span>Listowel Weather Now</span>
                        <button
                          onClick={() => setTab('radar')}
                          className="normal-case tracking-normal font-semibold cursor-pointer hover:underline"
                          style={{ color: 'var(--np-accent)' }}
                        >
                          Live Radar →
                        </button>
                      </div>
                      {weather ? (
                        <>
                          <div className="flex items-baseline gap-3">
                            <span className="text-5xl font-extrabold tracking-tight">
                              {Math.round(weather.temperatureC)}°
                            </span>
                            <div>
                              <div className="text-base font-bold">{weather.conditionLabel}</div>
                              <div className="text-xs" style={{ color: 'var(--np-muted)' }}>
                                Wind {weather.windSpeedKmh} km/h
                                {weather.windGustsKmh > weather.windSpeedKmh + 5 ? ` (gusts ${weather.windGustsKmh})` : ''}
                                {' • '}Humidity {weather.humidityPercent}%
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        <p className="text-sm py-3" style={{ color: 'var(--np-muted)' }}>
                          {weatherLoading ? 'Loading local weather…' : 'Weather feed unavailable right now.'}
                        </p>
                      )}
                    </div>

                    {/* Right: Compact 3-Day Forecast */}
                    <div className="lg:col-span-7 grid grid-cols-3 gap-2.5">
                      {weather?.dailyForecast?.slice(0, 3).map((d, idx) => (
                        <div key={d.date} className="np-well p-3 space-y-1">
                          <div className="text-xs font-bold">
                            {idx === 0
                              ? 'Today'
                              : new Date(`${d.date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' })}
                          </div>
                          <div className="text-lg font-extrabold">
                            {Math.round(d.tempMaxC)}°{' '}
                            <span className="text-sm font-medium" style={{ color: 'var(--np-muted)' }}>
                              / {Math.round(d.tempMinC)}°
                            </span>
                          </div>
                          <div className="text-xs truncate" style={{ color: 'var(--np-muted)' }}>
                            {d.conditionLabel}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Live Local Town Status Bar */}
                  <div className="pt-4 border-t" style={{ borderColor: 'var(--np-border)' }}>
                    <HomeStatusChips
                      onJumpToLocal={() => setTab('local')}
                      onOpenRoadsModal={onOpenRoadsModal}
                    />
                  </div>
                </section>

                {/* 2-Column Farm Action Row: Spraying + Livestock */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Spraying Right Now + Next 48h Window */}
                  <section className="np-card p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-base font-bold">
                        <Wind className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                        <span>Spraying Conditions</span>
                      </h2>
                      {sprayInfo && (
                        <StatusPill tone={plainSprayHeadline(sprayInfo.status).tone}>
                          Delta-T {sprayInfo.deltaTCelsius}°C
                        </StatusPill>
                      )}
                    </div>

                    {sprayInfo ? (
                      (() => {
                        const h = plainSprayHeadline(sprayInfo.status);
                        return (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              {h.tone === 'good' ? (
                                <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
                              ) : h.tone === 'warn' ? (
                                <AlertTriangle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-amber-ink)' }} />
                              ) : (
                                <XCircle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-danger-ink)' }} />
                              )}
                              <span className="text-lg font-bold">{h.title}</span>
                            </div>
                            <p className="text-sm leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                              {sprayInfo.recommendation}
                            </p>
                          </div>
                        );
                      })()
                    ) : (
                      <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                        {weatherLoading ? 'Checking spray conditions…' : 'Weather needed for spray check.'}
                      </p>
                    )}

                    {/* Inline Next 48h Windows */}
                    <div className="pt-3 border-t space-y-1.5" style={{ borderColor: 'var(--np-border)' }}>
                      <div className="text-xs font-semibold" style={{ color: 'var(--np-muted)' }}>
                        Next 48 Hours — Best Daylight Windows
                      </div>
                      {!sprayPlan ? (
                        <p className="text-xs" style={{ color: 'var(--np-muted)' }}>Checking hourly forecast…</p>
                      ) : sprayPlan.windows.length === 0 ? (
                        <p className="text-xs font-medium" style={{ color: 'var(--np-amber-ink)' }}>
                          No ideal daylight windows in the next 48 hours.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {sprayPlan.windows.slice(0, 3).map((w) => (
                            <StatusPill key={w.start} tone="good">
                              {hourLabel(w.start, true)}–{hourLabel(nextHourIso(w.end), false)}
                            </StatusPill>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Livestock & Barn Comfort */}
                  <section className="np-card p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-base font-bold">
                        {isColdSeason ? (
                          <Snowflake className="w-4 h-4" style={{ color: 'var(--np-sky-ink)' }} />
                        ) : (
                          <Beef className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                        )}
                        <span>Livestock &amp; Barn</span>
                      </h2>
                      {weather && (
                        <StatusPill tone={isColdSeason ? 'sky' : heatStress?.level === 'COMFORT' ? 'good' : 'warn'}>
                          {isColdSeason && coldStress
                            ? `Wind chill ${coldStress.windChill}°C`
                            : heatStress
                            ? `THI ${heatStress.thi}`
                            : ''}
                        </StatusPill>
                      )}
                    </div>

                    {weather && isColdSeason && coldStress ? (
                      <div className="space-y-1.5">
                        <div className="text-lg font-bold">{coldStress.label}</div>
                        <p className="text-sm leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                          {coldStress.advice}
                        </p>
                      </div>
                    ) : weather && heatStress ? (
                      <div className="space-y-1.5">
                        <div className="text-lg font-bold">{heatStress.label}</div>
                        <p className="text-sm leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                          {heatStress.barnVentilationAdvice}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                        {weatherLoading ? 'Checking barn conditions…' : 'Weather needed for livestock check.'}
                      </p>
                    )}
                  </section>
                </div>

                {/* Bottom Row: Soil & Rain + Daylight */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="np-card p-5 space-y-3">
                    <h3 className="flex items-center gap-2 text-base font-bold">
                      <Thermometer className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
                      <span>Soil &amp; Rain (Listowel)</span>
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="np-well p-3">
                        <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Soil (Seed Depth 6cm)</div>
                        <div className="text-xl font-extrabold mt-0.5">{soil ? `${soil.soilTemp6cm}°C` : '—'}</div>
                      </div>
                      <div className="np-well p-3">
                        <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Topsoil Moisture</div>
                        <div className="text-xl font-extrabold mt-0.5">
                          {soil ? describeMoisture(soil.soilMoisture1to3cm).label : '—'}
                          {soil && (
                            <span className="text-xs font-medium ml-1" style={{ color: 'var(--np-muted)' }}>
                              ({soil.soilMoisture1to3cm}%)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="np-well p-3">
                        <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Rain (Last 7 Days)</div>
                        <div className="text-xl font-extrabold mt-0.5">
                          {rainfall ? `${rainfall.past7Mm} mm` : '—'}
                        </div>
                      </div>
                      <div className="np-well p-3">
                        <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Season CHU</div>
                        <div className="text-xl font-extrabold mt-0.5">
                          {chuData ? chuData.accumulatedChu.toLocaleString() : '—'}
                        </div>
                      </div>
                    </div>
                  </section>

                  <DaylightCard />
                </div>
              </>
            )}

            {/* ==================== TAB 2: LOCAL ==================== */}
            {tab === 'local' && (
              <>
                {/* Section 1: Live Town Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <UnifiedOutagesCard />
                  <UnifiedSchoolBusCard />
                  <UnifiedBurnBanCard />
                  <UnifiedAirQualityCard />
                </div>

                {/* Section 2: Weekly Services & Water/Roads */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GarbageReminderCard />
                  <LandfillCard />
                  <UnifiedRiverCard riverGauges={riverGauges} />
                  <UnifiedMunicipalCard onOpenRoadsModal={onOpenRoadsModal} />
                </div>

                {/* Section 3: Quick-Call Directory */}
                <QuickCallCard />

                {/* Section 4: Local Highway Cameras (<= 40 km) */}
                {nearestCameras.length > 0 && (
                  <section className="np-card p-5 space-y-3">
                    <h3 className="flex items-center gap-2 text-base font-bold">
                      <Camera className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                      <span>Local Highway Cameras</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {nearestCameras.map((cam) => (
                        <div key={cam.id} className="np-well overflow-hidden">
                          <img
                            src={cam.imageUrl}
                            alt={cam.name}
                            loading="lazy"
                            className="w-full h-36 object-cover bg-black/10"
                          />
                          <div className="p-2.5">
                            <div className="text-sm font-bold truncate">{cam.highway}</div>
                            <div className="text-xs truncate" style={{ color: 'var(--np-muted)' }}>
                              {cam.name}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Section 5: News & Cyclones Sports */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <LocalNewsCard />
                  <LocalSportsCard />
                </div>

                {/* Section 6: Arenas, Radio & Collapsible Ag Directory */}
                <CommunityAndMoreCard />
              </>
            )}

            {/* ==================== TAB 4: PRICES ==================== */}
            {tab === 'prices' && (
              <>
                <OntarioFuelCard usdCadRate={usdCadRate} />

                <BrusselsLivestockCard />

                {/* Ontario Cash Grain Calculator */}
                <section className="np-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold">Ontario Cash Grain Calculator (CAD)</h3>
                    {usdCadRate !== null && (
                      <StatusPill tone="good">1 USD = ${usdCadRate.toFixed(4)} CAD</StatusPill>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['corn', 'Corn'],
                        ['soy', 'Soybeans'],
                        ['wheat', 'Wheat'],
                      ] as [GrainCrop, string][]
                    ).map(([crop, label]) => {
                      const active = selectedCrop === crop;
                      return (
                        <button
                          key={crop}
                          onClick={() => setSelectedCrop(crop)}
                          className="py-2.5 rounded-xl text-sm font-bold border cursor-pointer transition-colors"
                          style={
                            active
                              ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                              : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1" style={{ color: 'var(--np-muted)' }}>
                        Elevator Basis (CAD/bu)
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        placeholder="e.g. 1.25"
                        value={basisInput[selectedCrop]}
                        onChange={(e) => handleBasisChange(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border text-base focus:outline-none"
                        style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1" style={{ color: 'var(--np-muted)' }}>
                        Acres
                      </label>
                      <input
                        type="number"
                        value={fieldAcres}
                        onChange={(e) => setFieldAcres(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2.5 rounded-xl border text-base focus:outline-none"
                        style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1" style={{ color: 'var(--np-muted)' }}>
                        Est. Yield (bu/ac)
                      </label>
                      <input
                        type="number"
                        value={fieldYield}
                        onChange={(e) => setFieldYield(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2.5 rounded-xl border text-base focus:outline-none"
                        style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
                      />
                    </div>
                  </div>

                  {cashPricing ? (
                    <div
                      className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4"
                      style={{
                        backgroundColor: 'var(--np-accent-soft)',
                        borderColor: 'var(--np-accent-border)',
                      }}
                    >
                      <div>
                        <div className="text-xs font-semibold" style={{ color: 'var(--np-accent-ink)' }}>
                          Estimated Cash Price
                        </div>
                        <div className="text-2xl font-extrabold">
                          ${cashPricing.cashCadPerBu.toFixed(2)}{' '}
                          <span className="text-sm font-medium" style={{ color: 'var(--np-muted)' }}>CAD / bu</span>
                        </div>
                        <div className="text-sm" style={{ color: 'var(--np-muted)' }}>
                          ${cashPricing.cashCadPerTonne.toFixed(2)} CAD / tonne
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs" style={{ color: 'var(--np-muted)' }}>
                          {fieldAcres} ac × {fieldYield} bu/ac
                        </div>
                        <div className="text-2xl font-extrabold" style={{ color: 'var(--np-accent-ink)' }}>
                          ${Math.round(fieldAcres * fieldYield * cashPricing.cashCadPerBu).toLocaleString()} CAD
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                      Enter your local basis above (e.g. <strong>1.25</strong>) to calculate CAD cash price.
                    </p>
                  )}

                  {/* Collapsible Reference US Futures */}
                  {commodities.length > 0 && (
                    <div className="pt-2 border-t" style={{ borderColor: 'var(--np-border)' }}>
                      <button
                        onClick={() => setShowFutures((v) => !v)}
                        className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                        style={{ color: 'var(--np-muted)' }}
                      >
                        <span>Reference CBOT / CME Futures (USD)</span>
                        {showFutures ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {showFutures && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-3">
                          {commodities.map((c) => {
                            const up = c.changePercent >= 0;
                            return (
                              <div key={c.symbol} className="np-well p-3 flex items-center justify-between">
                                <div>
                                  <div className="text-xs font-bold">{c.name}</div>
                                  <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{c.exchange}</div>
                                </div>
                                <div className="text-right">
                                  <div className="text-sm font-bold">${c.price.toFixed(2)}</div>
                                  <div
                                    className="inline-flex items-center gap-0.5 text-xs font-semibold"
                                    style={{ color: up ? 'var(--np-accent-ink)' : 'var(--np-danger-ink)' }}
                                  >
                                    {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                    {up ? '+' : ''}{c.changePercent.toFixed(2)}%
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <UnifiedCropNewsCard />
              </>
            )}
          </div>
        </main>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t"
        style={{
          backgroundColor: 'var(--np-surface)',
          borderColor: 'var(--np-border)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold cursor-pointer transition-colors"
              style={{ color: active ? 'var(--np-accent)' : 'var(--np-muted)' }}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
