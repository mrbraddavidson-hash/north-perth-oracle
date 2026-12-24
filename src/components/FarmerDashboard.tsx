import React, { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import {
  Activity,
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
  PublicSkatingCard,
  CommunityNewsletterCard,
  TownOpportunitiesCard,
  CommunityAndMoreCard,
  OntarioFuelCard,
  BrusselsLivestockCard,
  UnifiedCropNewsCard,
  StatusPill,
} from './LocalAppCards';
import { fetchOntarioRetailFuel } from '../services/local';
import {
  LiveLocalClock,
  getWeatherHeroGradient,
  SnowParticles,
  WindCompass,
  DeltaTGauge,
  LocalLiveTicker,
  PricesLiveTicker,
  SportsScoresTicker,
  LiveScoreGame,
  TodayFreeSkateBanner,
  LocalTabHero,
  PricesTabHero,
  RadarHeroBar,
} from './VisualWidgets';

const MapView = lazy(() => import('./Map').then((m) => ({ default: m.MapView })));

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
  /** Live shared layer state for the 2D Radar view. */
  radarLayers?: ActiveLayers;
  radarOpacity?: number;
  radarLayersOpen?: boolean;
  onToggleRadarLayers?: () => void;
  radarLayersPanel?: React.ReactNode;
  /** Optional 3D Globe viewport shown when clicking "3D GLOBE" inside the 2D Radar map. */
  radar3DSlot?: (onBackTo2D: () => void) => React.ReactNode;
}

const SIMPLE_RADAR_LAYERS: ActiveLayers = {
  towns: true,
  agriHubs: true,
  cams: false,
  radar: true,
  squall: false,
  flights: false,
  military: false,
  river: false,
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

const NewsPortalView = lazy(() =>
  import('./NewsPortalView').then((m) => ({ default: m.NewsPortalView }))
);

const NAV_ORDER: {
  key: string;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  kind: 'tab' | 'news' | 'maps';
  tabId?: FarmerTab;
  dividerBefore?: boolean;
}[] = [
  { key: 'today', label: 'Today', icon: CloudSun, kind: 'tab', tabId: 'today' },
  { key: 'news', label: 'News', icon: Newspaper, kind: 'news' },
  { key: 'maps', label: 'Maps', icon: Globe, kind: 'maps' },
  { key: 'prices', label: 'Prices', icon: Wheat, kind: 'tab', tabId: 'prices', dividerBefore: true },
  { key: 'local', label: 'Local', icon: MapPin, kind: 'tab', tabId: 'local' },
  { key: 'telemetry', label: 'Telemetry', mobileLabel: 'Sensors', icon: Activity, kind: 'tab', tabId: 'telemetry' },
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
  radarLayers,
  radarOpacity = 0.7,
  radarLayersOpen = false,
  onToggleRadarLayers,
  radarLayersPanel,
  radar3DSlot,
}) => {
  const effectiveRadarLayers = radarLayers ?? SIMPLE_RADAR_LAYERS;
  const activeRadarLayersCount = Object.values(effectiveRadarLayers).filter(Boolean).length;
  const [show3DGlobe, setShow3DGlobe] = useState<boolean>(false);
  const [tab, setTab] = useState<FarmerTab>('today');
  const [extraView, setExtraView] = useState<'none' | 'news' | 'maps'>(
    initialView === 'maps' ? 'maps' : initialView === 'news' ? 'news' : 'none'
  );
  const showNews = extraView === 'news';
  const showMaps = extraView === 'maps';
  const setShowNews = (v: boolean) => setExtraView(v ? 'news' : 'none');
  const onOpenAdvancedMap = () => {
    setEditMode(false);
    setExtraView('maps');
  };
  useEffect(() => {
    onMapsActiveChange?.(showMaps);
  }, [showMaps, onMapsActiveChange]);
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
  const { data: retailFuel } = usePolled(fetchOntarioRetailFuel, 6 * 60 * 60 * 1000);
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

  // Render any of the 23 blocks on any of the 4 pages
  const renderBlock = (id: BlockId): React.ReactNode => {
    switch (id) {
      case 'weather-hero': {
        const heroStyle = getWeatherHeroGradient(weather);
        return (
          <section className="np-card overflow-hidden">
            {/* Dynamic Atmospheric Weather Banner */}
            <div
              className="relative p-5 sm:p-6 text-white overflow-hidden"
              style={{ background: heroStyle.gradient }}
            >
              {heroStyle.showSnow && <SnowParticles />}
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-6 space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-white/75">
                    <span>Listowel Weather Now</span>
                    <button
                      onClick={() => setTab('radar')}
                      className="normal-case tracking-normal font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      Live Radar →
                    </button>
                  </div>
                  {weather ? (
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-baseline gap-3">
                        <span className="text-5xl sm:text-6xl font-extrabold tracking-tight drop-shadow-xs">
                          {Math.round(weather.temperatureC)}°
                        </span>
                        <div>
                          <div className="text-lg font-bold">{weather.conditionLabel}</div>
                          <div className="text-xs text-white/80">
                            Feels {Math.round(weather.apparentTempC)}° • Humidity {weather.humidityPercent}%
                            {weather.windGustsKmh > weather.windSpeedKmh + 5 ? ` • Gusts ${weather.windGustsKmh} km/h` : ''}
                          </div>
                        </div>
                      </div>
                      <WindCompass deg={weather.windDirectionDeg} speedKmh={weather.windSpeedKmh} />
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

            {/* Live Local Town Status Bar */}
            <div className="p-4 sm:px-6" style={{ backgroundColor: 'var(--np-surface)' }}>
              <HomeStatusChips
                onJumpToLocal={() => setTab('local')}
                onJumpToSkating={() => {
                  const targetTab = (['today', 'local', 'radar', 'prices'] as FarmerTab[]).find((t) =>
                    layout.tabs[t].includes('skating')
                  ) ?? 'local';
                  setTab(targetTab);
                  setTimeout(() => {
                    document.getElementById('np-block-skating')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 80);
                }}
                onOpenRoadsModal={onOpenRoadsModal}
              />
            </div>
          </section>
        );
      }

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

      case 'soil-rain':
        return (
          <section className="np-card p-5 space-y-3 h-full">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Thermometer className="w-4 h-4" style={{ color: 'var(--np-amber-ink)' }} />
              <span>Soil &amp; Rain (Listowel)</span>
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="np-well p-3 space-y-1">
                <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Soil (Seed Depth 6cm)</div>
                <div className="text-xl font-extrabold">{soil ? `${soil.soilTemp6cm}°C` : '—'}</div>
                {soil && (
                  <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                    Surface {soil.soilTemp0cm}°C • 18cm {soil.soilTemp18cm}°C
                  </div>
                )}
              </div>
              <div className="np-well p-3 space-y-1.5">
                <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Topsoil Moisture</div>
                <div className="text-xl font-extrabold">
                  {soil ? describeMoisture(soil.soilMoisture1to3cm).label : '—'}
                  {soil && (
                    <span className="text-xs font-medium ml-1" style={{ color: 'var(--np-muted)' }}>
                      ({soil.soilMoisture1to3cm}%)
                    </span>
                  )}
                </div>
                {soil && (
                  <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-border)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(100, soil.soilMoisture1to3cm * 2)}%`,
                        background: 'linear-gradient(90deg, #10b981, #0ea5e9)',
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="np-well p-3 space-y-1">
                <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Rain (Last 7 Days)</div>
                <div className="text-xl font-extrabold">{rainfall ? `${rainfall.past7Mm} mm` : '—'}</div>
                {rainfall && (
                  <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
                    Next 7d: ~{rainfall.next7Mm} mm
                  </div>
                )}
              </div>
              <div className="np-well p-3 space-y-1.5">
                <div className="text-xs" style={{ color: 'var(--np-muted)' }}>Season CHU</div>
                <div className="text-xl font-extrabold">
                  {chuData ? chuData.accumulatedChu.toLocaleString() : '—'}
                </div>
                {chuData && (
                  <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--np-border)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(100, chuData.percentMaturity)}%`,
                        background: 'linear-gradient(90deg, #1d5c3a, #f59e0b)',
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </section>
        );

      case 'daylight':
        return <DaylightCard />;
      case 'outages':
        return <UnifiedOutagesCard />;
      case 'buses':
        return <UnifiedSchoolBusCard />;
      case 'fire-ban':
        return <UnifiedBurnBanCard />;
      case 'air-quality':
        return <UnifiedAirQualityCard />;
      case 'garbage':
        return <GarbageReminderCard />;
      case 'landfill':
        return <LandfillCard />;
      case 'river':
        return <UnifiedRiverCard riverGauges={riverGauges} />;
      case 'municipal':
        return <UnifiedMunicipalCard onOpenRoadsModal={onOpenRoadsModal} />;
      case 'quick-call':
        return <QuickCallCard />;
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
      case 'news':
        return <LocalNewsCard />;
      case 'sports':
        return <LocalSportsCard />;
      case 'skating':
        return <PublicSkatingCard />;
      case 'newsletter':
        return <CommunityNewsletterCard />;
      case 'opportunities':
        return <TownOpportunitiesCard />;
      case 'community':
        return <CommunityAndMoreCard />;
      case 'radar-map':
        return (
          <section className="np-card overflow-hidden flex flex-col">
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between text-xs sm:text-sm"
              style={{ borderColor: 'var(--np-border)', color: 'var(--np-muted)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--np-ink)' }}>
                Live Exeter Weather Radar
              </span>
              <div className="flex items-center gap-3">
                {onToggleRadarLayers && (
                  <button
                    onClick={onToggleRadarLayers}
                    className="font-semibold cursor-pointer hover:underline"
                    style={{ color: 'var(--np-accent)' }}
                  >
                    {radarLayersOpen ? 'Hide Layers' : `Layers (${activeRadarLayersCount})`}
                  </button>
                )}
                <button
                  onClick={onOpenAdvancedMap}
                  className="font-semibold cursor-pointer hover:underline"
                  style={{ color: 'var(--np-accent)' }}
                >
                  3D Globe →
                </button>
              </div>
            </div>
            <div className="relative flex h-[420px] sm:h-[500px] w-full overflow-hidden">
              {radarLayersOpen && radarLayersPanel && (
                <div className="hidden lg:flex flex-shrink-0 h-full overflow-y-auto">
                  {radarLayersPanel}
                </div>
              )}
              <div className="relative flex-1 h-full">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--np-muted)' }}>
                    Loading live radar…
                  </div>
                }
              >
                {show3DGlobe && radar3DSlot ? (
                  <div className="relative w-full h-full">
                    {radar3DSlot(() => setShow3DGlobe(false))}
                    <button
                      onClick={() => setShow3DGlobe(false)}
                      className="absolute top-3 left-3 z-30 px-3 py-1.5 rounded-lg border text-xs font-bold shadow-lg cursor-pointer transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--np-surface)',
                        borderColor: 'var(--np-border)',
                        color: 'var(--np-ink)',
                      }}
                    >
                      ← 2D Radar
                    </button>
                  </div>
                ) : (
                  <MapView
                    layers={effectiveRadarLayers}
                    flights={[]}
                    riverGauges={riverGauges}
                    selectedFlight={null}
                    onSelectFlight={() => {}}
                    radarOpacity={radarOpacity}
                    cameras={cameras}
                    onSwitchTo3D={radar3DSlot ? () => setShow3DGlobe(true) : onOpenAdvancedMap}
                  />
                )}
              </Suspense>
              </div>
            </div>
          </section>
        );
      case 'fuel':
        return <OntarioFuelCard usdCadRate={usdCadRate} />;
      case 'livestock-report':
        return <BrusselsLivestockCard />;
      case 'grain-calc':
        return (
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
        );
      case 'crop-news':
        return <UnifiedCropNewsCard />;
    }
  };

  const tabBlocks = layout.tabs[tab];
  const isFullBleedRadar = !editMode && tabBlocks.length === 1 && tabBlocks[0] === 'radar-map';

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

        {/* Desktop Segmented Navigation (Unified order: Daily | Reference & Data) */}
        <nav
          className="hidden md:flex items-center gap-1 p-1 rounded-xl border"
          style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
        >
          {NAV_ORDER.filter((it) => it.kind !== 'maps' || Boolean(mapsSlot)).map((item) => {
            const Icon = item.icon;
            const active =
              item.kind === 'news'
                ? showNews
                : item.kind === 'maps'
                  ? showMaps
                  : extraView === 'none' && tab === item.tabId;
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
                  onClick={() => {
                    if (item.kind === 'news') {
                      setEditMode(false);
                      setExtraView('news');
                    } else if (item.kind === 'maps') {
                      setEditMode(false);
                      setExtraView('maps');
                    } else if (item.tabId) {
                      setExtraView('none');
                      setTab(item.tabId);
                    }
                  }}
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

          {extraView === 'none' && (
          <button
            onClick={() => setEditMode((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border text-xs sm:text-sm font-semibold cursor-pointer transition-opacity hover:opacity-85"
            style={
              editMode
                ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
            }
            title="Rearrange blocks across all 4 pages"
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

      {/* Live Scrolling Ticker — Sports scores on News, Prices-only on Prices, Local feed elsewhere */}
      {!showMaps && (showNews ? (
        <SportsScoresTicker games={liveScoreGames} />
      ) : tab === 'prices' ? (
        <PricesLiveTicker
          usdCadRate={usdCadRate}
          retailFuel={retailFuel}
          commodities={commodities}
        />
      ) : (
        <LocalLiveTicker
          weather={weather}
          onJumpToSkating={() => {
            const targetTab = (['today', 'local', 'radar', 'prices'] as FarmerTab[]).find((t) =>
              layout.tabs[t].includes('skating')
            ) ?? 'local';
            setShowNews(false);
            setTab(targetTab);
            setTimeout(() => {
              document.getElementById('np-block-skating')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
          }}
          onJumpToPrices={() => {
            setShowNews(false);
            setTab('prices');
          }}
        />
      ))}

      {/* Customize Banner when Arrange Mode is active */}
      {editMode && (
        <div
          className="px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm flex-shrink-0"
          style={{
            backgroundColor: 'var(--np-accent-soft)',
            borderColor: 'var(--np-accent-border)',
            color: 'var(--np-accent-ink)',
          }}
        >
          <span className="font-medium">
            Drag blocks to reorder, use arrows, move any block to another tab, or toggle Half / Full width. Saved automatically.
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
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-16 md:pb-0">
          {mapsSlot}
        </div>
      ) : showNews ? (
        <div className="flex-1 min-h-0 overflow-hidden pb-16 md:pb-0">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--np-muted)' }}>
                Loading North Perth news…
              </div>
            }
          >
            <NewsPortalView />
          </Suspense>
        </div>
      ) : isFullBleedRadar ? (
        <div className="flex-1 relative flex flex-col overflow-hidden pb-16 md:pb-0">
          <RadarHeroBar
            weather={weather}
            onOpenAdvancedMap={onOpenAdvancedMap}
            onToggleLayers={onToggleRadarLayers}
            layersOpen={radarLayersOpen}
            activeLayersCount={activeRadarLayersCount}
          />
          <div className="flex-1 relative flex overflow-hidden">
            {radarLayersOpen && radarLayersPanel && (
              <div className="hidden lg:flex flex-shrink-0 h-full overflow-y-auto z-20">
                {radarLayersPanel}
              </div>
            )}
            <div className="flex-1 relative h-full">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--np-muted)' }}>
                    Loading live radar…
                  </div>
                }
              >
                {show3DGlobe && radar3DSlot ? (
                  <div className="relative w-full h-full">
                    {radar3DSlot(() => setShow3DGlobe(false))}
                    <button
                      onClick={() => setShow3DGlobe(false)}
                      className="absolute top-3 left-3 z-30 px-3 py-1.5 rounded-lg border text-xs font-bold shadow-lg cursor-pointer transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--np-surface)',
                        borderColor: 'var(--np-border)',
                        color: 'var(--np-ink)',
                      }}
                    >
                      ← 2D Radar
                    </button>
                  </div>
                ) : (
                  <MapView
                    layers={effectiveRadarLayers}
                    flights={[]}
                    riverGauges={riverGauges}
                    selectedFlight={null}
                    onSelectFlight={() => {}}
                    radarOpacity={radarOpacity}
                    cameras={cameras}
                    onSwitchTo3D={radar3DSlot ? () => setShow3DGlobe(true) : onOpenAdvancedMap}
                  />
                )}
              </Suspense>
            </div>
            {/* Mobile bottom drawer for 2D Radar Layers */}
            {radarLayersOpen && radarLayersPanel && onToggleRadarLayers && (
              <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
                <div className="absolute inset-0" onClick={onToggleRadarLayers} />
                <div className="relative z-50 w-full max-h-[75dvh] flex flex-col bg-slate-950 border-t border-cyan-500/40 shadow-2xl rounded-t-xl overflow-hidden">
                  <div className="flex-1 overflow-y-auto [&>aside]:w-full [&>aside]:border-0">
                    {radarLayersPanel}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-24 md:pb-12">
            {/* Active Environment Canada Weather Alert Banner (Always pinned on Today if active) */}
            {tab === 'today' &&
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
                <p className="text-base font-semibold">No blocks on this page yet.</p>
                <p className="text-sm" style={{ color: 'var(--np-muted)' }}>
                  Tap <strong>Arrange</strong> to move blocks here from another tab or restore hidden blocks.
                </p>
              </div>
            )}

            {/* Tab-Specific Rich Hero Banners (Local & Prices) */}
            {tab === 'local' && (
              <LocalTabHero
                onOpenRoadsModal={onOpenRoadsModal}
                onJumpToSkating={() => {
                  document.getElementById('np-block-skating')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            )}
            {tab === 'prices' && (
              <PricesTabHero
                usdCadRate={usdCadRate}
                retailFuel={retailFuel}
                commodities={commodities}
              />
            )}

            {tab === 'telemetry' && (
              <div
                className="p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--np-surface)',
                  borderColor: 'var(--np-border)',
                }}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 font-extrabold text-base sm:text-lg tracking-tight">
                    <Activity className="w-5 h-5" style={{ color: 'var(--np-accent)' }} />
                    <span>Live North Perth Telemetry</span>
                  </div>
                  <p className="text-xs sm:text-sm" style={{ color: 'var(--np-muted)' }}>
                    Spraying &amp; Delta-T • Livestock Wind Chill • Soil &amp; Rainfall • Daylight • AQHI • Maitland River Gauges • Highway Cameras
                  </p>
                </div>
                {weather && (
                  <div
                    className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--np-surface-2)',
                      borderColor: 'var(--np-border)',
                      color: 'var(--np-ink)',
                    }}
                  >
                    {weather.temperatureC.toFixed(1)}°C • {weather.humidityPercent}% RH • {weather.windSpeedKmh} km/h wind
                  </div>
                )}
              </div>
            )}

            {/* Today's Morning Briefing Strip (Quick 4-tile glance) */}
            {tab === 'today' && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  onClick={() => setTab('telemetry')}
                  className="text-left p-3.5 rounded-xl border cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    Weather &amp; Wind
                  </div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {weather ? `${weather.temperatureC.toFixed(1)}°C • ${weather.windSpeedKmh} km/h` : 'Loading…'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--np-accent)' }}>
                    View full telemetry →
                  </div>
                </button>
                <button
                  onClick={onOpenRoadsModal}
                  className="text-left p-3.5 rounded-xl border cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    Alerts &amp; Roads
                  </div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {(ecccAlerts?.length ?? 0) > 0
                      ? `${ecccAlerts!.length} Active Alert${ecccAlerts!.length === 1 ? '' : 's'}`
                      : 'Clear'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--np-accent)' }}>
                    Check road status →
                  </div>
                </button>
                <button
                  onClick={() => setTab('prices')}
                  className="text-left p-3.5 rounded-xl border cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    Markets Snapshot
                  </div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {usdCadRate ? `CAD $${(1 / usdCadRate).toFixed(2)} USD` : 'Live Feeds'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--np-accent)' }}>
                    Fuel &amp; grain prices →
                  </div>
                </button>
                <button
                  onClick={() => {
                    setEditMode(false);
                    setExtraView('news');
                  }}
                  className="text-left p-3.5 rounded-xl border cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
                    News &amp; Scores
                  </div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {liveScoreGames.length > 0 ? `${liveScoreGames.length} Games Live/Today` : 'Latest Headlines'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--np-accent)' }}>
                    Open news portal →
                  </div>
                </button>
              </div>
            )}

            {/* Today's Free Sponsored Public Skating Highlight Banner */}
            {tab === 'today' && (
              <TodayFreeSkateBanner
                onJumpToSkating={() => {
                  const targetTab = (['today', 'local', 'radar', 'prices'] as FarmerTab[]).find((t) =>
                    layout.tabs[t].includes('skating')
                  ) ?? 'local';
                  setTab(targetTab);
                  setTimeout(() => {
                    document.getElementById('np-block-skating')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 80);
                }}
              />
            )}

            {/* Dynamic Repositionable 2-Column Block Grid */}
            <div key={tab} className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch np-animate-in">
              {tabBlocks.map((blockId, idx) => {
                const span = layout.spans[blockId] ?? 'full';
                const meta = BLOCK_BY_ID[blockId];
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
                      updateLayout(moveBlockWithinTab(layout, tab, dragId, idx));
                      setDragId(null);
                      setDragOverId(null);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDragOverId(null);
                    }}
                    className={`${span === 'full' ? 'md:col-span-2' : ''} flex flex-col transition-all`}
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
                            onClick={() => updateLayout(moveBlockWithinTab(layout, tab, blockId, idx - 1))}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg border cursor-pointer disabled:opacity-35"
                            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                            title="Move up"
                            aria-label={`Move ${meta.title} up`}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => updateLayout(moveBlockWithinTab(layout, tab, blockId, idx + 1))}
                            disabled={idx === tabBlocks.length - 1}
                            className="p-1.5 rounded-lg border cursor-pointer disabled:opacity-35"
                            style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
                            title="Move down"
                            aria-label={`Move ${meta.title} down`}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>

                          <select
                            value={tab}
                            onChange={(e) => updateLayout(moveBlockToTab(layout, blockId, tab, e.target.value as FarmerTab))}
                            className="px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--np-surface-2)',
                              borderColor: 'var(--np-border)',
                              color: 'var(--np-ink)',
                            }}
                            aria-label={`Move ${meta.title} to page`}
                          >
                            <option value="today">Page: Today</option>
                            <option value="prices">Page: Prices</option>
                            <option value="local">Page: Local</option>
                            <option value="telemetry">Page: Telemetry</option>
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
                            onClick={() => updateLayout(hideBlock(layout, tab, blockId))}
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
                  Hidden Blocks — click to add to &ldquo;{NAV_ORDER.find((t) => t.tabId === tab)?.label ?? tab}&rdquo;
                </h3>
                <div className="flex flex-wrap gap-2">
                  {layout.hidden.map((id) => (
                    <button
                      key={id}
                      onClick={() => updateLayout(restoreBlock(layout, id, tab))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--np-surface-2)',
                        borderColor: 'var(--np-border)',
                        color: 'var(--np-ink)',
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
                      <span>{BLOCK_BY_ID[id].title}</span>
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
        {NAV_ORDER.filter((it) => it.kind !== 'maps' || Boolean(mapsSlot)).map((item) => {
          const Icon = item.icon;
          const active =
            item.kind === 'news'
              ? showNews
              : item.kind === 'maps'
                ? showMaps
                : extraView === 'none' && tab === item.tabId;
          return (
            <button
              key={item.key}
              onClick={() => {
                if (item.kind === 'news') {
                  setEditMode(false);
                  setExtraView('news');
                } else if (item.kind === 'maps') {
                  setEditMode(false);
                  setExtraView('maps');
                } else if (item.tabId) {
                  setExtraView('none');
                  setTab(item.tabId);
                }
              }}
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
