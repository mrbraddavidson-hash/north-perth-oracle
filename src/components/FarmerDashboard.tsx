import React, { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import {
  Activity,
  Sprout,
  CloudSun,
  Wind,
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
  SlidersHorizontal,
  GripVertical,
  ArrowUp,
  ArrowDown,
  EyeOff,
  RotateCcw,
  Plus,
  Columns2,
  Maximize2,
  Check,
  Newspaper,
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
import {
  BlockId,
  BLOCK_BY_ID,
  DashboardLayout,
  FarmerTab,
  TAB_LABELS,
  TAB_ORDER,
  getDefaultLayout,
  hideBlock,
  loadLayout,
  moveBlockToTab,
  moveBlockWithinTab,
  restoreBlock,
  saveLayout,
  toggleBlockSpan,
} from '../services/dashboardLayout';
import { usePolled } from '../hooks/usePolled';
import {
  UnifiedOutagesCard,
  UnifiedSchoolBusCard,
  UnifiedBurnBanCard,
  UnifiedAirQualityCard,
  GarbageReminderCard,
  LandfillCard,
  QuickCallCard,
  PublicSkatingCard,
  CommunityNewsletterCard,
  TownOpportunitiesCard,
  CommunityAndMoreCard,
  OntarioFuelCard,
  BrusselsLivestockCard,
  StatusPill,
} from './LocalAppCards';
import {
  LiveLocalClock,
  getWeatherHeroGradient,
  SnowParticles,
  DeltaTGauge,
  SportsScoresTicker,
  LiveScoreGame,
  PricesTabHero,
} from './VisualWidgets';
import { DeepTelemetryPanel } from './DeepTelemetryPanel';
import { Ontario511Card } from './Ontario511Card';
import { PythiaCard } from './PythiaCard';

const NewsPortalView = lazy(() =>
  import('./NewsPortalView').then((m) => ({ default: m.NewsPortalView }))
);

const THEME_STORAGE_KEY = 'np_theme';

interface FarmerDashboardProps {
  weather: WeatherTelemetry | null;
  weatherLoading: boolean;
  riverGauges: RiverGaugeData[];
  cameras: TrafficCamera[];
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenRoadsModal: () => void;
  /** Unified Maps workspace (2D Leaflet, 3D Globe, Listowel 3D Town, Layers & Intel drawers). */
  mapsSlot?: React.ReactNode;
  /** Start directly on 'maps' when a shared #view= URL hash is opened. */
  initialView?: 'dashboard' | 'news' | 'maps';
  /** Notify parent when entering/leaving Maps so Town 3D live sync fires immediately. */
  onMapsActiveChange?: (active: boolean) => void;
  /** Unused legacy props kept optional for App.tsx compatibility. */
  radarLayers?: ActiveLayers;
  radarOpacity?: number;
  radarLayersOpen?: boolean;
  onToggleRadarLayers?: () => void;
  radarLayersPanel?: React.ReactNode;
  radar3DSlot?: (onBackTo2D: () => void) => React.ReactNode;
}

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

const NAV_ITEMS: {
  key: FarmerTab | 'maps';
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  dividerBefore?: boolean;
}[] = [
  { key: 'today', label: 'Today', icon: CloudSun },
  { key: 'news', label: 'News', icon: Newspaper },
  { key: 'markets', label: 'Markets', icon: Wheat },
  { key: 'telemetry', label: 'Telemetry', mobileLabel: 'Sensors', icon: Activity },
  { key: 'local', label: 'Local', icon: MapPin },
  { key: 'maps', label: 'Maps', icon: Globe, dividerBefore: true },
];

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  weather,
  weatherLoading,
  riverGauges,
  cameras,
  isRefreshing,
  onRefresh,
  onOpenRoadsModal,
  mapsSlot,
  initialView = 'dashboard',
  onMapsActiveChange,
}) => {
  const [activeTab, setActiveTab] = useState<FarmerTab>(initialView === 'news' ? 'news' : 'today');
  const [showMaps, setShowMaps] = useState<boolean>(initialView === 'maps');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [editMode, setEditMode] = useState<boolean>(false);
  const [layout, setLayout] = useState<DashboardLayout>(() => loadLayout());
  const [dragId, setDragId] = useState<BlockId | null>(null);
  const [dragOverId, setDragOverId] = useState<BlockId | null>(null);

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

  useEffect(() => {
    onMapsActiveChange?.(showMaps);
  }, [showMaps, onMapsActiveChange]);

  const { data: sprayPlan } = usePolled(fetchSprayPlan, 60 * 60 * 1000);
  const { data: rainfall } = usePolled(fetchRainfall, 60 * 60 * 1000);
  const { data: ecccAlerts } = usePolled(fetchEcccAlerts, 15 * 60 * 1000);
  const { data: liveScoresData } = usePolled<{ games: LiveScoreGame[] }>(
    () =>
      fetch('/api/live-scores')
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .catch(() => ({ games: [] })),
    60 * 1000
  );
  const liveScoreGames = liveScoresData?.games ?? [];

  const updateLayout = (next: DashboardLayout) => {
    setLayout(next);
    saveLayout(next);
  };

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

  const tabBlocks = layout.tabs[activeTab];
  const visibleNavItems = NAV_ITEMS.filter((item) => item.key !== 'maps' || Boolean(mapsSlot));

  const handleSelectNav = (key: FarmerTab | 'maps') => {
    if (key === 'maps') {
      setEditMode(false);
      setShowMaps(true);
    } else {
      setShowMaps(false);
      setActiveTab(key);
    }
  };

  const renderBlock = (id: BlockId): React.ReactNode => {
    switch (id) {
      case 'weather-hero': {
        const heroStyle = getWeatherHeroGradient(weather);
        return (
          <section className="np-card overflow-hidden">
            <div
              className="relative p-5 sm:p-6 text-white overflow-hidden"
              style={{ background: heroStyle.gradient }}
            >
              {heroStyle.showSnow && <SnowParticles />}
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-white/75">
                    <span>Listowel Weather Now</span>
                    <div className="flex items-center gap-3 normal-case tracking-normal">
                      <button
                        onClick={onOpenRoadsModal}
                        className="font-bold text-white/90 hover:text-white underline cursor-pointer"
                      >
                        Road Closures
                      </button>
                      {mapsSlot && (
                        <button
                          onClick={() => handleSelectNav('maps')}
                          className="font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                        >
                          Live Radar &amp; 3D Maps →
                        </button>
                      )}
                    </div>
                  </div>
                  {weather ? (
                    <div className="flex items-baseline gap-3">
                      <span className="text-5xl sm:text-6xl font-extrabold tracking-tight drop-shadow-xs">
                        {Math.round(weather.temperatureC)}°
                      </span>
                      <div>
                        <div className="text-lg font-bold">{weather.conditionLabel}</div>
                        <div className="text-xs text-white/80">
                          Feels {Math.round(weather.apparentTempC)}°C
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-white/80 py-3">
                      {weatherLoading ? 'Loading local weather…' : 'Weather feed unavailable right now.'}
                    </p>
                  )}
                </div>

                {/* 3-Day Glass Forecast Pills */}
                <div className="lg:col-span-6 grid grid-cols-3 gap-2.5">
                  {weather?.dailyForecast?.slice(0, 3).map((d, idx) => (
                    <div
                      key={d.date}
                      className="rounded-xl p-3 space-y-1 bg-white/10 backdrop-blur-xs border border-white/15"
                    >
                      <div className="text-xs font-bold text-white/85">
                        {idx === 0
                          ? 'Today'
                          : new Date(`${d.date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' })}
                      </div>
                      <div className="text-lg font-extrabold text-white">
                        {Math.round(d.tempMaxC)}°{' '}
                        <span className="text-sm font-medium text-white/65">
                          / {Math.round(d.tempMinC)}°
                        </span>
                      </div>
                      <div className="text-xs truncate text-white/75">{d.conditionLabel}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'ontario-511':
        return <Ontario511Card onOpenRoadsModal={onOpenRoadsModal} />;

      case 'news-portal':
        return (
          <Suspense
            fallback={
              <section className="np-card p-6 text-sm" style={{ color: 'var(--np-muted)' }}>
                Loading North Perth news, sports &amp; notices…
              </section>
            }
          >
            <NewsPortalView onOpenRoadsModal={onOpenRoadsModal} />
          </Suspense>
        );

      case 'prices-markets':
        return <PricesTabHero usdCadRate={usdCadRate} commodities={commodities} />;

      case 'fuel':
        return <OntarioFuelCard usdCadRate={usdCadRate} />;

      case 'grain-calc':
        return (
          <section className="np-card p-5 space-y-4 h-full">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">Ontario Cash Grain Calculator (CAD)</h3>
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
                Enter your local basis above (e.g. <strong>1.25</strong>) to calculate CAD cash price from live CBOT futures.
              </p>
            )}
          </section>
        );

      case 'livestock-report':
        return <BrusselsLivestockCard />;

      case 'pythia':
        return <PythiaCard />;

      case 'telemetry-console':
        return (
          <DeepTelemetryPanel
            weather={weather}
            soil={soil}
            riverGauges={riverGauges}
            rainfall={rainfall}
            chuData={chuData}
          />
        );

      case 'spraying':
        return (
          <section className="np-card p-5 space-y-3 h-full">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 flex-1">
                <h2 className="flex items-center gap-2 text-base font-bold">
                  <Wind className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
                  <span>Spraying Conditions</span>
                </h2>
                {sprayInfo ? (
                  (() => {
                    const h = plainSprayHeadline(sprayInfo.status);
                    return (
                      <div className="flex items-center gap-2 pt-1">
                        {h.tone === 'good' ? (
                          <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-accent)' }} />
                        ) : h.tone === 'warn' ? (
                          <AlertTriangle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-amber-ink)' }} />
                        ) : (
                          <XCircle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--np-danger-ink)' }} />
                        )}
                        <span className="text-lg font-bold">{h.title}</span>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                    {weatherLoading ? 'Checking spray conditions…' : 'Weather needed for spray check.'}
                  </p>
                )}
              </div>
              {sprayInfo && <DeltaTGauge deltaT={sprayInfo.deltaTCelsius} />}
            </div>

            {sprayInfo && (
              <p className="text-sm leading-relaxed" style={{ color: 'var(--np-muted)' }}>
                {sprayInfo.recommendation}
              </p>
            )}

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
        );

      case 'livestock':
        return (
          <section className="np-card p-5 space-y-3 h-full">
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
        );

      case 'air-quality':
        return <UnifiedAirQualityCard />;
      case 'outages':
        return <UnifiedOutagesCard />;
      case 'buses':
        return <UnifiedSchoolBusCard />;
      case 'fire-ban':
        return <UnifiedBurnBanCard />;
      case 'garbage':
        return <GarbageReminderCard />;
      case 'landfill':
        return <LandfillCard />;
      case 'cameras':
        return (
          <section className="np-card p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Camera className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
              <span>Local Highway Cameras</span>
            </h3>
            {nearestCameras.length > 0 ? (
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
            ) : (
              <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                Loading local highway cameras…
              </p>
            )}
          </section>
        );
      case 'skating':
        return <PublicSkatingCard />;
      case 'newsletter':
        return <CommunityNewsletterCard />;
      case 'opportunities':
        return <TownOpportunitiesCard />;
      case 'community':
        return <CommunityAndMoreCard />;
      case 'quick-call':
        return <QuickCallCard />;
    }
  };

  return (
    <div className={`np-app ${darkMode ? 'np-dark' : ''} flex flex-col h-[100dvh] w-screen overflow-hidden select-text`}>
      {/* Clean Top Bar */}
      <header
        className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 h-16 border-b flex-shrink-0"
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
              North Perth Oracle
            </h1>
            <p className="text-xs truncate leading-tight" style={{ color: 'var(--np-muted)' }}>
              Listowel • Atwood • Monkton
            </p>
          </div>
        </div>

        {/* Desktop 6-Tab Segmented Switcher: Today | News | Markets | Telemetry | Local || Maps */}
        <nav
          className="hidden md:flex items-center gap-1 p-1 rounded-xl border"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = item.key === 'maps' ? showMaps : !showMaps && activeTab === item.key;
            return (
              <React.Fragment key={item.key}>
                {item.dividerBefore && (
                  <span
                    className="h-5 w-px mx-0.5 flex-shrink-0"
                    style={{ backgroundColor: 'var(--np-border)' }}
                    aria-hidden="true"
                  />
                )}
                <button
                  onClick={() => handleSelectNav(item.key)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer transition-all whitespace-nowrap"
                  style={
                    active
                      ? { backgroundColor: 'var(--np-surface)', color: 'var(--np-accent)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
                      : { color: 'var(--np-muted)' }
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          <LiveLocalClock />

          {!showMaps && (
            <button
              onClick={() => setEditMode((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold cursor-pointer transition-opacity hover:opacity-85"
              style={
                editMode
                  ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                  : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
              }
              title="Rearrange, move between tabs, resize, or hide blocks"
            >
              {editMode ? <Check className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
              <span>{editMode ? 'Done' : 'Arrange'}</span>
            </button>
          )}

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
        </div>
      </header>

      {/* Live Sports Scores Scroller — shown on the News tab only for zero duplication */}
      {!showMaps && activeTab === 'news' && <SportsScoresTicker games={liveScoreGames} />}

      {/* Customize Banner when Arrange Mode is active */}
      {!showMaps && editMode && (
        <div
          className="px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm flex-shrink-0"
          style={{
            backgroundColor: 'var(--np-accent-soft)',
            borderColor: 'var(--np-accent-border)',
            color: 'var(--np-accent-ink)',
          }}
        >
          <span className="font-medium">
            Drag blocks to reorder, move any block to another tab, toggle Half / Full width, or hide blocks you don&apos;t need. Saved automatically.
          </span>
          <button
            onClick={() => updateLayout(getDefaultLayout())}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: 'var(--np-surface)',
              borderColor: 'var(--np-accent-border)',
              color: 'var(--np-ink)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      {showMaps && mapsSlot ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-14 md:pb-0">
          {mapsSlot}
        </div>
      ) : (
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-24 md:pb-12">
            {/* Active Environment Canada Weather Alert Banner (pinned on Today when active) */}
            {activeTab === 'today' &&
              ((ecccAlerts && ecccAlerts.length > 0) ||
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

            {/* Empty tab notice */}
            {tabBlocks.length === 0 && (
              <div className="np-card p-8 text-center space-y-2">
                <p className="text-base font-semibold">No blocks on &ldquo;{TAB_LABELS[activeTab]}&rdquo; yet.</p>
                <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                  Tap <strong>Arrange</strong> to move blocks here from another tab or restore hidden blocks.
                </p>
              </div>
            )}

            {/* Dynamic Repositionable 2-Column Block Grid */}
            <div key={activeTab} className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch np-animate-in">
              {tabBlocks.map((blockId, idx) => {
                const span = layout.spans[blockId] ?? 'full';
                const meta = BLOCK_BY_ID[blockId];
                if (!meta) return null;
                const isOver = dragOverId === blockId && dragId !== blockId;

                return (
                  <div
                    key={blockId}
                    id={`np-block-${blockId}`}
                    draggable={editMode}
                    onDragStart={() => editMode && setDragId(blockId)}
                    onDragOver={(e) => {
                      if (!editMode) return;
                      e.preventDefault();
                      if (dragOverId !== blockId) setDragOverId(blockId);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === blockId) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      if (!editMode || !dragId) return;
                      e.preventDefault();
                      updateLayout(moveBlockWithinTab(layout, activeTab, dragId, idx));
                      setDragId(null);
                      setDragOverId(null);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDragOverId(null);
                    }}
                    className={`${span === 'full' ? 'md:col-span-2' : ''} scroll-mt-4 flex flex-col transition-all`}
                    style={
                      editMode
                        ? {
                            outline: isOver ? '2px solid var(--np-accent)' : '2px dashed var(--np-border)',
                            outlineOffset: '3px',
                            borderRadius: '18px',
                            opacity: dragId === blockId ? 0.55 : 1,
                          }
                        : undefined
                    }
                  >
                    {editMode && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 mb-1.5 rounded-xl border text-xs"
                        style={{
                          backgroundColor: 'var(--np-surface)',
                          borderColor: 'var(--np-border)',
                        }}
                      >
                        <div className="flex items-center gap-1.5 font-bold cursor-grab active:cursor-grabbing">
                          <GripVertical className="w-4 h-4" style={{ color: 'var(--np-muted)' }} />
                          <span>{meta.title}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            onClick={() => updateLayout(moveBlockWithinTab(layout, activeTab, blockId, idx - 1))}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg border cursor-pointer disabled:opacity-35"
                            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                            title="Move up"
                            aria-label={`Move ${meta.title} up`}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => updateLayout(moveBlockWithinTab(layout, activeTab, blockId, idx + 1))}
                            disabled={idx === tabBlocks.length - 1}
                            className="p-1.5 rounded-lg border cursor-pointer disabled:opacity-35"
                            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                            title="Move down"
                            aria-label={`Move ${meta.title} down`}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          <select
                            value={activeTab}
                            onChange={(e) =>
                              updateLayout(moveBlockToTab(layout, blockId, activeTab, e.target.value as FarmerTab))
                            }
                            className="px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--np-surface-2)',
                              borderColor: 'var(--np-border)',
                              color: 'var(--np-ink)',
                            }}
                            aria-label={`Move ${meta.title} to tab`}
                          >
                            {TAB_ORDER.map((t) => (
                              <option key={t} value={t}>
                                Tab: {TAB_LABELS[t]}
                              </option>
                            ))}
                          </select>

                          <button
                            onClick={() => updateLayout(toggleBlockSpan(layout, blockId))}
                            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                            title="Toggle Half / Full width"
                          >
                            {span === 'full' ? <Columns2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                            <span>{span === 'full' ? 'Half' : 'Full'}</span>
                          </button>

                          <button
                            onClick={() => updateLayout(hideBlock(layout, activeTab, blockId))}
                            className="p-1.5 rounded-lg border cursor-pointer"
                            style={{
                              backgroundColor: 'var(--np-danger-soft)',
                              borderColor: 'var(--np-danger-border)',
                              color: 'var(--np-danger-ink)',
                            }}
                            title="Hide block"
                            aria-label={`Hide ${meta.title}`}
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex-1">{renderBlock(blockId)}</div>
                  </div>
                );
              })}
            </div>

            {/* Hidden Blocks Restore Tray (visible in Arrange mode) */}
            {editMode && layout.hidden.length > 0 && (
              <section className="np-card p-5 space-y-3">
                <h3 className="text-sm font-bold">
                  Hidden Blocks — click to add to &ldquo;{TAB_LABELS[activeTab]}&rdquo;
                </h3>
                <div className="flex flex-wrap gap-2">
                  {layout.hidden.map((id) => (
                    <button
                      key={id}
                      onClick={() => updateLayout(restoreBlock(layout, id, activeTab))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--np-surface-2)',
                        borderColor: 'var(--np-border)',
                        color: 'var(--np-ink)',
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
                      <span>{BLOCK_BY_ID[id]?.title ?? id}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 z-30 grid ${mapsSlot ? 'grid-cols-6' : 'grid-cols-5'} border-t`}
        style={{
          backgroundColor: 'var(--np-surface)',
          borderColor: 'var(--np-border)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = item.key === 'maps' ? showMaps : !showMaps && activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => handleSelectNav(item.key)}
              className="flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] sm:text-[11px] font-semibold cursor-pointer transition-colors"
              style={{ color: active ? 'var(--np-accent)' : 'var(--np-muted)' }}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">{item.mobileLabel ?? item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
