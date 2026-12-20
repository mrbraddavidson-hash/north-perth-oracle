import React, { useState, useEffect, useId } from 'react';
import {
  Sprout,
  Flame,
  Wind,
  Droplets,
  DollarSign,
  TrendingUp,
  TrendingDown,
  X,
  AlertTriangle,
  CheckCircle2,
  Thermometer,
  Activity,
  Calculator,
  Sun,
  MapPin,
  ExternalLink,
  Calendar,
  CloudSun,
  Waves,
  HeartPulse,
  CloudLightning,
  ChevronRight,
  ShieldAlert,
  Building2,
  Scale,
  Beef,
  Wheat,
  Clock,
} from 'lucide-react';
import {
  FlightData,
  RiverGaugeData,
  WeatherTelemetry,
} from '../services/types';
import { SchoolBusCard } from './SchoolBusCard';
import { BurnStatusCard } from './BurnStatusCard';
import { PowerOutagesCard } from './PowerOutagesCard';
import { AirQualityCard } from './AirQualityCard';
import { RainfallCard } from './RainfallCard';
import { SprayPlannerCard } from './SprayPlannerCard';
import { CropNewsCard } from './CropNewsCard';
import { ColdStressCard } from './ColdStressCard';
import { UpdatedStamp, formatUpdated } from './UpdatedStamp';
import { WeatherNowCard } from './WeatherNowCard';
import { MvcaNoticeBlock } from './MvcaNoticeBlock';
import { MunicipalNoticesCard } from './MunicipalNoticesCard';
import { fetchEcccAlerts, getWeatherAlerts } from '../services/api';
import { usePolled } from '../hooks/usePolled';
import {
  calculateSprayWindow,
  fetchLiveSoilTelemetry,
  fetchLiveCommodities,
  fetchLiveChuData,
  fetchLiveUsdCadRate,
  fetchDroughtMapDate,
  calculateCashGrain,
  calculateDairyHeatStress,
  loadSavedBasis,
  saveBasis,
  GrainCrop,
  NORTH_PERTH_AGRI_HUBS,
  SprayCondition,
  SoilTelemetry,
  CommodityFuture,
  ChuSeasonSummary,
  LivestockStressTelemetry,
  AgriHubLocation,
} from '../services/agri';

export type RightPanelTab = 'agri' | 'markets' | 'weather' | 'hubs';

interface RightIntelPanelProps {
  weather: WeatherTelemetry | null;
  weatherLoading?: boolean; // first weather request still in flight
  riverGauges: RiverGaugeData[];
  flights: FlightData[];
  selectedFlight: FlightData | null;
  onSelectFlight: (flight: FlightData | null) => void;
  onOpenAgriModal?: () => void;
  vessels?: any[];
  selectedVessel?: any | null;
  onSelectVessel?: (vessel: any | null) => void;
  milFlights?: any[];
  earthquakes?: any[];
  onClose?: () => void;
  activeTab?: RightPanelTab;
  onChangeTab?: (tab: RightPanelTab) => void;
  onFlyToCoord?: (coords: [number, number], zoom?: number) => void;
  isDroughtLayerActive?: boolean;
  onToggleDroughtLayer?: () => void;
}

export const RightIntelPanel: React.FC<RightIntelPanelProps> = ({
  weather,
  weatherLoading = false,
  riverGauges,
  flights,
  onOpenAgriModal,
  onClose,
  activeTab: controlledTab,
  onChangeTab,
  onFlyToCoord,
  isDroughtLayerActive = false,
  onToggleDroughtLayer,
}) => {
  const [internalTab, setInternalTab] = useState<RightPanelTab>('agri');
  const currentTab = controlledTab ?? internalTab;
  const setTab = (t: RightPanelTab) => {
    if (onChangeTab) onChangeTab(t);
    else setInternalTab(t);
  };

  // Agronomic live data states
  const [soil, setSoil] = useState<SoilTelemetry | null>(null);
  const [commodities, setCommodities] = useState<CommodityFuture[]>([]);
  const [chuData, setChuData] = useState<ChuSeasonSummary | null>(null);
  const [usdCadRate, setUsdCadRate] = useState<number | null>(null);
  const [fxTime, setFxTime] = useState<string | null>(null);
  const [plantingDate, setPlantingDate] = useState<string>(`${new Date().getFullYear()}-05-01`);

  // Calculator states
  const [selectedCrop, setSelectedCrop] = useState<'corn' | 'soy' | 'wheat'>('corn');
  const [basisByCrop, setBasisByCrop] = useState<Record<GrainCrop, number | null>>(() => ({
    corn: loadSavedBasis('corn'),
    soy: loadSavedBasis('soy'),
    wheat: loadSavedBasis('wheat'),
  }));
  const [fieldAcres, setFieldAcres] = useState<number>(100);
  const [fieldYield, setFieldYield] = useState<number>(195); // bu/acre

  const [isLoadingAgri, setIsLoadingAgri] = useState<boolean>(false);
  // When each agri feed last loaded successfully
  const [agriUpdated, setAgriUpdated] = useState<{ soil?: Date; markets?: Date; chu?: Date; fx?: Date }>({});

  useEffect(() => {
    let mounted = true;
    const load = () => {
      setIsLoadingAgri(true);
      Promise.allSettled([
        fetchLiveSoilTelemetry(),
        fetchLiveCommodities(),
        fetchLiveChuData(plantingDate),
        fetchLiveUsdCadRate(),
      ]).then(([soilRes, commRes, chuRes, fxRes]) => {
        if (!mounted) return;
        const now = new Date();
        const ok: { soil?: Date; markets?: Date; chu?: Date; fx?: Date } = {};
        if (soilRes.status === 'fulfilled' && soilRes.value) {
          setSoil(soilRes.value);
          ok.soil = now;
        }
        if (commRes.status === 'fulfilled' && commRes.value.length) {
          setCommodities(commRes.value);
          ok.markets = now;
        }
        if (chuRes.status === 'fulfilled' && chuRes.value) {
          setChuData(chuRes.value);
          ok.chu = now;
        }
        if (fxRes.status === 'fulfilled' && fxRes.value) {
          setUsdCadRate(fxRes.value.rate);
          setFxTime(fxRes.value.marketTime);
          ok.fx = now;
        }
        setAgriUpdated((prev) => ({ ...prev, ...ok }));
        setIsLoadingAgri(false);
      });
    };
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 10 * 60 * 1000);

    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [plantingDate]);

  // No live weather -> no spray/THI advice (never compute from placeholder values)
  const temp = weather?.temperatureC;
  const rh = weather?.humidityPercent;
  const wind = weather?.windSpeedKmh;

  const sprayInfo: SprayCondition | null = weather
    ? calculateSprayWindow(weather.temperatureC, weather.humidityPercent, weather.windSpeedKmh)
    : null;
  const dairyStress: LivestockStressTelemetry | null = weather
    ? calculateDairyHeatStress(weather.temperatureC, weather.humidityPercent)
    : null;
  const { data: ecccAlerts, updatedAt: alertsUpdatedAt } = usePolled(fetchEcccAlerts, 10 * 60 * 1000);
  const { data: droughtMapDate } = usePolled(fetchDroughtMapDate, 6 * 60 * 60 * 1000);
  const weatherAlerts = getWeatherAlerts(weather, ecccAlerts);

  // Commodity futures lookup
  const cornFuture = commodities.find((c) => c.symbol === 'ZC=F');
  const soyFuture = commodities.find((c) => c.symbol === 'ZS=F');
  const wheatFuture = commodities.find((c) => c.symbol === 'ZW=F');
  const cattleFuture = commodities.find((c) => c.symbol === 'LE=F');
  const hogFuture = commodities.find((c) => c.symbol === 'HE=F');

  // No made-up fallbacks: the cash price needs live futures, a live exchange rate and the user's own basis
  const activeFuture = selectedCrop === 'corn' ? cornFuture : selectedCrop === 'soy' ? soyFuture : wheatFuture;
  const activeCbotPrice = activeFuture?.price ?? null;
  const activeBasis = basisByCrop[selectedCrop];
  const basisInputId = useId();
  const setActiveBasis = (v: number | null) => {
    saveBasis(selectedCrop, v);
    setBasisByCrop((prev) => ({ ...prev, [selectedCrop]: v }));
  };

  const buPerTonne = selectedCrop === 'corn' ? 39.368 : selectedCrop === 'soy' ? 36.744 : 36.744;
  const cashPricing =
    activeCbotPrice !== null && activeBasis !== null && usdCadRate !== null
      ? calculateCashGrain(activeCbotPrice, activeBasis, usdCadRate, buPerTonne)
      : null;
  const estimatedTotalBushels = fieldAcres * fieldYield;
  const estimatedRevenueCad = cashPricing ? Math.round(estimatedTotalBushels * cashPricing.cashCadPerBu) : null;

  return (
    <aside className="w-80 sm:w-96 flex-shrink-0 flex flex-col bg-slate-950/95 border-l border-emerald-500/25 backdrop-blur-md overflow-hidden z-20 shadow-2xl">
      {/* Header with Title and Close Button */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-emerald-500/20 bg-slate-950">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sprout className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
          <span className="font-tactical text-[10px] font-bold text-emerald-300 tracking-wide truncate">
            Today · Local · Radar · Prices · News · Maps
          </span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 cursor-pointer text-[9px] font-mono transition-colors"
            title="Collapse Sidebar"
          >
            <span>HIDE</span>
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-emerald-500/20 bg-slate-900/60 font-tactical text-[10px]">
        <button
          onClick={() => setTab('agri')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 font-semibold tracking-wider transition-colors border-b-2 cursor-pointer ${
            currentTab === 'agri'
              ? 'border-emerald-400 text-emerald-300 bg-slate-900/90 shadow-[inset_0_-2px_6px_rgba(16,185,129,0.2)]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sprout className="w-3.5 h-3.5 text-emerald-400" />
          AGRI & SOIL
        </button>

        <button
          onClick={() => setTab('markets')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 font-semibold tracking-wider transition-colors border-b-2 cursor-pointer ${
            currentTab === 'markets'
              ? 'border-amber-400 text-amber-300 bg-slate-900/90 shadow-[inset_0_-2px_6px_rgba(245,158,11,0.2)]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Wheat className="w-3.5 h-3.5 text-amber-400" />
          GRAIN BIDS
        </button>

        <button
          onClick={() => setTab('weather')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 font-semibold tracking-wider transition-colors border-b-2 cursor-pointer ${
            currentTab === 'weather'
              ? 'border-cyan-400 text-cyan-300 bg-slate-900/90 shadow-[inset_0_-2px_6px_rgba(6,182,212,0.2)]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <CloudSun className="w-3.5 h-3.5 text-cyan-400" />
          WEATHER
        </button>

        <button
          onClick={() => setTab('hubs')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 font-semibold tracking-wider transition-colors border-b-2 cursor-pointer ${
            currentTab === 'hubs'
              ? 'border-indigo-400 text-indigo-300 bg-slate-900/90 shadow-[inset_0_-2px_6px_rgba(99,102,241,0.2)]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 text-indigo-400" />
          AG HUBS
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-xs">
        {/* ========================================================================= */}
        {/* TAB 1: AGRI & SOIL (SPRAY, SOIL PHYSICS, DAIRY HEAT STRESS, CHU) */}
        {/* ========================================================================= */}
        {currentTab === 'agri' && (
          <div className="space-y-3">
            {sprayInfo && dairyStress ? (
            <>
            {/* 1. Delta-T & Chemical Spray Window */}
            <div className="p-3 rounded bg-slate-900/90 border border-emerald-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Wind className="w-3.5 h-3.5 text-emerald-400" />
                  DELTA-T SPRAY WINDOW
                </span>
                <span
                  className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${
                    sprayInfo.status === 'OPTIMAL'
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                      : sprayInfo.status === 'DRIFT_RISK' || sprayInfo.status === 'INVERSION_RISK'
                      ? 'bg-rose-950/90 text-rose-300 border-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.3)] animate-pulse'
                      : 'bg-amber-950/90 text-amber-300 border-amber-500'
                  }`}
                >
                  {sprayInfo.status.replace('_', ' ')}
                </span>
              </div>

              <div className="flex items-center justify-between bg-slate-950/70 p-2 rounded border border-slate-800">
                <div>
                  <div className="text-[10px] text-slate-400">WET-BULB DEPRESSION (ΔT)</div>
                  <div className="text-xl font-bold font-mono text-emerald-400">
                    {sprayInfo.deltaTCelsius}°C
                  </div>
                </div>
                <div className="text-right text-[10px] space-y-0.5">
                  <div className="text-slate-300">
                    Wind: <span className="text-white font-bold">{wind} km/h</span>
                  </div>
                  <div className="text-slate-300">
                    Humidity: <span className="text-white font-bold">{rh}%</span>
                  </div>
                  <div className="text-slate-300">
                    Ambient: <span className="text-white font-bold">{temp}°C</span>
                  </div>
                </div>
              </div>

              <div className="text-[10px] text-slate-300 leading-relaxed bg-emerald-950/20 p-2 rounded border border-emerald-500/20">
                {sprayInfo.recommendation}
              </div>
              <UpdatedStamp at={weather?.updatedAt} />
            </div>

            {/* 1b. Spray windows over the next 48 h */}
            <SprayPlannerCard />

            {/* 2. Livestock: heat stress (THI) in warm weather, cold stress below 15 °C */}
            {temp! < 15 ? (
              <ColdStressCard tempC={temp!} windKmh={wind!} updatedAt={weather?.updatedAt} />
            ) : (
            <div className="p-3 rounded bg-slate-900/90 border border-blue-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Beef className="w-3.5 h-3.5 text-blue-400" />
                  DAIRY & LIVESTOCK THI
                </span>
                <span
                  className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${
                    dairyStress.level === 'COMFORT'
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500'
                      : dairyStress.level === 'MILD_STRESS'
                      ? 'bg-amber-950/90 text-amber-300 border-amber-500'
                      : 'bg-rose-950/90 text-rose-300 border-rose-500 animate-pulse'
                  }`}
                >
                  THI {dairyStress.thi} // {dairyStress.label}
                </span>
              </div>

              <div className="text-[10px] space-y-1 bg-slate-950/60 p-2 rounded border border-slate-800">
                <div className="text-slate-200">
                  <span className="text-blue-300 font-semibold">Milk Yield Impact:</span>{' '}
                  {dairyStress.milkYieldImpact}
                </div>
                <div className="text-slate-300 text-[9px] leading-relaxed">
                  <span className="text-slate-400 font-semibold">Barn Protocol:</span>{' '}
                  {dairyStress.barnVentilationAdvice}
                </div>
              </div>
              <UpdatedStamp at={weather?.updatedAt} />
            </div>
            )}

            </>
            ) : (
              <div className="p-3 rounded bg-slate-900/90 border border-slate-700 text-[10px] text-slate-400">
                {weatherLoading
                  ? 'LOADING LIVE WEATHER…'
                  : 'LIVE WEATHER FEED UNAVAILABLE // Delta-T spray window and dairy THI are paused until live readings return.'}
              </div>
            )}

            {/* 3. Soil Physics & Moisture Telemetry */}
            <div className="p-3 rounded bg-slate-900/90 border border-amber-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Thermometer className="w-3.5 h-3.5 text-amber-400" />
                  SEEDBED & SOIL PHYSICS
                </span>
                <span className="text-[9px] text-amber-400 font-mono">LISTOWEL / ELMA</span>
              </div>

              {soil ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-slate-950/80 p-1.5 rounded border border-slate-800">
                      <div className="text-[9px] text-slate-400">SURFACE (0cm)</div>
                      <div className="text-sm font-bold text-amber-300">{soil.soilTemp0cm}°C</div>
                    </div>
                    <div className="bg-slate-950/80 p-1.5 rounded border border-emerald-500/40">
                      <div className="text-[9px] text-emerald-400 font-semibold">SEEDBED (6cm)</div>
                      <div className="text-sm font-bold text-emerald-300">{soil.soilTemp6cm}°C</div>
                    </div>
                    <div className="bg-slate-950/80 p-1.5 rounded border border-slate-800">
                      <div className="text-[9px] text-slate-400">ROOTS (18cm)</div>
                      <div className="text-sm font-bold text-amber-300">{soil.soilTemp18cm}°C</div>
                    </div>
                  </div>

                  <div className="bg-slate-950/80 p-2 rounded border border-slate-800 space-y-1.5 text-[10px]">
                    <div className="flex items-center justify-between text-slate-300">
                      <span>Topsoil Moisture (0-1cm):</span>
                      <span className="font-bold text-white">{soil.soilMoisture0to1cm}% vol</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div
                        className="bg-cyan-400 h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, soil.soilMoisture0to1cm * 2)}%` }}
                      ></div>
                    </div>

                    <div className="flex items-center justify-between text-slate-300 pt-1">
                      <span>Seedbed Moisture (1-3cm):</span>
                      <span className="font-bold text-emerald-400">{soil.soilMoisture1to3cm}% vol</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div
                        className="bg-emerald-400 h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, soil.soilMoisture1to3cm * 2)}%` }}
                      ></div>
                    </div>

                    <div className="flex items-center justify-between text-slate-400 pt-1 text-[9px]">
                      <span>VPD: {soil.vpdKpa} kPa</span>
                      <span>FAO-56 ET₀: {soil.et0Mm ?? '—'} mm/day</span>
                    </div>
                  </div>
                  <UpdatedStamp at={agriUpdated.soil} />
                </div>
              ) : (
                <div className="text-center py-2 text-slate-500 text-[10px] animate-pulse">
                  Querying Open-Meteo Perth soil probes...
                </div>
              )}
            </div>

            {/* 3b. Rain totals: last 7 / 30 days and the coming week */}
            <RainfallCard />

            {/* 4. Ontario Crop Heat Units (CHU) */}
            <div className="p-3 rounded bg-slate-900/90 border border-emerald-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sun className="w-3.5 h-3.5 text-yellow-400" />
                  ONTARIO CROP HEAT UNITS (CHU)
                </span>
                <span className="text-[9px] text-emerald-400 font-bold">2,850 TARGET</span>
              </div>

              {chuData ? (
                <div className="space-y-2 text-[10px]">
                  <div className="flex items-center justify-between bg-slate-950/70 p-2 rounded border border-slate-800">
                    <div>
                      <div className="text-[9px] text-slate-400">ACCUMULATED CHU</div>
                      <div className="text-lg font-bold text-yellow-400">
                        {chuData.accumulatedChu}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">/ 2,850</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] text-slate-400">MATURITY</div>
                      <div className="text-lg font-bold text-emerald-400">
                        {chuData.percentMaturity}%
                      </div>
                    </div>
                  </div>

                  <div className="w-full bg-slate-800 rounded-full h-2">
                    <div
                      className="bg-gradient-to-r from-emerald-500 to-yellow-400 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${chuData.percentMaturity}%` }}
                    ></div>
                  </div>

                  <div className="bg-slate-950/60 p-2 rounded border border-slate-800 space-y-0.5 text-[9px]">
                    <div className="text-white font-bold">{chuData.cropPhase}</div>
                    <div className="text-slate-300">{chuData.phaseDescription}</div>
                  </div>
                  <UpdatedStamp at={agriUpdated.chu} />
                </div>
              ) : (
                <div className="text-center py-2 text-slate-500 text-[10px] animate-pulse">
                  Calculating regional CHU thermal history...
                </div>
              )}
            </div>

            {/* 5. AAFC Canadian Drought Monitor Toggle */}
            <div className="p-2.5 rounded bg-slate-900/90 border border-slate-800 flex items-center justify-between">
              <div className="text-[10px]">
                <div className="text-white font-semibold">AAFC Drought Monitor Overlay</div>
                <div className="text-slate-400 text-[9px]">Agriculture Canada soil deficit map</div>
                {droughtMapDate && (
                  <div className="text-slate-500 text-[9px] font-mono">
                    Latest map: {droughtMapDate.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
                  </div>
                )}
              </div>
              {onToggleDroughtLayer && (
                <button
                  onClick={onToggleDroughtLayer}
                  className={`px-2.5 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
                    isDroughtLayerActive
                      ? 'bg-amber-500 text-slate-950 shadow-[0_0_8px_#f59e0b]'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {isDroughtLayerActive ? 'ACTIVE' : 'ENABLE'}
                </button>
              )}
            </div>

            {/* 6. Open-air fire ban status (North Perth notices) */}
            <BurnStatusCard />
            {/* 7. Ontario Field Crop News */}
            <CropNewsCard />
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: GRAIN MARKETS & LOCAL ELEVATOR CASH BIDS */}
        {/* ========================================================================= */}
        {currentTab === 'markets' && (
          <div className="space-y-3">
            {/* Currency FX Benchmark */}
            <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800 text-[10px]">
              <span className="text-slate-400">USD/CAD (YAHOO FINANCE):</span>
              <span className="font-bold text-emerald-400 font-mono">
                {usdCadRate !== null ? `1 USD = $${usdCadRate.toFixed(4)} CAD` : 'unavailable'}
                {(fxTime ?? agriUpdated.fx) && (
                  <span className="block text-[9px] text-slate-500 font-normal text-right">
                    {fxTime ? `Rate as of ${formatUpdated(fxTime)}` : `Updated ${formatUpdated(agriUpdated.fx!)}`}
                  </span>
                )}
              </span>
            </div>

            {/* Local Elevator Cash Grain Calculator */}
            <div className="p-3 rounded bg-slate-900/90 border border-amber-500/40 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Scale className="w-3.5 h-3.5 text-amber-400" />
                  CASH PRICE CALCULATOR
                </span>
                <span className="text-[9px] text-amber-300 font-mono">CAD / BU & TONNE</span>
              </div>

              {/* Crop Selector */}
              <div className="flex rounded border border-slate-800 overflow-hidden text-[10px] bg-slate-950">
                <button
                  onClick={() => setSelectedCrop('corn')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'corn' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  CORN
                </button>
                <button
                  onClick={() => setSelectedCrop('soy')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'soy' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  SOYBEANS
                </button>
                <button
                  onClick={() => setSelectedCrop('wheat')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'wheat' ? 'bg-yellow-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  SRW WHEAT
                </button>
              </div>

              {/* Basis: the user's own elevator's posted basis (no public feed has it) */}
              <div className="space-y-1">
                <label htmlFor={basisInputId} className="text-[9px] text-slate-400 uppercase tracking-wider">
                  Your elevator's basis (CAD $/bu over CBOT):
                </label>
                <input
                  id={basisInputId}
                  type="number"
                  step="0.05"
                  placeholder="From your elevator's bid sheet"
                  value={activeBasis ?? ''}
                  onChange={(e) => setActiveBasis(e.target.value === '' ? null : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 font-mono focus:outline-none"
                />
                <p className="text-[9px] text-slate-500">Basis differs by elevator, crop and delivery month. Saved in this browser.</p>
              </div>

              {/* Price Calculation Output */}
              <div className="p-2.5 rounded bg-slate-950/90 border border-emerald-500/30 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">CBOT Futures (USD):</span>
                  <span className="font-bold text-white font-mono">
                    {activeCbotPrice !== null ? `$${activeCbotPrice.toFixed(2)} / bu` : 'unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">Your Basis (CAD):</span>
                  <span className="font-bold text-amber-300 font-mono">
                    {activeBasis !== null ? `${activeBasis >= 0 ? '+' : '-'}$${Math.abs(activeBasis).toFixed(2)} / bu` : 'not entered'}
                  </span>
                </div>
                <div className="border-t border-slate-800 pt-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400">EST. CASH PRICE:</span>
                  {cashPricing ? (
                    <div className="text-right">
                      <span className="text-base font-bold text-emerald-300 font-mono">
                        ${cashPricing.cashCadPerBu.toFixed(2)}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">CAD/bu</span>
                      </span>
                      <div className="text-[9px] text-slate-400">
                        ${cashPricing.cashCadPerTonne.toFixed(2)} CAD/tonne
                      </div>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-400 text-right">
                      {activeBasis === null ? 'Enter your basis' : 'Live prices unavailable'}
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Field Revenue Estimator */}
              <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1.5 text-[10px]">
                <div className="flex items-center justify-between font-bold text-slate-300">
                  <span>Field Revenue Estimator</span>
                  <span className="text-emerald-400 font-mono">
                    {estimatedRevenueCad !== null ? `$${estimatedRevenueCad.toLocaleString()} CAD` : '-'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[9px]">
                  <div>
                    <label className="text-slate-400">Acres:</label>
                    <input
                      type="number"
                      value={fieldAcres}
                      onChange={(e) => setFieldAcres(Math.max(1, Number(e.target.value)))}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400">Est. Yield (bu/ac):</label>
                    <input
                      type="number"
                      value={fieldYield}
                      onChange={(e) => setFieldYield(Math.max(1, Number(e.target.value)))}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono"
                    />
                  </div>
                </div>
              </div>
              <UpdatedStamp
                at={activeFuture?.marketTime}
                label={`CBOT ${activeFuture?.contract ? `${activeFuture.contract} ` : ''}price as of`}
              />
              <p className="text-[9px] text-slate-500">Futures quotes are delayed about 10 minutes. Checked {agriUpdated.markets ? formatUpdated(agriUpdated.markets) : '—'}</p>
            </div>

            {/* Live CBOT / CME Commodity Futures */}
            <div className="p-3 rounded bg-slate-900/90 border border-slate-800 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  CBOT / CME AGRICULTURAL FUTURES
                </span>
                <span className="text-[9px] text-slate-400">DELAYED ~10 MIN</span>
              </div>

              <div className="space-y-1.5">
                {commodities.length > 0 ? (
                  commodities.map((c) => (
                    <div
                      key={c.symbol}
                      className="flex items-center justify-between p-1.5 rounded bg-slate-950/70 border border-slate-800 text-[10px]"
                    >
                      <div>
                        <div className="text-white font-bold">{c.name}</div>
                        <div className="text-[9px] text-slate-400">
                          {c.exchange}
                          {c.contract && ` · ${c.contract} contract`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-200 font-mono">
                          ${c.price.toFixed(2)} <span className="text-[9px] text-slate-400">{c.unit}</span>
                        </div>
                        <div
                          className={`text-[9px] font-mono font-semibold ${
                            c.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {c.changePercent >= 0 ? '+' : ''}
                          {c.changePercent.toFixed(2)}%
                        </div>
                        {c.marketTime && (
                          <div className="text-[8px] text-slate-500 font-mono">as of {formatUpdated(c.marketTime)}</div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-2 text-slate-500 text-[10px]">
                    Updating CME agricultural futures...
                  </div>
                )}
              </div>
              <p className="text-[9px] text-slate-500">
                Futures quotes are delayed about 10 minutes. % change is since the previous day's settle.
              </p>
              <UpdatedStamp at={agriUpdated.markets} label="Checked" />
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: LOCAL WEATHER & MAITLAND RIVER DRAINAGE */}
        {/* ========================================================================= */}
        {currentTab === 'weather' && (
          <div className="space-y-3">
            {/* Weather Alerts if any */}
            {weatherAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-2.5 rounded border ${
                  alert.type === 'NORMAL'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                    : alert.severity === 'CRITICAL'
                      ? 'bg-rose-950/60 border-rose-500/80 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.3)] animate-pulse'
                      : 'bg-amber-950/50 border-amber-500/70 text-amber-200'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-[11px] mb-1">
                  <span className="flex items-center gap-1.5">
                    <CloudLightning className="w-3.5 h-3.5 text-cyan-400" />
                    {alert.title}
                  </span>
                  <span className="text-[9px] px-1 rounded bg-slate-950/80 border border-slate-700 font-mono">
                    {alert.issuedTime}
                  </span>
                </div>
                <p className={`text-[10px] text-slate-300/90 leading-relaxed whitespace-pre-line ${alert.source === 'ECCC' ? 'line-clamp-6' : ''}`}>
                  {alert.description}
                </p>
                <div className="mt-1 flex items-center justify-between text-[9px]">
                  <span className="text-slate-500">
                    {alert.type === 'NORMAL'
                      ? alert.source === 'ECCC'
                        ? 'Checked against Environment Canada'
                        : 'Environment Canada unreachable'
                      : alert.source === 'ECCC'
                        ? 'Official Environment Canada alert'
                        : 'Site estimate from local readings, not an official alert'}
                  </span>
                  {alert.link && (
                    <a href={alert.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-cyan-400 hover:text-cyan-300">
                      {alert.source === 'ECCC' && alert.type !== 'NORMAL' ? 'Full alert' : 'weather.gc.ca'} <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
            <UpdatedStamp at={alertsUpdatedAt} label="Environment Canada alerts checked" className="px-1 -mt-1" />

            {/* Current conditions, next 12 hours, next 3 days */}
            {weather && <WeatherNowCard weather={weather} />}

            {/* School bus delays/cancellations (HPSTS) — weather-driven, so it lives with the weather */}
            <SchoolBusCard />

            {/* Hydro One outages around North Perth */}
            <PowerOutagesCard onFlyToCoord={onFlyToCoord} />

            {/* Environment Canada air quality (smoke, ozone, particles) */}
            <AirQualityCard />

            {/* North Perth road, water and construction notices */}
            <MunicipalNoticesCard />

            {/* Maitland Valley Watershed & Tile Drainage Gauge */}
            <div className="p-3 rounded bg-slate-900/90 border border-cyan-500/40 shadow-sm space-y-2">
              <MvcaNoticeBlock />

              {/* Water Levels for drainage monitoring */}
              <div className="space-y-1.5 pt-1.5 border-t border-slate-800/80 text-[10px]">
                <div className="text-slate-400 font-semibold text-[9px] uppercase tracking-wider">
                  FIELD RUNOFF & GAUGES
                </div>
                {riverGauges.map((g) => (
                  <div key={g.stationId} className="flex items-center justify-between p-1.5 rounded bg-slate-950/60 border border-slate-800">
                    <span className="text-slate-300 truncate max-w-[170px]" title={g.stationName}>
                      {g.stationName.replace('Middle Maitland River', 'Mid-Maitland').replace('Maitland River', 'Maitland')}
                    </span>
                    <span className="font-bold text-white font-mono text-right">
                      {g.waterLevelMeters.toFixed(2)}m <span className="text-slate-400 font-normal">({g.dischargeM3s.toFixed(2)} m³/s)</span>
                      <span className="block text-[8px] text-slate-500 font-normal">Reading {formatUpdated(g.timestamp)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: NORTH PERTH AGRI HUBS & INFRASTRUCTURE */}
        {/* ========================================================================= */}
        {currentTab === 'hubs' && (
          <div className="space-y-2.5">
            <div className="text-[10px] text-slate-400 px-1">
              Elevators, feed mills, livestock auction and agronomy in and around North Perth, from public business
              listings. Call ahead to confirm hours and services.
              <span className="block text-[9px] text-slate-500 font-mono mt-0.5">Listings checked Nov 28, 2026</span>
            </div>

            {NORTH_PERTH_AGRI_HUBS.map((hub) => (
              <div
                key={hub.id}
                className="p-2.5 rounded bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 transition-colors space-y-1.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="text-white font-bold text-[11px]">{hub.name}</div>
                    <div className="text-[9px] text-emerald-400 font-mono">
                      {hub.category.replace('_', ' ')} // {hub.town}
                    </div>
                  </div>
                  {onFlyToCoord && (
                    <button
                      onClick={() => onFlyToCoord([hub.lat, hub.lng], 14)}
                      className="px-2 py-0.5 rounded bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold cursor-pointer transition-colors"
                      title="Zoom to location on map"
                    >
                      LOCATE
                    </button>
                  )}
                </div>

                <p className="text-[9px] text-slate-300 leading-relaxed">{hub.description}</p>

                <div className="pt-1 border-t border-slate-800/80 text-[9px] text-slate-400 font-mono">
                  {hub.address}
                  {hub.approximatePin && ' · pin approximate'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
