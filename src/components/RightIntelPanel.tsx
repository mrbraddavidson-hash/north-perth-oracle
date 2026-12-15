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

export type { RightPanelTab } from './HeaderHUD';
import type { RightPanelTab } from './HeaderHUD';
import { SPRAY_LABEL } from './HeaderHUD';
import { Highways511Card } from './Highways511Card';
import { ManureCheckCard, WheatFieldCard, DryingDaysCard } from './FieldCards';
import type { Ontario511Report } from '../services/ontario511';

interface RightIntelPanelProps {
  weather: WeatherTelemetry | null;
  weatherLoading?: boolean; // first weather request still in flight
  riverGauges: RiverGaugeData[];
  flights: FlightData[];
  selectedFlight: FlightData | null;
  onSelectFlight: (flight: FlightData | null) => void;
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
  ontario511?: Ontario511Report | null;
  asPage?: boolean; // laid out across the summary page instead of as a side panel
}

// A closed-by-default section for less-used cards
const MoreSection: React.FC<{ label: string; detail: string; children: React.ReactNode }> = ({ label, detail, children }) => (
  <details className="group rounded-md border border-slate-800 bg-slate-950/60">
    <summary className="flex items-center gap-2 px-3 py-2.5 cursor-pointer list-none select-none hover:bg-slate-900 rounded-md [&::-webkit-details-marker]:hidden">
      <ChevronRight className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-90" />
      <span className="flex-1">
        <span className="block text-xs font-semibold text-slate-200">{label}</span>
        <span className="block text-xs text-slate-400">{detail}</span>
      </span>
    </summary>
    <div className="space-y-3 p-3 pt-1">{children}</div>
  </details>
);

export const RightIntelPanel: React.FC<RightIntelPanelProps> = ({
  weather,
  weatherLoading = false,
  riverGauges,
  flights,
  onClose,
  activeTab: controlledTab,
  onChangeTab,
  onFlyToCoord,
  isDroughtLayerActive = false,
  onToggleDroughtLayer,
  ontario511 = null,
  asPage = false,
}) => {
  // As a page the cards flow into two columns on wider screens, and the page itself scrolls
  const tabBody = asPage ? 'md:columns-2 gap-3 [&>*]:break-inside-avoid [&>*]:mb-3' : 'space-y-3';
  const [internalTab, setInternalTab] = useState<RightPanelTab>('weather');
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
    <aside
      className={
        asPage
          ? 'w-full flex flex-col'
          : 'w-80 sm:w-96 flex-shrink-0 flex flex-col bg-slate-950/95 border-l border-emerald-500/25 backdrop-blur-md overflow-hidden z-20 shadow-2xl'
      }
    >
      {/* Tabs (and close) */}
      <div
        className={`flex items-stretch border-b border-slate-800 bg-slate-950 ${asPage ? 'sticky top-0 z-10 text-base rounded-t-xl' : 'text-xs'}`}
        role="tablist"
      >
        {(
          [
            ['weather', 'Weather', <CloudSun key="i" className="w-3.5 h-3.5 text-cyan-400" />],
            ['farm', 'Farm', <Sprout key="i" className="w-3.5 h-3.5 text-emerald-400" />],
            ['prices', 'Prices', <Wheat key="i" className="w-3.5 h-3.5 text-amber-400" />],
          ] as [RightPanelTab, string, React.ReactNode][]
        ).map(([tab, label, icon]) => (
          <button
            key={tab}
            role="tab"
            aria-selected={currentTab === tab}
            onClick={() => setTab(tab)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 font-semibold border-b-2 transition-colors cursor-pointer ${
              currentTab === tab ? 'border-cyan-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {icon}
            {label}
          </button>
        ))}
        {onClose && (
          <button
            onClick={onClose}
            className="px-3 text-slate-400 hover:text-white hover:bg-slate-900 cursor-pointer transition-colors"
            title="Close"
            aria-label="Close side panel"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Content Area */}
      <div className={asPage ? 'py-3 text-xs' : 'flex-1 overflow-y-auto p-3 space-y-3 text-xs'}>
        {/* ========================================================================= */}
        {/* TAB 1: AGRI & SOIL (SPRAY, SOIL PHYSICS, DAIRY HEAT STRESS, CHU) */}
        {/* ========================================================================= */}
        {currentTab === 'farm' && (
          <div className={tabBody}>
            {sprayInfo && dairyStress ? (
            <>
            {/* 1. Delta-T & Chemical Spray Window */}
            <div className="p-3 rounded bg-slate-900/90 border border-emerald-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Wind className="w-3.5 h-3.5 text-emerald-400" />
                  Spray conditions
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                    sprayInfo.status === 'OPTIMAL'
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                      : sprayInfo.status === 'DRIFT_RISK' || sprayInfo.status === 'INVERSION_RISK'
                      ? 'bg-rose-950/90 text-rose-300 border-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.3)] animate-pulse'
                      : 'bg-amber-950/90 text-amber-300 border-amber-500'
                  }`}
                >
                  {SPRAY_LABEL[sprayInfo.status]}
                </span>
              </div>

              <div className="flex items-center justify-between bg-slate-950/70 p-2 rounded border border-slate-800">
                <div>
                  <div className="text-xs text-slate-400">Delta-T</div>
                  <div className="text-xl font-bold font-mono text-emerald-400">
                    {sprayInfo.deltaTCelsius}°C
                  </div>
                </div>
                <div className="text-right text-xs space-y-0.5">
                  <div className="text-slate-300">
                    Wind: <span className="text-white font-bold">{wind} km/h</span>
                  </div>
                  <div className="text-slate-300">
                    Humidity: <span className="text-white font-bold">{rh}%</span>
                  </div>
                  <div className="text-slate-300">
                    Air: <span className="text-white font-bold">{temp}°C</span>
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-300 leading-relaxed bg-emerald-950/20 p-2 rounded border border-emerald-500/20">
                {sprayInfo.recommendation}
              </div>
              <UpdatedStamp at={weather?.updatedAt} />
            </div>

            {/* 1b. Spray windows over the next 48 h */}
            <SprayPlannerCard />

            {/* 1c. Field work: manure spreading, winter wheat and field check */}
            <ManureCheckCard />
            <WheatFieldCard />

            {/* 2. Livestock: heat stress (THI) in warm weather, cold stress below 15 °C */}
            {temp! < 15 ? (
              <ColdStressCard tempC={temp!} windKmh={wind!} updatedAt={weather?.updatedAt} />
            ) : (
            <div className="p-3 rounded bg-slate-900/90 border border-blue-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Beef className="w-3.5 h-3.5 text-blue-400" />
                  Livestock heat stress
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                    dairyStress.level === 'COMFORT'
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500'
                      : dairyStress.level === 'MILD_STRESS'
                      ? 'bg-amber-950/90 text-amber-300 border-amber-500'
                      : 'bg-rose-950/90 text-rose-300 border-rose-500 animate-pulse'
                  }`}
                >
                  THI {dairyStress.thi} · {dairyStress.label}
                </span>
              </div>

              <div className="text-xs space-y-1 bg-slate-950/60 p-2 rounded border border-slate-800">
                <div className="text-slate-200">
                  <span className="text-blue-300 font-semibold">Milk yield:</span>{' '}
                  {dairyStress.milkYieldImpact}
                </div>
                <div className="text-slate-300 text-[11px] leading-relaxed">
                  <span className="text-slate-400 font-semibold">In the barn:</span>{' '}
                  {dairyStress.barnVentilationAdvice}
                </div>
              </div>
              <UpdatedStamp at={weather?.updatedAt} />
            </div>
            )}

            </>
            ) : (
              <div className="p-3 rounded bg-slate-900/90 border border-slate-700 text-xs text-slate-400">
                {weatherLoading
                  ? 'Loading live weather…'
                  : 'Live weather is unavailable right now, so spray and livestock advice is paused until readings return.'}
              </div>
            )}

            {/* 3b. Rain totals: last 7 / 30 days and the coming week */}
            <RainfallCard />
            <DryingDaysCard />

            {/* 6. Open-air fire ban status (North Perth notices) */}
            <BurnStatusCard />
            <MoreSection label="More farm info" detail="Soil, heat units, drought map, crop news, ag businesses">
            {/* 3. Soil Physics & Moisture Telemetry */}
            <div className="p-3 rounded bg-slate-900/90 border border-amber-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Thermometer className="w-3.5 h-3.5 text-amber-400" />
                  Soil temperature and moisture
                </span>
                <span className="text-[11px] text-amber-400">Listowel area</span>
              </div>

              {soil ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-slate-950/80 p-1.5 rounded border border-slate-800">
                      <div className="text-[11px] text-slate-400">Surface</div>
                      <div className="text-sm font-bold text-amber-300">{soil.soilTemp0cm}°C</div>
                    </div>
                    <div className="bg-slate-950/80 p-1.5 rounded border border-emerald-500/40">
                      <div className="text-[11px] text-emerald-400 font-semibold">Seedbed (6 cm)</div>
                      <div className="text-sm font-bold text-emerald-300">{soil.soilTemp6cm}°C</div>
                    </div>
                    <div className="bg-slate-950/80 p-1.5 rounded border border-slate-800">
                      <div className="text-[11px] text-slate-400">Roots (18 cm)</div>
                      <div className="text-sm font-bold text-amber-300">{soil.soilTemp18cm}°C</div>
                    </div>
                  </div>

                  <div className="bg-slate-950/80 p-2 rounded border border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-300">
                      <span>Topsoil moisture (0–1 cm)</span>
                      <span className="font-bold text-white">{soil.soilMoisture0to1cm}% vol</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div
                        className="bg-cyan-400 h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, soil.soilMoisture0to1cm * 2)}%` }}
                      ></div>
                    </div>

                    <div className="flex items-center justify-between text-slate-300 pt-1">
                      <span>Seedbed moisture (1–3 cm)</span>
                      <span className="font-bold text-emerald-400">{soil.soilMoisture1to3cm}% vol</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div
                        className="bg-emerald-400 h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, soil.soilMoisture1to3cm * 2)}%` }}
                      ></div>
                    </div>

                    <div className="flex items-center justify-between text-slate-400 pt-1 text-[11px]">
                      <span>VPD: {soil.vpdKpa} kPa</span>
                      <span>FAO-56 ET₀: {soil.et0Mm ?? '—'} mm/day</span>
                    </div>
                  </div>
                  <UpdatedStamp at={agriUpdated.soil} />
                </div>
              ) : (
                <div className="text-center py-2 text-slate-400 text-xs animate-pulse">
                  Loading soil readings…
                </div>
              )}
            </div>

            {/* 4. Ontario Crop Heat Units (CHU) */}
            <div className="p-3 rounded bg-slate-900/90 border border-emerald-500/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sun className="w-3.5 h-3.5 text-yellow-400" />
                  Crop heat units (CHU)
                </span>
                <span className="text-[11px] text-emerald-400 font-bold">Target 2,850</span>
              </div>

              {chuData ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between bg-slate-950/70 p-2 rounded border border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-400">So far this season</div>
                      <div className="text-lg font-bold text-yellow-400">
                        {chuData.accumulatedChu}{' '}
                        <span className="text-xs text-slate-400 font-normal">/ 2,850</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Toward maturity</div>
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

                  <div className="bg-slate-950/60 p-2 rounded border border-slate-800 space-y-0.5 text-[11px]">
                    <div className="text-white font-bold">{chuData.cropPhase}</div>
                    <div className="text-slate-300">{chuData.phaseDescription}</div>
                  </div>
                  <UpdatedStamp at={agriUpdated.chu} />
                </div>
              ) : (
                <div className="text-center py-2 text-slate-400 text-xs animate-pulse">
                  Working out heat units…
                </div>
              )}
            </div>

            {/* 5. AAFC Canadian Drought Monitor Toggle */}
            <div className="p-2.5 rounded bg-slate-900/90 border border-slate-800 flex items-center justify-between">
              <div className="text-xs">
                <div className="text-white font-semibold">Drought map</div>
                <div className="text-slate-400 text-[11px]">Show Agriculture Canada's drought monitor on the map</div>
                {droughtMapDate && (
                  <div className="text-slate-400 text-[11px] font-mono">
                    Latest map: {droughtMapDate.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
                  </div>
                )}
              </div>
              {onToggleDroughtLayer && (
                <button
                  onClick={onToggleDroughtLayer}
                  className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                    isDroughtLayerActive
                      ? 'bg-amber-500 text-slate-950 shadow-[0_0_8px_#f59e0b]'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {isDroughtLayerActive ? 'On' : 'Show'}
                </button>
              )}
            </div>

            {/* 7. Ontario Field Crop News */}
            <CropNewsCard />
              <div className="space-y-2.5">
                <div className="text-[13px] font-semibold text-slate-200 px-1">Ag businesses near North Perth</div>
            <div className="text-xs text-slate-400 px-1">
              Elevators, feed mills, livestock auction and agronomy in and around North Perth, from public business
              listings. Call ahead to confirm hours and services.
              <span className="block text-[11px] text-slate-400 font-mono mt-0.5">Listings checked Nov 28, 2026</span>
            </div>

            {NORTH_PERTH_AGRI_HUBS.map((hub) => (
              <div
                key={hub.id}
                className="p-2.5 rounded bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 transition-colors space-y-1.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="text-white font-bold text-[13px]">{hub.name}</div>
                    <div className="text-[11px] text-emerald-400 font-mono">
                      {hub.category.replace('_', ' ').toLowerCase()} · {hub.town}
                    </div>
                  </div>
                  {onFlyToCoord && (
                    <button
                      onClick={() => onFlyToCoord([hub.lat, hub.lng], 14)}
                      className="px-2 py-0.5 rounded bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold cursor-pointer transition-colors"
                      title="Zoom to location on map"
                    >
                      Show on map
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-300 leading-relaxed">{hub.description}</p>

                <div className="pt-1 border-t border-slate-800/80 text-[11px] text-slate-400 font-mono">
                  {hub.address}
                  {hub.approximatePin && ' · pin approximate'}
                </div>
              </div>
            ))}
              </div>
            </MoreSection>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: GRAIN MARKETS & LOCAL ELEVATOR CASH BIDS */}
        {/* ========================================================================= */}
        {currentTab === 'prices' && (
          <div className={tabBody}>
            {/* Currency FX Benchmark */}
            <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800 text-xs">
              <span className="text-slate-400">US dollar</span>
              <span className="font-bold text-emerald-400 font-mono">
                {usdCadRate !== null ? `1 USD = $${usdCadRate.toFixed(4)} CAD` : 'unavailable'}
                {(fxTime ?? agriUpdated.fx) && (
                  <span className="block text-[11px] text-slate-400 font-normal text-right">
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
                  Cash price calculator
                </span>
                <span className="text-[11px] text-amber-300">CAD per bushel and tonne</span>
              </div>

              {/* Crop Selector */}
              <div className="flex rounded border border-slate-800 overflow-hidden text-xs bg-slate-950">
                <button
                  onClick={() => setSelectedCrop('corn')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'corn' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Corn
                </button>
                <button
                  onClick={() => setSelectedCrop('soy')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'soy' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Soybeans
                </button>
                <button
                  onClick={() => setSelectedCrop('wheat')}
                  className={`flex-1 py-1 font-bold transition-colors cursor-pointer ${
                    selectedCrop === 'wheat' ? 'bg-yellow-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Wheat (SRW)
                </button>
              </div>

              {/* Basis: the user's own elevator's posted basis (no public feed has it) */}
              <div className="space-y-1">
                <label htmlFor={basisInputId} className="text-xs text-slate-400">
                  Your elevator's basis (CAD $/bu)
                </label>
                <input
                  id={basisInputId}
                  type="number"
                  step="0.05"
                  placeholder="From your elevator's bid sheet"
                  value={activeBasis ?? ''}
                  onChange={(e) => setActiveBasis(e.target.value === '' ? null : Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[13px] text-slate-200 font-mono focus:outline-none"
                />
                <p className="text-[11px] text-slate-400">Basis differs by elevator, crop and delivery month. Saved in this browser.</p>
              </div>

              {/* Price Calculation Output */}
              <div className="p-2.5 rounded bg-slate-950/90 border border-emerald-500/30 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Futures (USD)</span>
                  <span className="font-bold text-white font-mono">
                    {activeCbotPrice !== null ? `$${activeCbotPrice.toFixed(2)} / bu` : 'unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Your basis (CAD)</span>
                  <span className="font-bold text-amber-300 font-mono">
                    {activeBasis !== null ? `${activeBasis >= 0 ? '+' : '-'}$${Math.abs(activeBasis).toFixed(2)} / bu` : 'not entered'}
                  </span>
                </div>
                <div className="border-t border-slate-800 pt-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400">Est. cash price</span>
                  {cashPricing ? (
                    <div className="text-right">
                      <span className="text-base font-bold text-emerald-300 font-mono">
                        ${cashPricing.cashCadPerBu.toFixed(2)}{' '}
                        <span className="text-xs text-slate-400 font-normal">CAD/bu</span>
                      </span>
                      <div className="text-[11px] text-slate-400">
                        ${cashPricing.cashCadPerTonne.toFixed(2)} CAD/tonne
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400 text-right">
                      {activeBasis === null ? 'Enter your basis' : 'Live prices unavailable'}
                    </span>
                  )}
                </div>
              </div>

              {/* Quick Field Revenue Estimator */}
              <div className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold text-slate-300">
                  <span>Field revenue estimate</span>
                  <span className="text-emerald-400 font-mono">
                    {estimatedRevenueCad !== null ? `$${estimatedRevenueCad.toLocaleString()} CAD` : '-'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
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
                    <label className="text-slate-400">Yield (bu/ac):</label>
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
              <p className="text-[11px] text-slate-400">Futures quotes are delayed about 10 minutes. Checked {agriUpdated.markets ? formatUpdated(agriUpdated.markets) : '—'}</p>
            </div>

            {/* Live CBOT / CME Commodity Futures */}
            <div className="p-3 rounded bg-slate-900/90 border border-slate-800 shadow-sm space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  Futures prices
                </span>
                <span className="text-[11px] text-slate-400">Delayed ~10 min</span>
              </div>

              {commodities.length > 0 ? (
                (
                  [
                    ['grain', 'Grain'],
                    ['livestock', 'Livestock and milk'],
                  ] as const
                ).map(([group, heading]) => {
                  const rows = commodities.filter((c) => c.group === group);
                  if (rows.length === 0) return null;
                  return (
                    <div key={group} className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-300 pt-1">{heading}</div>
                      {rows.map((c) => (
                        <div
                          key={c.symbol}
                          className="flex items-center justify-between p-1.5 rounded bg-slate-950/70 border border-slate-800 text-xs"
                        >
                          <div>
                            <div className="text-white font-bold">{c.name}</div>
                            <div className="text-[11px] text-slate-400">
                              {c.exchange}
                              {c.contract && ` · ${c.contract} contract`}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-slate-200 font-mono">
                              US${c.price.toFixed(2)} <span className="text-[11px] text-slate-400">{c.unit}</span>
                            </div>
                            {usdCadRate !== null && (
                              <div className="text-[11px] text-slate-400">
                                about C${(c.price * usdCadRate).toFixed(2)}
                              </div>
                            )}
                            <div
                              className={`text-[11px] font-mono font-semibold ${
                                c.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {c.changePercent >= 0 ? '+' : ''}
                              {c.changePercent.toFixed(2)}%
                            </div>
                            {c.marketTime && (
                              <div className="text-[10px] text-slate-400 font-mono">as of {formatUpdated(c.marketTime)}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-2 text-slate-400 text-xs">Loading prices…</div>
              )}
              <p className="text-[11px] text-slate-400">
                Futures quotes are delayed about 10 minutes. % change is since the previous day's settle. Canadian dollar figures are the US
                price converted at today's rate, not a local cash price. Class III milk is a US price; Ontario milk is priced by Dairy Farmers of
                Ontario.
              </p>
              <UpdatedStamp at={agriUpdated.markets} label="Checked" />
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: LOCAL WEATHER & MAITLAND RIVER DRAINAGE */}
        {/* ========================================================================= */}
        {currentTab === 'weather' && (
          <div className={tabBody}>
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
                <div className="flex items-center justify-between font-bold text-[13px] mb-1">
                  <span className="flex items-center gap-1.5">
                    <CloudLightning className="w-3.5 h-3.5 text-cyan-400" />
                    {alert.title}
                  </span>
                  <span className="text-[11px] px-1 rounded bg-slate-950/80 border border-slate-700 font-mono">
                    {alert.issuedTime}
                  </span>
                </div>
                <p className={`text-xs text-slate-300/90 leading-relaxed whitespace-pre-line ${alert.source === 'ECCC' ? 'line-clamp-6' : ''}`}>
                  {alert.description}
                </p>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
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
            {weather && <WeatherNowCard weather={weather} hideNow={asPage} />}

            {/* School bus delays/cancellations (HPSTS) — weather-driven, so it lives with the weather */}
            <SchoolBusCard />
            <Highways511Card report={ontario511} />

            {/* Hydro One outages around North Perth */}
            <PowerOutagesCard onFlyToCoord={onFlyToCoord} />

            {/* North Perth road, water and construction notices */}
            <MunicipalNoticesCard />

            <MoreSection label="More local info" detail="Air quality, river levels and flood messages">
            {/* Environment Canada air quality (smoke, ozone, particles) */}
            <AirQualityCard />

            {/* Maitland Valley Watershed & Tile Drainage Gauge */}
            <div className="p-3 rounded bg-slate-900/90 border border-cyan-500/40 shadow-sm space-y-2">
              <MvcaNoticeBlock />

              {/* Water Levels for drainage monitoring */}
              <div className="space-y-1.5 pt-1.5 border-t border-slate-800/80 text-xs">
                <div className="text-slate-400 font-semibold text-[11px]">
                  River levels
                </div>
                {riverGauges.map((g) => (
                  <div key={g.stationId} className="flex items-center justify-between p-1.5 rounded bg-slate-950/60 border border-slate-800">
                    <span className="text-slate-300 truncate max-w-[170px]" title={g.stationName}>
                      {g.stationName.replace('Middle Maitland River', 'Mid-Maitland').replace('Maitland River', 'Maitland')}
                    </span>
                    <span className="font-bold text-white font-mono text-right">
                      {g.waterLevelMeters.toFixed(2)}m <span className="text-slate-400 font-normal">({g.dischargeM3s.toFixed(2)} m³/s)</span>
                      <span className="block text-[10px] text-slate-400 font-normal">Reading {formatUpdated(g.timestamp)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
            </MoreSection>
          </div>
        )}

      </div>
    </aside>
  );
};
