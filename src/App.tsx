import React, { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { LayerControlPanel } from './components/LayerControlPanel';
import { RightIntelPanel } from './components/RightIntelPanel';
import { DroughtLegend } from './components/DroughtLegend';
import { FarmerDashboard } from './components/FarmerDashboard';
import { SpaceWeatherBar } from './components/SpaceWeatherBar';

const MapView = lazy(() => import('./components/Map').then((m) => ({ default: m.MapView })));
const GodsEye3DView = lazy(() => import('./components/GodsEye3DView').then((m) => ({ default: m.GodsEye3DView })));
const AgriFuelModal = lazy(() => import('./components/AgriFuelModal').then((m) => ({ default: m.AgriFuelModal })));
const MunicipalRoadsModal = lazy(() => import('./components/MunicipalRoadsModal').then((m) => ({ default: m.MunicipalRoadsModal })));
import {
  ActiveLayers,
  FlightData,
  RiverGaugeData,
  WeatherTelemetry,
  OpticMode,
  TrafficCamera,
} from './services/types';
import { fetchLiveLakeHuronVessels, MaritimeVessel } from './services/maritime';
import {
  fetchLiveFlights,
  fetchRiverGauges,
  fetchWeatherTelemetry,
  fetchTrafficCameras,
  NORTH_PERTH_COORDS,
} from './services/api';
import { fetchAuroraKp, fetchLiveIss, AuroraData, IssTelemetry } from './services/space';
import { calculateSquallTrajectory, SquallTrajectory } from './services/squall';
import {
  fetchLiveEarthquakes,
  SeismicEvent,
} from './services/hazards';
import { fetchLiveMilitaryFlights, MilitaryFlight } from './services/godseye';
import { Activity, CloudSun, Layers, Orbit, Sprout, Construction, Crosshair, Map as MapIcon } from 'lucide-react';
import { readSharedView } from './services/shareLink';
import { GOOGLE_MAPS_KEY } from './services/google3dTiles';

// A shared link (#view=3d&cam=…&layers=…) opens with the sender's view, layers and sensor look
const SHARED_VIEW = readSharedView();

// Layer visibility - Farm & Agrometeorology defaults
const DEFAULT_LAYERS: ActiveLayers = {
  towns: true,
  agriHubs: true,
  cams: true,
  radar: true,
  squall: true,
  flights: true,
  military: false,
  river: false,
  weather: true,
  maritime: false,
  helipad: true,
  seismic: false,
  drought: false,
  satellites: false,
  lightning: false,
  clouds: false,
  wind: false,
  fires: false,
};

const initialLayers = (): ActiveLayers => {
  const shared = SHARED_VIEW?.layers;
  if (!shared) return DEFAULT_LAYERS;
  return Object.fromEntries(Object.keys(DEFAULT_LAYERS).map((k) => [k, shared.includes(k as keyof ActiveLayers)])) as unknown as ActiveLayers;
};

export function App() {
  const [isMapsActive, setIsMapsActive] = useState<boolean>(Boolean(SHARED_VIEW));
  const [isAgriModalOpen, setIsAgriModalOpen] = useState<boolean>(false);
  const [isRoadsModalOpen, setIsRoadsModalOpen] = useState<boolean>(false);
  const closeRoadsModal = useCallback(() => setIsRoadsModalOpen(false), []);
  const [viewDimension, setViewDimension] = useState<'2d' | '3d' | 'town'>(
    SHARED_VIEW?.view === '2d' ? '2d' : '3d'
  );
  const townIframeRef = React.useRef<HTMLIFrameElement | null>(null);

  // Desktop sidebars visibility state (Right panel defaults to true for Agricultural operations!)
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState<boolean>(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(true);
  const [rightPanelTab, setRightPanelTab] = useState<'agri' | 'markets' | 'weather' | 'hubs'>('agri');

  // Trigger map canvas resize recalculation when panels open or close
  useEffect(() => {
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 150);
    return () => clearTimeout(timer);
  }, [isLeftPanelOpen, isRightPanelOpen]);

  // Mobile drawer states: 'none' | 'layers' | 'intel'
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'layers' | 'intel'>('none');

  const [layers, setLayers] = useState<ActiveLayers>(initialLayers);

  const [radarOpacity, setRadarOpacity] = useState<number>(0.65);
  // Store selection by id and resolve against the latest feed so track-lock and details stay live
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);
  const [selectedVesselId, setSelectedVesselId] = useState<number | null>(null);
  const [opticMode, setOpticMode] = useState<OpticMode>(SHARED_VIEW?.optic ?? 'normal');

  // Live Data states (empty initial state - strictly no simulated baseline)
  const [flights, setFlights] = useState<FlightData[]>([]);
  const [vessels, setVessels] = useState<MaritimeVessel[]>([]);
  const [milFlights, setMilFlights] = useState<MilitaryFlight[]>([]);
  const [riverGauges, setRiverGauges] = useState<RiverGaugeData[]>([]);
  const [weather, setWeather] = useState<WeatherTelemetry | null>(null);
  const [weatherChecked, setWeatherChecked] = useState(false); // false until the first weather answer (or failure)
  const [aurora, setAurora] = useState<AuroraData | null>(null);
  const [iss, setIss] = useState<IssTelemetry | null>(null);
  const [squallTrajectory, setSquallTrajectory] = useState<SquallTrajectory | null>(null);
  const [earthquakes, setEarthquakes] = useState<SeismicEvent[]>([]);
  const [cameras, setCameras] = useState<TrafficCamera[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Push live Oracle telemetry (river gauge, ADS-B planes, wind/clouds & cams) into Town 3D
  const sendTownSync = useCallback(() => {
    const win = townIframeRef.current?.contentWindow;
    if (!win || !isMapsActive || viewDimension !== 'town') return;
    const primaryGauge = riverGauges.find((g) => g.stationId === '02FE003') ?? riverGauges[0] ?? null;
    const nearbyPlanes = [
      ...flights.map((f) => ({
        callsign: f.callsign,
        latitude: f.latitude,
        longitude: f.longitude,
        altitudeMeters: f.altitudeMeters,
        velocityKmh: f.velocityKmh,
        trackHeading: f.trackHeading,
        distanceKmToListowel: f.distanceKmToListowel,
      })),
      ...milFlights.map((m) => ({
        callsign: m.callsign || m.aircraftType || 'MIL',
        latitude: m.latitude,
        longitude: m.longitude,
        altitudeMeters: m.altitudeFeet != null ? m.altitudeFeet * 0.3048 : null,
        velocityKmh: m.speedKnots != null ? m.speedKnots * 1.852 : null,
        trackHeading: m.headingDeg ?? null,
        distanceKmToListowel: m.distanceKmToListowel ?? 99,
      })),
    ]
      .filter((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
      .sort((a, b) => (a.distanceKmToListowel ?? 99) - (b.distanceKmToListowel ?? 99))
      .slice(0, 12);
    const localCam = cameras.slice(0, 3).map((c) => ({
      name: c.name,
      highway: c.highway,
      imageUrl: c.imageUrl,
    }));

    win.postMessage(
      {
        type: 'ORACLE_LIVE_SYNC',
        weather: weather
          ? {
              temperatureC: weather.temperatureC,
              conditionLabel: weather.conditionLabel,
              windSpeedKmh: weather.windSpeedKmh,
              windDirectionDeg: weather.windDirectionDeg,
              cloudCoverPercent: weather.cloudCoverPercent,
              isDay: weather.isDay,
            }
          : null,
        river: primaryGauge
          ? {
              stationId: primaryGauge.stationId,
              waterLevelMeters: primaryGauge.waterLevelMeters,
              dischargeM3s: primaryGauge.dischargeM3s,
              trend: primaryGauge.trend,
            }
          : null,
        flights: nearbyPlanes,
        cameras: localCam,
        mapsKey: GOOGLE_MAPS_KEY ?? null,
      },
      '*'
    );
  }, [viewDimension, weather, riverGauges, flights, milFlights, cameras]);

  useEffect(() => {
    sendTownSync();
  }, [sendTownSync]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'TOWN_READY') sendTownSync();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [sendTownSync]);

  const selectedFlight = useMemo(
    () => (selectedFlightId ? flights.find((f) => f.icao24 === selectedFlightId) ?? null : null),
    [flights, selectedFlightId]
  );
  const selectedVessel = useMemo(
    () => (selectedVesselId !== null ? vessels.find((v) => v.mmsi === selectedVesselId) ?? null : null),
    [vessels, selectedVesselId]
  );
  const handleSelectVessel = useCallback((vessel: MaritimeVessel | null) => {
    setSelectedVesselId(vessel ? vessel.mmsi : null);
  }, []);

  // Load all live feeds. Each feed is shown as soon as it arrives, so one slow source (ISS, military
  // flights) no longer holds back the weather and everything else; a failed feed keeps its last data.
  const refreshAllFeeds = useCallback(async () => {
    setIsRefreshing(true);
    const feed = <T,>(load: () => Promise<T>, apply: (value: T) => void) =>
      load().then(apply, (err) => console.warn('Live feed unavailable:', err));

    const coreFeeds = [
      feed(fetchRiverGauges, setRiverGauges),
      feed(fetchWeatherTelemetry, (weatherData) => {
        setWeather(weatherData);
        setSquallTrajectory(
          weatherData
            ? calculateSquallTrajectory(weatherData.windDirectionDeg, weatherData.windSpeedKmh, weatherData.temperatureC)
            : null
        );
      }).finally(() => setWeatherChecked(true)),
      feed(fetchTrafficCameras, setCameras),
    ];

    const advancedFeeds =
      isMapsActive
        ? [
            feed(fetchLiveFlights, setFlights),
            feed(fetchAuroraKp, setAurora),
            feed(fetchLiveIss, setIss),
            feed(fetchLiveEarthquakes, setEarthquakes),
            feed(fetchLiveLakeHuronVessels, setVessels),
            feed(fetchLiveMilitaryFlights, setMilFlights),
          ]
        : [];

    await Promise.all([...coreFeeds, ...advancedFeeds]);
    setIsRefreshing(false);
  }, [isMapsActive]);

  useEffect(() => {
    refreshAllFeeds();
    const interval = setInterval(() => {
      if (!document.hidden) refreshAllFeeds();
    }, 20000);
    return () => clearInterval(interval);
  }, [refreshAllFeeds]);

  const handleToggleLayer = (key: keyof ActiveLayers) => {
    setLayers((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleRecenter = () => {
    window.location.reload();
  };

  const handleSelectFlight = (flight: FlightData | null) => {
    setSelectedFlightId(flight ? flight.icao24 : null);
    if (flight) {
      setMobileDrawer('none');
    }
  };

  const handleTrackIss = () => {
    if (iss) {
      setLayers((prev) => ({ ...prev, satellites: true }));
      window.dispatchEvent(
        new CustomEvent('focus-coordinates', {
          detail: { coords: [iss.latitude, iss.longitude], zoom: 4 },
        })
      );
    }
  };

  const activeLayersCount = Object.values(layers).filter(Boolean).length;

  const criticalAlert = useMemo(() => {
    const ornge = flights.find((f) => f.callsign.includes('ORNGE') || f.callsign.includes('MEDEVAC'));
    if (ornge && ornge.distanceKmToListowel < 25) {
      return `ORNGE AIRCRAFT NEARBY // ${ornge.distanceKmToListowel}KM`;
    }
    if (weather && weather.windGustsKmh >= 60) {
      return `HIGH WIND GUSTS: ${weather.windGustsKmh} KM/H`;
    }
    return null;
  }, [flights, weather]);

  const handleApplyPreset = (preset: 'all' | 'weather' | 'rivers' | 'airspace') => {
    if (preset === 'all') {
      setLayers({
        towns: true,
        agriHubs: true,
        cams: true,
        radar: true,
        squall: true,
        flights: true,
        military: true,
        river: true,
        weather: true,
        maritime: true,
        helipad: true,
        seismic: true,
        drought: false,
        satellites: true,
        lightning: true,
        clouds: true,
        wind: true,
        fires: true,
      });
    } else if (preset === 'weather') {
      setLayers({
        towns: true,
        agriHubs: true,
        cams: true,
        radar: true,
        squall: true,
        flights: false,
        military: false,
        river: true,
        weather: true,
        maritime: false,
        helipad: false,
        seismic: false,
        drought: false,
        satellites: false,
        lightning: true,
        clouds: true,
        wind: true,
        fires: false,
      });
    } else if (preset === 'rivers') {
      setLayers({
        towns: true,
        agriHubs: true,
        cams: true,
        radar: true,
        squall: false,
        flights: false,
        military: false,
        river: true,
        weather: true,
        maritime: false,
        helipad: true,
        seismic: false,
        drought: false,
        satellites: false,
        lightning: false,
        clouds: false,
        wind: false,
        fires: false,
      });
    } else if (preset === 'airspace') {
      setLayers({
        towns: true,
        agriHubs: false,
        cams: false,
        radar: false,
        squall: false,
        flights: true,
        military: true,
        river: false,
        weather: false,
        maritime: true,
        helipad: true,
        seismic: false,
        drought: false,
        satellites: true,
        lightning: false,
        clouds: false,
        wind: false,
        fires: false,
      });
    }
  };

  const mapsWorkspace = (
    <div className="flex flex-col flex-1 min-h-0 w-full overflow-hidden bg-[#070a11] text-slate-100 select-none">
      {/* Slim Unified Maps Toolbar (2D | 3D | Town + Layers + Tools + Intel) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-950/95 border-b border-cyan-500/25 flex-shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex items-center bg-black/80 rounded-lg border border-cyan-500/40 p-0.5 text-[11px] font-mono">
            <button
              onClick={() => setViewDimension('2d')}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                viewDimension === '2d'
                  ? 'bg-cyan-500 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              2D Map
            </button>
            <button
              onClick={() => setViewDimension('3d')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                viewDimension === '3d'
                  ? 'bg-cyan-500 text-black'
                  : 'text-cyan-300 hover:text-white'
              }`}
            >
              <Orbit className="w-3.5 h-3.5" />
              <span>3D Globe</span>
            </button>
            <button
              onClick={() => setViewDimension('town')}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                viewDimension === 'town'
                  ? 'bg-emerald-500 text-black'
                  : 'text-emerald-300 hover:text-white'
              }`}
            >
              Listowel 3D Town
            </button>
          </div>

          {viewDimension !== 'town' && (
            <button
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileDrawer((prev) => (prev === 'layers' ? 'none' : 'layers'));
                } else {
                  setIsLeftPanelOpen((prev) => !prev);
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                isLeftPanelOpen
                  ? 'bg-cyan-500 border-cyan-400 text-black'
                  : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-300'
              }`}
              title="Toggle Map Layers"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>LAYERS</span>
              <span className="opacity-80">{activeLayersCount}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0 font-mono text-[11px]">
          <button
            onClick={() => setIsAgriModalOpen(true)}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/90 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 cursor-pointer"
            title="Delta-T Spraying Window & Grain Bids"
          >
            <Sprout className="w-3.5 h-3.5" />
            <span>Agri</span>
          </button>
          <button
            onClick={() => setIsRoadsModalOpen(true)}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-950/90 hover:bg-amber-900 border border-amber-500/40 text-amber-300 cursor-pointer"
            title="Municipal road closures & restrictions"
          >
            <Construction className="w-3.5 h-3.5" />
            <span>Roads</span>
          </button>
          <div className="hidden xl:block">
            <SpaceWeatherBar aurora={aurora} iss={iss} onTrackIss={handleTrackIss} />
          </div>
          {viewDimension !== 'town' && (
            <>
              <button
                onClick={handleRecenter}
                title="Recenter Map on Listowel"
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-cyan-400 border border-slate-800 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setMobileDrawer((prev) => (prev === 'intel' ? 'none' : 'intel'));
                  } else {
                    setIsRightPanelOpen((prev) => !prev);
                  }
                }}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                  isRightPanelOpen
                    ? 'bg-cyan-950 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                }`}
                title="Toggle Telemetry & Intel Sidebar"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">INTEL</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* DESKTOP Left Layer Control (Collapsible for Full Map Clarity) */}
        {isLeftPanelOpen && viewDimension !== 'town' && (
          <div className="hidden lg:flex flex-shrink-0 animate-slide-right transition-all">
            <LayerControlPanel
              layers={layers}
              onToggleLayer={handleToggleLayer}
              radarOpacity={radarOpacity}
              onChangeRadarOpacity={setRadarOpacity}
              flightCount={flights.length}
              vesselCount={vessels.length}
              milFlightCount={milFlights.length}
              camCount={cameras.length}
              opticMode={opticMode}
              onChangeOpticMode={setOpticMode}
              onClose={() => setIsLeftPanelOpen(false)}
            />
          </div>
        )}

        {/* Central Tactical Viewport (3D God's Eye or 2D Map) */}
        <main className="flex-1 relative h-full w-full overflow-hidden">
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-[#070a11] font-mono text-xs text-cyan-400">
                INITIALIZING VIEWPORT...
              </div>
            }
          >
            {viewDimension === 'town' ? (
              <iframe
                ref={townIframeRef}
                key="listowel-town-3d"
                onLoad={sendTownSync}
                src={`/listowel-world/index.html?embedded=1${
                  weather
                    ? `&temp=${encodeURIComponent(String(weather.temperatureC))}&cond=${encodeURIComponent(weather.conditionLabel)}`
                    : ''
                }`}
                title="Listowel 3D Town Explorer"
                className="w-full h-full border-0 bg-[#0d1a16]"
                allow="fullscreen"
              />
            ) : viewDimension === '3d' ? (
              <GodsEye3DView
                layers={layers}
                flights={flights}
                riverGauges={riverGauges}
                selectedFlight={selectedFlight}
                onSelectFlight={handleSelectFlight}
                radarOpacity={radarOpacity}
                iss={iss}
                vessels={vessels}
                opticMode={opticMode}
                selectedVessel={selectedVessel}
                onSelectVessel={handleSelectVessel}
                milFlights={milFlights}
                cameras={cameras}
                squallTrajectory={squallTrajectory}
                earthquakes={earthquakes}
              />
            ) : (
              <MapView
                layers={layers}
                flights={flights}
                riverGauges={riverGauges}
                selectedFlight={selectedFlight}
                onSelectFlight={handleSelectFlight}
                radarOpacity={radarOpacity}
                squallTrajectory={squallTrajectory}
                iss={iss}
                earthquakes={earthquakes}
                onApplyPreset={handleApplyPreset}
                vessels={vessels}
                opticMode={opticMode}
                onChangeOpticMode={setOpticMode}
                selectedVessel={selectedVessel}
                onSelectVessel={handleSelectVessel}
                milFlights={milFlights}
                cameras={cameras}
                onSwitchTo3D={() => setViewDimension('3d')}
              />
            )}
          </Suspense>

          {/* Drought layer legend (both map views) */}
          {layers.drought && (
            <div className="absolute left-3 top-14 sm:top-28 z-10 pointer-events-none">
              <DroughtLegend />
            </div>
          )}

          {/* Quick Floating Weather Trigger (map views only; LAYERS moved to header, others removed) */}
          {(viewDimension === '2d' || viewDimension === '3d') && (
          <div className="absolute bottom-3 sm:bottom-auto sm:top-14 right-3 z-20 flex items-center justify-end gap-2 pointer-events-none">
            {/* Right Buttons: Floating Weather & Sitrep Trigger */}
            <div className="pointer-events-auto">
              {/* Always shown below lg (desktop panel is hidden there); on desktop only when the panel is closed */}
              <button
                  onClick={() => {
                    setRightPanelTab('weather');
                    if (window.innerWidth < 1024) {
                      setMobileDrawer('intel');
                    } else {
                      setIsRightPanelOpen(true);
                    }
                  }}
                  className={`${isRightPanelOpen ? 'flex lg:hidden' : 'flex'} items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-cyan-500/50 text-slate-200 font-mono text-xs shadow-xl backdrop-blur-md active:scale-95 transition-all cursor-pointer`}
                  title="Open Live Weather & Telemetry Sidebar"
                >
                  <CloudSun className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                  <span className="text-cyan-300 font-bold">{weather?.temperatureC ?? '--'}°C</span>
                  <span className="text-slate-400 text-[11px] hidden sm:inline">{weather?.conditionLabel ?? 'Weather'}</span>
                  <span className="hidden sm:inline text-[10px] text-cyan-400 font-bold">◀ INTEL</span>
                </button>
            </div>
          </div>
          )}
        </main>

        {/* DESKTOP Right Intel Panel (Collapsible for Full Map Clarity) */}
        {isRightPanelOpen && viewDimension !== 'town' && (
          <div className="hidden lg:flex flex-shrink-0 animate-slide-left transition-all">
            <RightIntelPanel
              weather={weather}
              weatherLoading={!weatherChecked}
              riverGauges={riverGauges}
              flights={flights}
              earthquakes={earthquakes}
              selectedFlight={selectedFlight}
              onSelectFlight={handleSelectFlight}
              onOpenAgriModal={() => setIsAgriModalOpen(true)}
              vessels={vessels}
              selectedVessel={selectedVessel}
              onSelectVessel={handleSelectVessel}
              milFlights={milFlights}
              onClose={() => setIsRightPanelOpen(false)}
              activeTab={rightPanelTab}
              onChangeTab={setRightPanelTab}
              isDroughtLayerActive={Boolean(layers.drought)}
              onToggleDroughtLayer={() => handleToggleLayer('drought')}
            />
          </div>
        )}

        {/* MOBILE Slide-out Drawer: Layers */}
        {mobileDrawer === 'layers' && (
          <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
            <div className="absolute inset-0" onClick={() => setMobileDrawer('none')} />
            <div className="relative z-50 w-full max-h-[80dvh] flex flex-col bg-slate-950 border-t border-cyan-500/40 shadow-2xl animate-slide-up rounded-t-xl overflow-hidden">
              <div className="flex-1 overflow-y-auto [&>aside]:w-full [&>aside]:border-0">
                <LayerControlPanel
                  layers={layers}
                  onToggleLayer={handleToggleLayer}
                  radarOpacity={radarOpacity}
                  onChangeRadarOpacity={setRadarOpacity}
                  flightCount={flights.length}
                  vesselCount={vessels.length}
                  milFlightCount={milFlights.length}
              camCount={cameras.length}
              opticMode={opticMode}
              onChangeOpticMode={setOpticMode}
                  onClose={() => setMobileDrawer('none')}
                />
              </div>
            </div>
          </div>
        )}

        {/* MOBILE Slide-out Drawer: Intel & Airspace */}
        {mobileDrawer === 'intel' && (
          <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
            <div className="absolute inset-0" onClick={() => setMobileDrawer('none')} />
            <div className="relative z-50 w-full max-h-[82dvh] flex flex-col bg-slate-950 border-t border-amber-500/40 shadow-2xl animate-slide-up rounded-t-xl overflow-hidden">
              <div className="flex-1 overflow-y-auto [&>aside]:w-full [&>aside]:border-0">
                <RightIntelPanel
                  weather={weather}
                  weatherLoading={!weatherChecked}
                  riverGauges={riverGauges}
                  flights={flights}
                  earthquakes={earthquakes}
                  selectedFlight={selectedFlight}
                  onSelectFlight={handleSelectFlight}
                  onOpenAgriModal={() => {
                    setMobileDrawer('none');
                    setIsAgriModalOpen(true);
                  }}
                  vessels={vessels}
                  selectedVessel={selectedVessel}
                  onSelectVessel={handleSelectVessel}
                  milFlights={milFlights}
                  onClose={() => setMobileDrawer('none')}
                  activeTab={rightPanelTab}
                  onChangeTab={setRightPanelTab}
                  isDroughtLayerActive={Boolean(layers.drought)}
                  onToggleDroughtLayer={() => handleToggleLayer('drought')}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <FarmerDashboard
        weather={weather}
        weatherLoading={!weatherChecked}
        riverGauges={riverGauges}
        cameras={cameras}
        isRefreshing={isRefreshing}
        onRefresh={refreshAllFeeds}
        onOpenRoadsModal={() => setIsRoadsModalOpen(true)}
        mapsSlot={mapsWorkspace}
        initialView={SHARED_VIEW ? 'maps' : 'dashboard'}
        onMapsActiveChange={setIsMapsActive}
        radarLayers={layers}
        radarOpacity={radarOpacity}
        radarLayersOpen={isLeftPanelOpen}
        onToggleRadarLayers={() => setIsLeftPanelOpen((prev) => !prev)}
        radarLayersPanel={
          <LayerControlPanel
            layers={layers}
            onToggleLayer={handleToggleLayer}
            radarOpacity={radarOpacity}
            onChangeRadarOpacity={setRadarOpacity}
            flightCount={flights.length}
            vesselCount={vessels.length}
            milFlightCount={milFlights.length}
            camCount={cameras.length}
            opticMode={opticMode}
            onChangeOpticMode={setOpticMode}
            onClose={() => setIsLeftPanelOpen(false)}
          />
        }
      />
      <Suspense fallback={null}>
        {isRoadsModalOpen && (
          <MunicipalRoadsModal isOpen={isRoadsModalOpen} onClose={closeRoadsModal} />
        )}
        {isAgriModalOpen && (
          <AgriFuelModal
            isOpen={isAgriModalOpen}
            onClose={() => setIsAgriModalOpen(false)}
            weather={weather}
            weatherLoading={!weatherChecked}
            isDroughtLayerActive={Boolean(layers.drought)}
            onToggleDroughtLayer={() => handleToggleLayer('drought')}
          />
        )}
      </Suspense>
    </>
  );
}

export default App;
