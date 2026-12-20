import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { HeaderHUD, RightPanelTab } from './components/HeaderHUD';
import { LayerControlPanel } from './components/LayerControlPanel';
import { RightIntelPanel } from './components/RightIntelPanel';
import { MapView } from './components/Map';
import { GodsEye3DView } from './components/GodsEye3DView';
import { MunicipalRoadsModal } from './components/MunicipalRoadsModal';
import { DroughtLegend } from './components/DroughtLegend';
import { RoadConditionKey } from './components/RoadConditionKey';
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
import { Layers, Sprout, Construction } from 'lucide-react';
import { readSharedView } from './services/shareLink';
import { fetchOntario511, Ontario511Report } from './services/ontario511';
import { UpdateBanner } from './components/UpdateBanner';
import { TodayPage } from './components/TodayPage';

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
  roads511: true,
};

const initialLayers = (): ActiveLayers => {
  const shared = SHARED_VIEW?.layers;
  if (!shared) return DEFAULT_LAYERS;
  return Object.fromEntries(Object.keys(DEFAULT_LAYERS).map((k) => [k, shared.includes(k as keyof ActiveLayers)])) as unknown as ActiveLayers;
};

const MAP_BUTTON =
  'items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-100 text-xs shadow-xl backdrop-blur-md active:scale-95 transition-all cursor-pointer flex';

export function App() {
  const [isRoadsModalOpen, setIsRoadsModalOpen] = useState<boolean>(false);
  const closeRoadsModal = useCallback(() => setIsRoadsModalOpen(false), []);
  const [viewDimension, setViewDimension] = useState<'2d' | '3d' | 'town'>(SHARED_VIEW?.view ?? '3d');
  // The site opens on the plain summary page; a shared map link, or last time on the map, opens the map
  const [screen, setScreen] = useState<'today' | 'map'>(() => {
    if (SHARED_VIEW) return 'map';
    try {
      return localStorage.getItem('np-screen') === 'map' ? 'map' : 'today';
    } catch {
      return 'today';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('np-screen', screen);
    } catch {
      // private browsing
    }
  }, [screen]);
  // "Show on map" from the summary page: open the map, then pass the place on once it has started
  const pendingFocus = React.useRef<unknown>(null);
  useEffect(() => {
    if (screen !== 'today') return;
    const onFocus = (e: Event) => {
      pendingFocus.current = (e as CustomEvent).detail;
      setScreen('map');
    };
    window.addEventListener('focus-coordinates', onFocus);
    return () => window.removeEventListener('focus-coordinates', onFocus);
  }, [screen]);
  useEffect(() => {
    if (screen !== 'map' || !pendingFocus.current) return;
    const detail = pendingFocus.current;
    pendingFocus.current = null;
    const t = setTimeout(() => window.dispatchEvent(new CustomEvent('focus-coordinates', { detail })), 1200);
    return () => clearTimeout(t);
  }, [screen]);

  // Desktop sidebars visibility state (Right panel defaults to true for Agricultural operations!)
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState<boolean>(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(true);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('weather');
  // Where the 3D view puts its View menu, so all map buttons sit in one row
  const [mapToolbarEl, setMapToolbarEl] = useState<HTMLDivElement | null>(null);
  const townIframeRef = React.useRef<HTMLIFrameElement | null>(null);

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
  const [ontario511, setOntario511] = useState<Ontario511Report | null>(null);

  // Push live Pythia telemetry (river gauge, ADS-B planes, weather/wind, 511 roads & cams) into Town 3D
  const sendTownSync = useCallback(() => {
    const win = townIframeRef.current?.contentWindow;
    if (!win || viewDimension !== 'town') return;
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
    const localCond = ontario511?.conditions?.slice().sort((a, b) => a.distanceKm - b.distanceKm)[0] ?? null;
    const localCam = cameras.slice(0, 3).map((c) => ({
      name: c.name,
      highway: c.highway,
      imageUrl: c.imageUrl,
    }));

    win.postMessage(
      {
        type: 'PYTHIA_LIVE_SYNC',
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
        roadCondition: localCond
          ? {
              road: localCond.road,
              location: localCond.location,
              conditions: localCond.condition,
              visibility: localCond.visibility,
              drifting: localCond.drifting,
            }
          : null,
        cameras: localCam,
      },
      '*'
    );
  }, [viewDimension, weather, riverGauges, flights, milFlights, ontario511, cameras]);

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

  // Ontario 511 is rate-limited (10 calls a minute); the site's server shares one copy every 3 minutes
  useEffect(() => {
    const load = () => fetchOntario511().then(setOntario511, (err) => console.warn('Ontario 511 unavailable:', err));
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 3 * 60_000);
    return () => clearInterval(timer);
  }, []);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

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
    await Promise.all([
      feed(fetchLiveFlights, setFlights),
      feed(fetchRiverGauges, setRiverGauges),
      feed(fetchWeatherTelemetry, (weatherData) => {
        setWeather(weatherData);
        setSquallTrajectory(
          weatherData
            ? calculateSquallTrajectory(weatherData.windDirectionDeg, weatherData.windSpeedKmh, weatherData.temperatureC)
            : null
        );
      }).finally(() => setWeatherChecked(true)),
      feed(fetchAuroraKp, setAurora),
      feed(fetchLiveIss, setIss),
      feed(fetchLiveEarthquakes, setEarthquakes),
      feed(fetchLiveLakeHuronVessels, setVessels),
      feed(fetchLiveMilitaryFlights, setMilFlights),
      feed(fetchTrafficCameras, setCameras),
    ]);
    setIsRefreshing(false);
  }, []);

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

  // Open a sidebar tab: the desktop sidebar, or the bottom drawer on phones and tablets
  const openPanelTab = (tab: RightPanelTab) => {
    setRightPanelTab(tab);
    if (window.innerWidth < 1024) setMobileDrawer('intel');
    else setIsRightPanelOpen(true);
  };

  const criticalAlert = useMemo(() => {
    const ornge = flights.find((f) => f.callsign.includes('ORNGE') || f.callsign.includes('MEDEVAC'));
    if (ornge && ornge.distanceKmToListowel < 25) {
      return `Ornge air ambulance ${ornge.distanceKmToListowel} km away`;
    }
    if (weather && weather.windGustsKmh >= 60) {
      return `Wind gusts ${weather.windGustsKmh} km/h`;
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
        roads511: true,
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
        roads511: true,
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
        roads511: false,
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
        roads511: false,
      });
    }
  };

  return (
    <div className="flex flex-col h-[100dvh] w-screen overflow-hidden bg-[#070a11] text-slate-100 select-none">
      <UpdateBanner />
      {/* Top HUD Bar */}
      <HeaderHUD
        weather={weather}
        onRecenter={handleRecenter}
        onRefresh={refreshAllFeeds}
        isRefreshing={isRefreshing}
        activeLayersCount={activeLayersCount}
        criticalAlert={criticalAlert}
        opticMode={opticMode}
        onChangeOpticMode={setOpticMode}
        isLeftPanelOpen={isLeftPanelOpen}
        onToggleLeftPanel={() => setIsLeftPanelOpen((prev) => !prev)}
        isRightPanelOpen={isRightPanelOpen}
        onToggleRightPanel={(tab) => {
          // On the summary page the cards are already on screen; just pick the tab
          if (screen === 'today') {
            setRightPanelTab(tab ?? 'weather');
            return;
          }
          // Below lg the desktop panel is hidden, so open the mobile intel drawer instead
          if (window.innerWidth < 1024) {
            if (tab) setRightPanelTab(tab);
            setMobileDrawer((prev) => (prev === 'intel' && !tab ? 'none' : 'intel'));
            return;
          }
          if (tab) {
            setRightPanelTab(tab);
            setIsRightPanelOpen(true);
          } else {
            setIsRightPanelOpen((prev) => !prev);
          }
        }}
        rightPanelTab={rightPanelTab}
        onCollapseAllPanels={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
        }}
        viewDimension={viewDimension}
        onToggleViewDimension={(dim) => {
          setViewDimension(dim);
          setScreen('map');
        }}
        screen={screen}
        onShowToday={() => setScreen('today')}
        aurora={aurora}
        iss={iss}
        onTrackIss={handleTrackIss}
      />


      <MunicipalRoadsModal isOpen={isRoadsModalOpen} onClose={closeRoadsModal} />

      {screen === 'today' ? (
        <TodayPage
          weather={weather}
          weatherLoading={!weatherChecked}
          ontario511={ontario511}
          criticalAlert={criticalAlert}
          onOpenMap={() => setScreen('map')}
          onOpenTownRoads={() => setIsRoadsModalOpen(true)}
          onOpenFarm={() => setRightPanelTab('farm')}
        >
          <RightIntelPanel
            asPage
            ontario511={ontario511}
            weather={weather}
            weatherLoading={!weatherChecked}
            riverGauges={riverGauges}
            flights={flights}
            earthquakes={earthquakes}
            selectedFlight={selectedFlight}
            onSelectFlight={handleSelectFlight}
            vessels={vessels}
            selectedVessel={selectedVessel}
            onSelectVessel={handleSelectVessel}
            milFlights={milFlights}
            activeTab={rightPanelTab}
            onChangeTab={setRightPanelTab}
            isDroughtLayerActive={Boolean(layers.drought)}
            onToggleDroughtLayer={() => handleToggleLayer('drought')}
          />
        </TodayPage>
      ) : (
      /* Main Workspace */
      <div className="flex-1 flex overflow-hidden relative">
        {/* DESKTOP Left Layer Control (Collapsible for Full Map Clarity) */}
        {isLeftPanelOpen && (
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
              onApplyPreset={handleApplyPreset}
              onClose={() => setIsLeftPanelOpen(false)}
            />
          </div>
        )}

        {/* Central Tactical Viewport (3D God's Eye or 2D Map) */}
        <main className="flex-1 relative h-full w-full overflow-hidden">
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
              ontario511={layers.roads511 ? ontario511 : null}
              squallTrajectory={squallTrajectory}
              earthquakes={earthquakes}
              toolbarHost={mapToolbarEl}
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
              vessels={vessels}
              opticMode={opticMode}
              onChangeOpticMode={setOpticMode}
              selectedVessel={selectedVessel}
              onSelectVessel={handleSelectVessel}
              milFlights={milFlights}
              cameras={cameras}
              ontario511={layers.roads511 ? ontario511 : null}
              onSwitchTo3D={() => setViewDimension('3d')}
            />
          )}

          {/* Map keys (both map views): highway colours and the drought tint, when those layers are on */}
          {((layers.roads511 && ontario511?.configured) || layers.drought) && (
            <div data-map-overlay className="absolute left-3 top-14 sm:top-28 z-10 pointer-events-none flex flex-col gap-2">
              {layers.roads511 && ontario511?.configured && <RoadConditionKey />}
              {layers.drought && <DroughtLegend />}
            </div>
          )}

          {/* Map buttons: one row (hidden in Town 3D mode which has its own full HUD) */}
          {viewDimension !== 'town' && (
          <div className="absolute bottom-3 sm:bottom-auto sm:top-3 left-3 right-3 z-30 flex items-center gap-2 pointer-events-none">
            <div data-map-overlay className="flex items-center gap-1.5 pointer-events-auto">
              {!isLeftPanelOpen && (
                <button
                  onClick={() => {
                    if (window.innerWidth < 1024) setMobileDrawer('layers');
                    else setIsLeftPanelOpen(true);
                  }}
                  className={MAP_BUTTON}
                  title="Choose what the map shows"
                >
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  Layers
                </button>
              )}
              <button onClick={() => openPanelTab('farm')} className={MAP_BUTTON} title="Spray window, soil, livestock and crop news">
                <Sprout className="w-3.5 h-3.5 text-emerald-400" />
                Farm
              </button>
              <button
                onClick={() => setIsRoadsModalOpen(true)}
                className={MAP_BUTTON}
                title="Road closures, load limits and road cameras in North Perth"
              >
                <Construction className="w-3.5 h-3.5 text-amber-400" />
                Roads
              </button>
              {/* The 3D view puts its View menu here */}
              <div ref={setMapToolbarEl} className="contents" />
            </div>

          </div>
          )}
        </main>

        {/* DESKTOP Right Intel Panel (Collapsible for Full Map Clarity) */}
        {isRightPanelOpen && (
          <div className="hidden lg:flex flex-shrink-0 animate-slide-left transition-all">
            <RightIntelPanel
              ontario511={ontario511}
              weather={weather}
              weatherLoading={!weatherChecked}
              riverGauges={riverGauges}
              flights={flights}
              earthquakes={earthquakes}
              selectedFlight={selectedFlight}
              onSelectFlight={handleSelectFlight}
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
                  onApplyPreset={(p) => {
                    handleApplyPreset(p);
                    setMobileDrawer('none');
                  }}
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
                  ontario511={ontario511}
                  weather={weather}
                  weatherLoading={!weatherChecked}
                  riverGauges={riverGauges}
                  flights={flights}
                  earthquakes={earthquakes}
                  selectedFlight={selectedFlight}
                  onSelectFlight={handleSelectFlight}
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
      )}
    </div>
  );
}

export default App;
