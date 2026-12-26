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

// Layer visibility - Clean Radar defaults (town names + weather/radar only)
const DEFAULT_LAYERS: ActiveLayers = {
  towns: true,
  agriHubs: false,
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

const LAYERS_STORAGE_KEY = 'np_map_layers_v2';
const RADAR_OPACITY_STORAGE_KEY = 'np_radar_opacity_v1';
const OPTIC_MODE_STORAGE_KEY = 'np_optic_mode_v1';

const initialLayers = (): ActiveLayers => {
  const shared = SHARED_VIEW?.layers;
  if (shared) {
    return Object.fromEntries(
      Object.keys(DEFAULT_LAYERS).map((k) => [k, shared.includes(k as keyof ActiveLayers)])
    ) as unknown as ActiveLayers;
  }
  try {
    const raw = localStorage.getItem(LAYERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActiveLayers>;
      if (parsed && typeof parsed === 'object') {
        const merged: ActiveLayers = { ...DEFAULT_LAYERS };
        for (const k of Object.keys(DEFAULT_LAYERS) as (keyof ActiveLayers)[]) {
          if (typeof parsed[k] === 'boolean') merged[k] = parsed[k] as boolean;
        }
        return merged;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LAYERS;
};

const initialRadarOpacity = (): number => {
  try {
    const v = Number(localStorage.getItem(RADAR_OPACITY_STORAGE_KEY));
    if (Number.isFinite(v) && v >= 0.1 && v <= 1) return v;
  } catch {}
  return 0.65;
};

const initialOpticMode = (): OpticMode => {
  if (SHARED_VIEW?.optic) return SHARED_VIEW.optic;
  // Clear any legacy persisted filter so the 2D radar map always opens readable in standard colour
  try {
    localStorage.removeItem(OPTIC_MODE_STORAGE_KEY);
  } catch {}
  return 'normal';
};

export function App() {
  const [isMapsActive, setIsMapsActive] = useState<boolean>(Boolean(SHARED_VIEW));
  const [isAgriModalOpen, setIsAgriModalOpen] = useState<boolean>(false);
  const [isRoadsModalOpen, setIsRoadsModalOpen] = useState<boolean>(false);
  const closeRoadsModal = useCallback(() => setIsRoadsModalOpen(false), []);
  const [mapMode, setMapMode] = useState<'2d' | '3d' | 'town'>(() => {
    if (SHARED_VIEW?.view === '3d') return '3d';
    try {
      const saved = localStorage.getItem('np_maps_submode_v1');
      if (saved === '2d' || saved === '3d' || saved === 'town') return saved;
    } catch {}
    return '2d';
  });
  useEffect(() => {
    try {
      localStorage.setItem('np_maps_submode_v1', mapMode);
    } catch {}
  }, [mapMode]);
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

  const [radarOpacity, setRadarOpacity] = useState<number>(initialRadarOpacity);
  // Store selection by id and resolve against the latest feed so track-lock and details stay live
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);
  const [selectedVesselId, setSelectedVesselId] = useState<number | null>(null);
  const [opticMode, setOpticMode] = useState<OpticMode>(initialOpticMode);

  // Persist user's selected layers and radar opacity across refreshes
  // (Optic filter stays session-only so maps always open clearly in standard colour)
  useEffect(() => {
    try {
      localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(layers));
    } catch {}
  }, [layers]);

  useEffect(() => {
    try {
      localStorage.setItem(RADAR_OPACITY_STORAGE_KEY, String(radarOpacity));
    } catch {}
  }, [radarOpacity]);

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
    if (!win || !isMapsActive || mapMode !== 'town') return;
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
  }, [isMapsActive, weather, riverGauges, flights, milFlights, cameras]);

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
        agriHubs: false,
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
    <div
      className="flex flex-col flex-1 min-h-0 w-full overflow-hidden select-none"
      style={{ backgroundColor: 'var(--np-bg)', color: 'var(--np-ink)' }}
    >
      {/* Clean Merged Maps & Radar Strip (2D Radar | 3D Globe + Layers + Agri + Roads) */}
      <div
        className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b flex-shrink-0 flex-wrap"
        style={{
          backgroundColor: 'var(--np-surface)',
          borderColor: 'var(--np-border)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="flex items-center p-0.5 rounded-lg border text-xs font-bold"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
            }}
          >
            <button
              onClick={() => setMapMode('2d')}
              className="px-3 py-1 rounded-md cursor-pointer transition-all"
              style={
                mapMode === '2d'
                  ? {
                      backgroundColor: 'var(--np-surface)',
                      color: 'var(--np-accent)',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                    }
                  : { color: 'var(--np-muted)' }
              }
            >
              2D Radar
            </button>
            <button
              onClick={() => setMapMode('3d')}
              className="px-3 py-1 rounded-md cursor-pointer transition-all"
              style={
                mapMode === '3d'
                  ? {
                      backgroundColor: 'var(--np-surface)',
                      color: 'var(--np-accent)',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                    }
                  : { color: 'var(--np-muted)' }
              }
            >
              3D Globe
            </button>
            <button
              onClick={() => setMapMode('town')}
              className="px-3 py-1 rounded-md cursor-pointer transition-all"
              style={
                mapMode === 'town'
                  ? {
                      backgroundColor: 'var(--np-surface)',
                      color: 'var(--np-accent)',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                    }
                  : { color: 'var(--np-muted)' }
              }
            >
              3D Town
            </button>
          </div>
          <span className="hidden md:inline text-xs font-medium truncate" style={{ color: 'var(--np-muted)' }}>
            {mapMode === '2d'
              ? 'Live Exeter Doppler Radar'
              : mapMode === '3d'
              ? '3D Globe & Terrain'
              : 'Walkable Listowel 3D Town'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0 text-xs font-semibold">
          {mapMode !== 'town' && (
          <button
            onClick={() => setIsLeftPanelOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-opacity hover:opacity-85"
            style={
              isLeftPanelOpen
                ? {
                    backgroundColor: 'var(--np-accent)',
                    borderColor: 'var(--np-accent)',
                    color: '#ffffff',
                  }
                : {
                    backgroundColor: 'var(--np-surface-2)',
                    borderColor: 'var(--np-border)',
                    color: 'var(--np-ink)',
                  }
            }
            title="Toggle Map Layers"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Layers ({activeLayersCount})</span>
          </button>
          )}
          {mapMode !== '2d' && (
          <>
          <button
            onClick={() => setIsAgriModalOpen(true)}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
            title="Delta-T Spraying Window & Grain Bids"
          >
            <Sprout className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
            <span>Agri</span>
          </button>
          <button
            onClick={() => setIsRoadsModalOpen(true)}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
            title="Municipal road closures & restrictions"
          >
            <Construction className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
            <span>Roads</span>
          </button>
          </>
          )}
        </div>
      </div>

      {/* Full-Viewport 2D Radar or 3D Globe with collapsible themed Map Layers */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {isLeftPanelOpen && mapMode !== 'town' && (
          <div className="hidden lg:flex flex-shrink-0 h-full overflow-y-auto z-20">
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
        <div className="flex-1 relative h-full min-w-0">
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center text-sm" style={{ color: 'var(--np-muted)' }}>
                {mapMode === '2d' ? 'Loading live radar…' : 'Loading 3D Globe…'}
              </div>
            }
          >
            {mapMode === 'town' ? (
              <iframe
                ref={townIframeRef}
                key="listowel-town-3d"
                onLoad={sendTownSync}
                src={`/listowel-world/?embedded=1${
                  weather
                    ? `&temp=${encodeURIComponent(String(weather.temperatureC))}&cond=${encodeURIComponent(weather.conditionLabel)}`
                    : ''
                }`}
                title="Listowel 3D Town Explorer"
                className="w-full h-full border-0 bg-[#0d1a16]"
                allow="fullscreen"
              />
            ) : mapMode === '3d' ? (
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
                onSwitchTo3D={() => setMapMode('3d')}
              />
            )}
          </Suspense>
          {layers.drought && (
            <div className="absolute left-3 top-3 z-10 pointer-events-none">
              <DroughtLegend />
            </div>
          )}
        </div>
        {isLeftPanelOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
            <div className="absolute inset-0" onClick={() => setIsLeftPanelOpen(false)} />
            <div
              className="relative z-50 w-full max-h-[75dvh] flex flex-col border-t shadow-2xl rounded-t-xl overflow-hidden"
              style={{ backgroundColor: 'var(--np-surface)', borderColor: 'var(--np-border)' }}
            >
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
                  onClose={() => setIsLeftPanelOpen(false)}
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
        radar3DSlot={() => (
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
        )}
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
