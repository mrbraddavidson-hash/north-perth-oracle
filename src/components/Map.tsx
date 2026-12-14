import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AIRCRAFT_CREDIT, ONTARIO511_CREDIT, RIVER_CREDIT } from '../services/credits';
import {
  FlightData,
  RiverGaugeData,
  TrafficCamera,
  ActiveLayers,
} from '../services/types';
import {
  Ontario511Report,
  Ontario511Event,
  eventKind,
  EVENT_STYLE,
  conditionLevel,
  CONDITION_STYLE,
  eventPopupHtml,
  conditionPopupHtml,
  loadPopupHtml,
} from '../services/ontario511';
import { NORTH_PERTH_COORDS, NORTH_PERTH_TOWNS, TownMarker } from '../services/api';
import { NORTH_PERTH_AGRI_HUBS, AgriHubLocation } from '../services/agri';
import { formatUpdated } from './UpdatedStamp';
import { LISTOWEL_HELIPAD_COORDS, SquallTrajectory } from '../services/squall';
import { IssTelemetry } from '../services/space';
import { SeismicEvent } from '../services/hazards';
import { MaritimeVessel } from '../services/maritime';
import { OpticMode } from '../services/types';
import { cameraPopupHtml, attachLiveCamera } from '../services/cameras';
import { TargetSummary } from './TargetSummary';
import { RadarPrecipStatus } from './RadarPrecipStatus';
import { overlayClearance, fadeOverlaysUnder, restoreOverlays } from '../services/popupClearance';
import {
  fetchLiveRadarData,
  getRadarTileUrl,
  RadarData,
  RadarFrame,
} from '../services/radar';
import {
  MapPin,
  Navigation2,
  Mountain,
  Layers,
  Eye,
  Plus,
  Orbit,
  Wind,
  Crosshair,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  CloudRain,
  Ship,
  Target,
  Lock,
  Unlock,
  X,
  Shield,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import {
  MilitaryFlight,
  CANADIAN_MILITARY_INSTALLATIONS,
} from '../services/godseye';

interface MapProps {
  layers: ActiveLayers;
  flights: FlightData[];
  riverGauges: RiverGaugeData[];
  selectedFlight: FlightData | null;
  onSelectFlight: (flight: FlightData | null) => void;
  radarOpacity: number;
  squallTrajectory?: SquallTrajectory | null;
  iss?: IssTelemetry | null;
  earthquakes?: SeismicEvent[];
  onApplyPreset?: (preset: 'all' | 'weather' | 'rivers' | 'airspace') => void;
  vessels?: MaritimeVessel[];
  opticMode?: OpticMode;
  onChangeOpticMode?: (mode: OpticMode) => void;
  selectedVessel?: MaritimeVessel | null;
  onSelectVessel?: (vessel: MaritimeVessel | null) => void;
  milFlights?: MilitaryFlight[];
  cameras?: TrafficCamera[];
  ontario511?: Ontario511Report | null; // null when the layer is off
  onSwitchTo3D?: () => void;
}

type MapStyle = 'tactical' | 'streets' | 'satellite' | 'topo';

export const MapView: React.FC<MapProps> = ({
  layers,
  flights,
  riverGauges,
  selectedFlight,
  onSelectFlight,
  radarOpacity,
  squallTrajectory,
  iss,
  earthquakes = [],
  onApplyPreset,
  vessels = [],
  opticMode = 'normal',
  onChangeOpticMode,
  selectedVessel = null,
  onSelectVessel,
  milFlights = [],
  cameras = [],
  ontario511 = null,
  onSwitchTo3D,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  // Basemap style state
  const [mapStyle, setMapStyle] = useState<MapStyle>('streets');

  // Tile layers references
  const osmBaseRef = useRef<L.TileLayer | null>(null);
  const satBaseRef = useRef<L.TileLayer | null>(null);
  const satLabelsRef = useRef<L.TileLayer | null>(null);
  const satRoadsRef = useRef<L.TileLayer | null>(null);
  const topoBaseRef = useRef<L.TileLayer | null>(null);
  const radarTileLayersRef = useRef<{ [key: string]: L.TileLayer }>({});
  const activeRadarKeyRef = useRef<string | null>(null);
  const ecccRadarLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const droughtLayerRef = useRef<L.TileLayer.WMS | null>(null);

  // Live radar state (RainViewer composite)
  const [radarEngine, setRadarEngine] = useState<'loop' | 'eccc'>('loop');
  const [radarData, setRadarData] = useState<RadarData | null>(null);
  const [radarFrameIndex, setRadarFrameIndex] = useState<number>(-1);
  const [isPlayingRadar, setIsPlayingRadar] = useState<boolean>(true); // Auto-play by default
  const [radarColorScheme, setRadarColorScheme] = useState<number>(2); // 2: Universal Blue, 8: NEXRAD, 4: Rainbow
  const [isRadarMinimized, setIsRadarMinimized] = useState<boolean>(true); // Compact by default to maximize map view

  // Layer groups
  const townsGroupRef = useRef<L.LayerGroup | null>(null);
  const flightsGroupRef = useRef<L.LayerGroup | null>(null);
  const riverGroupRef = useRef<L.LayerGroup | null>(null);
  const helipadGroupRef = useRef<L.LayerGroup | null>(null);
  const squallGroupRef = useRef<L.LayerGroup | null>(null);
  const issGroupRef = useRef<L.LayerGroup | null>(null);
  const seismicGroupRef = useRef<L.LayerGroup | null>(null);
  const vesselsGroupRef = useRef<L.LayerGroup | null>(null);
  const militaryGroupRef = useRef<L.LayerGroup | null>(null);
  const agriHubsGroupRef = useRef<L.LayerGroup | null>(null);
  const camsGroupRef = useRef<L.LayerGroup | null>(null);
  const roads511GroupRef = useRef<L.LayerGroup | null>(null);
  const creditsRef = useRef<L.Control.Attribution | null>(null);
  const [cameraTrackLock, setCameraTrackLock] = useState<boolean>(false);
  const [currentCenter, setCurrentCenter] = useState<[number, number]>(NORTH_PERTH_COORDS);
  const [currentZoom, setCurrentZoom] = useState<number>(11);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Tactical map centered on North Perth
    const map = L.map(mapContainerRef.current, {
      center: NORTH_PERTH_COORDS,
      zoom: 11,
      minZoom: 8,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: false,
    });

    // After Leaflet's own auto-pan, nudge an open pop-up out from under the radar box, style bar or map buttons
    map.on('popupopen', (e) => {
      const nudge = () => {
        const el = e.popup.getElement();
        if (!el || !map.hasLayer(e.popup)) return;
        const dy = overlayClearance(el.getBoundingClientRect(), map.getContainer().getBoundingClientRect());
        if (Math.abs(dy) < 2) return fadeOverlaysUnder(el);
        map.once('moveend', () => fadeOverlaysUnder(e.popup.getElement()));
        map.panBy([0, dy], { duration: 0.3 });
      };
      setTimeout(nudge, 350);
    });
    map.on('popupclose', () => restoreOverlays());

    // 1. OpenStreetMap Standard (Full detail, every town, road & street name)
    const osmBase = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      subdomains: ['a', 'b', 'c'],
    });
    osmBaseRef.current = osmBase;

    // 2. Esri World Imagery (Satellite)
    const satBase = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Imagery © Esri and its data providers',
      }
    );
    satBaseRef.current = satBase;

    // 3. Satellite Place & Town Labels Overlay
    const satLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Labels © Esri',
        zIndex: 14,
      }
    );
    satLabelsRef.current = satLabels;

    // 4. Satellite Transportation Roads Overlay
    const satRoads = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        zIndex: 13,
      }
    );
    satRoadsRef.current = satRoads;

    // 5. Esri World Topo Map (Elevation relief & rivers)
    const topoBase = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Topo map © Esri and its data providers',
      }
    );
    topoBaseRef.current = topoBase;

    // Add initial base layer
    osmBase.addTo(map);

    // Data credits (bottom right, under the zoom buttons). One line; tap to see all of it.
    const credits = L.control.attribution({ position: 'bottomright', prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);
    const creditsEl = credits.getContainer();
    if (creditsEl) {
      creditsEl.classList.add('np-credits');
      creditsEl.title = 'Map and data credits (tap to show all)';
      creditsEl.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('a')) return;
        creditsEl.classList.toggle('np-credits-open');
      });
      // Keep the line inside the map, which is narrow when both side panels are open
      const fit = () => (creditsEl.style.maxWidth = `${Math.min(520, Math.max(120, map.getSize().x - 70))}px`);
      fit();
      map.on('resize', fit);
    }
    creditsRef.current = credits;

    // Zoom control at bottom right
    L.control
      .zoom({
        position: 'bottomright',
      })
      .addTo(map);

    // Initialize Layer Groups
    townsGroupRef.current = L.layerGroup().addTo(map);
    flightsGroupRef.current = L.layerGroup().addTo(map);
    riverGroupRef.current = L.layerGroup().addTo(map);
    helipadGroupRef.current = L.layerGroup().addTo(map);
    squallGroupRef.current = L.layerGroup().addTo(map);
    issGroupRef.current = L.layerGroup().addTo(map);
    seismicGroupRef.current = L.layerGroup().addTo(map);
    vesselsGroupRef.current = L.layerGroup().addTo(map);
    militaryGroupRef.current = L.layerGroup().addTo(map);
    agriHubsGroupRef.current = L.layerGroup().addTo(map);
    roads511GroupRef.current = L.layerGroup().addTo(map);
    camsGroupRef.current = L.layerGroup().addTo(map);

    const updateMapCenterAndZoom = () => {
      const c = map.getCenter();
      setCurrentCenter([c.lat, c.lng]);
      setCurrentZoom(map.getZoom());
    };
    map.on('move', updateMapCenterAndZoom);
    map.on('zoom', updateMapCenterAndZoom);

    // Environment Canada GeoMet 1km High-Res Native Radar
    const ecccRadar = L.tileLayer.wms('https://geo.weather.gc.ca/geomet', {
      layers: 'RADAR_1KM_RRAI',
      format: 'image/png',
      transparent: true,
      opacity: radarOpacity,
      zIndex: 20,
      maxZoom: 19,
      attribution: '© Environment Canada GeoMet Radar',
    });
    ecccRadarLayerRef.current = ecccRadar;

    if (layers.radar && radarEngine === 'eccc') {
      ecccRadar.addTo(map);
    }

    // Agriculture and Agri-Food Canada (AAFC) Drought Monitor WMS
    const droughtWms = L.tileLayer.wms(
      'https://agriculture.canada.ca/imagery-images/services/canadian_drought_monitor/ImageServer/WMSServer',
      {
        layers: 'canadian_drought_monitor:canadian_drought_monitor',
        format: 'image/png',
        transparent: true,
        opacity: 0.3, // light tint so the base map stays readable (matches 3D)
        zIndex: 19,
        attribution: 'Drought © Agriculture and Agri-Food Canada',
      }
    );
    droughtLayerRef.current = droughtWms;
    if (layers.drought) {
      droughtWms.addTo(map);
    }

    mapInstanceRef.current = map;

    // Ensure map tiles calculate correct pixel sizes on mobile and orientation changes
    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);
    setTimeout(handleResize, 150);

    return () => {
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Handle Map Style switching
  useEffect(() => {
    if (
      !mapInstanceRef.current ||
      !osmBaseRef.current ||
      !satBaseRef.current ||
      !satLabelsRef.current ||
      !satRoadsRef.current ||
      !topoBaseRef.current
    )
      return;

    const map = mapInstanceRef.current;
    const container = mapContainerRef.current;

    // Remove existing tile layers
    [
      osmBaseRef.current,
      satBaseRef.current,
      satLabelsRef.current,
      satRoadsRef.current,
      topoBaseRef.current,
    ].forEach((layer) => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });

    // Reset container filter class
    if (container) {
      container.classList.remove(
        'map-style-tactical',
        'map-style-streets',
        'map-style-satellite',
        'map-style-topo'
      );
    }

    if (mapStyle === 'tactical') {
      osmBaseRef.current.addTo(map);
      container?.classList.add('map-style-tactical');
    } else if (mapStyle === 'streets') {
      osmBaseRef.current.addTo(map);
      container?.classList.add('map-style-streets');
    } else if (mapStyle === 'satellite') {
      satBaseRef.current.addTo(map);
      satRoadsRef.current.addTo(map);
      satLabelsRef.current.addTo(map);
      container?.classList.add('map-style-satellite');
    } else if (mapStyle === 'topo') {
      topoBaseRef.current.addTo(map);
      container?.classList.add('map-style-topo');
    }
  }, [mapStyle]);

  // Apply God's Eye Optic Shader (bilawalsidhu/gods-eye-view)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;
    container.classList.remove('optic-flir', 'optic-nvg', 'optic-crt');
    if (opticMode === 'flir') container.classList.add('optic-flir');
    else if (opticMode === 'nvg') container.classList.add('optic-nvg');
    else if (opticMode === 'crt') container.classList.add('optic-crt');
  }, [opticMode]);

  // Fetch live radar metadata on mount & 2-minute poll
  useEffect(() => {
    let mounted = true;
    const loadRadar = async () => {
      const data = await fetchLiveRadarData();
      if (!mounted || !data || data.frames.length === 0) return;
      setRadarData(data);
      setRadarFrameIndex((prev) => (prev < 0 ? 0 : Math.min(prev, data.frames.length - 1)));
    };
    loadRadar();
    const interval = setInterval(loadRadar, 120000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  // Synchronize and pre-buffer RainViewer radar tile layers using layer opacity switching
  useEffect(() => {
    if (!mapInstanceRef.current || !radarData) return;
    const map = mapInstanceRef.current;
    const isLoopActive = layers.radar && radarEngine === 'loop';

    // 1. Maintain pre-buffered tile layer instances for each frame
    const currentSchemeKeys: string[] = [];
    radarData.frames.forEach((frame) => {
      const key = `${frame.path}_${radarColorScheme}`;
      currentSchemeKeys.push(key);

      if (!radarTileLayersRef.current[key]) {
        const layer = L.tileLayer(getRadarTileUrl(radarData.host, frame.path, radarColorScheme), {
          maxZoom: 19,
          maxNativeZoom: 7, // RainViewer free tier caps native zoom at 7; Leaflet smoothly upscales
          opacity: 0,
          zIndex: 20,
          attribution: '© RainViewer',
        });
        radarTileLayersRef.current[key] = layer;
      }

      const layer = radarTileLayersRef.current[key];
      if (isLoopActive) {
        if (!map.hasLayer(layer)) {
          layer.addTo(map);
        }
      } else {
        if (map.hasLayer(layer)) {
          map.removeLayer(layer);
        }
      }
    });

    // 2. Clean up retired frame layers
    const activeKeySet = new Set(currentSchemeKeys);
    Object.keys(radarTileLayersRef.current).forEach((key) => {
      if (!activeKeySet.has(key)) {
        const oldLayer = radarTileLayersRef.current[key];
        if (map.hasLayer(oldLayer)) {
          map.removeLayer(oldLayer);
        }
        delete radarTileLayersRef.current[key];
      }
    });

    // 3. ECCC 1km native WMS radar synchronization
    if (ecccRadarLayerRef.current) {
      ecccRadarLayerRef.current.setOpacity(radarOpacity);
      if (layers.radar && radarEngine === 'eccc') {
        if (!map.hasLayer(ecccRadarLayerRef.current)) {
          ecccRadarLayerRef.current.addTo(map);
        }
      } else {
        if (map.hasLayer(ecccRadarLayerRef.current)) {
          map.removeLayer(ecccRadarLayerRef.current);
        }
      }
    }

    // 4. Update opacity for the active frame in loop mode (0ms latency, zero flickering)
    if (isLoopActive && radarFrameIndex >= 0 && radarFrameIndex < radarData.frames.length) {
      const activeFrame = radarData.frames[radarFrameIndex];
      const activeKey = `${activeFrame.path}_${radarColorScheme}`;

      currentSchemeKeys.forEach((key) => {
        const layer = radarTileLayersRef.current[key];
        if (layer) {
          if (key === activeKey) {
            layer.setOpacity(radarOpacity);
          } else {
            layer.setOpacity(0);
          }
        }
      });
      activeRadarKeyRef.current = activeKey;
    }
  }, [radarData, radarFrameIndex, radarColorScheme, radarOpacity, layers.radar, radarEngine]);

  // Handle radar playback loop with dwell on latest live frame
  useEffect(() => {
    if (!isPlayingRadar || !radarData || radarData.frames.length <= 1 || !layers.radar || radarEngine !== 'loop') return;
    const isLastFrame = radarFrameIndex >= radarData.frames.length - 1;
    // 550ms between past frames; 1400ms dwell on the latest live frame before repeating
    const delay = isLastFrame ? 1400 : 550;
    const timeout = setTimeout(() => {
      setRadarFrameIndex((prev) => (prev + 1) % radarData.frames.length);
    }, delay);
    return () => clearTimeout(timeout);
  }, [isPlayingRadar, radarData, radarFrameIndex, layers.radar, radarEngine]);

  // Fly to coordinates requested elsewhere in the app (e.g. the header's ISS button)
  useEffect(() => {
    const onFocus = (e: Event) => {
      const { coords, zoom } = (e as CustomEvent<{ coords: [number, number]; zoom?: number }>).detail ?? {};
      if (coords && mapInstanceRef.current) mapInstanceRef.current.flyTo(coords, zoom ?? 4, { duration: 1.5 });
    };
    window.addEventListener('focus-coordinates', onFocus);
    return () => window.removeEventListener('focus-coordinates', onFocus);
  }, []);

  // Update AAFC Drought Monitor Layer Visibility
  useEffect(() => {
    if (!mapInstanceRef.current || !droughtLayerRef.current) return;
    if (layers.drought) {
      if (!mapInstanceRef.current.hasLayer(droughtLayerRef.current)) {
        droughtLayerRef.current.addTo(mapInstanceRef.current);
      }
    } else {
      if (mapInstanceRef.current.hasLayer(droughtLayerRef.current)) {
        mapInstanceRef.current.removeLayer(droughtLayerRef.current);
      }
    }
  }, [layers.drought]);

  // Handle target selection (God's Eye Target Follow & FlyTo)
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    if (selectedFlight) {
      mapInstanceRef.current.flyTo([selectedFlight.latitude, selectedFlight.longitude], 12, {
        duration: 1.2,
      });
    } else if (selectedVessel) {
      mapInstanceRef.current.flyTo([selectedVessel.latitude, selectedVessel.longitude], 11, {
        duration: 1.2,
      });
    }
    // Fly only when the selection changes; live position updates are handled by track lock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFlight?.icao24, selectedVessel?.mmsi]);

  // Camera Track Lock (Continuous following if enabled)
  useEffect(() => {
    if (!cameraTrackLock || !mapInstanceRef.current) return;
    if (selectedFlight) {
      mapInstanceRef.current.panTo([selectedFlight.latitude, selectedFlight.longitude], { animate: true });
    } else if (selectedVessel) {
      mapInstanceRef.current.panTo([selectedVessel.latitude, selectedVessel.longitude], { animate: true });
    }
  }, [
    cameraTrackLock,
    selectedFlight?.latitude,
    selectedFlight?.longitude,
    selectedVessel?.latitude,
    selectedVessel?.longitude,
  ]);

  // Render North Perth Town & Sector Labels
  useEffect(() => {
    if (!townsGroupRef.current || !mapInstanceRef.current) return;
    townsGroupRef.current.clearLayers();

    if (!layers.towns) return;

    NORTH_PERTH_TOWNS.forEach((town) => {
      const isHQ = town.isHQ;

      const badgeHtml = isHQ
        ? `
          <div class="town-badge flex items-center gap-1.5 cursor-pointer pointer-events-auto select-none group">
            <span class="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_#00f2fe] ring-2 ring-cyan-400/30"></span>
            <span class="font-mono text-[11px] font-bold tracking-widest uppercase text-cyan-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] group-hover:text-cyan-300 transition-colors">
              ${town.name}
            </span>
          </div>
        `
        : `
          <div class="town-badge flex items-center gap-1.5 cursor-pointer pointer-events-auto select-none group opacity-85 hover:opacity-100 transition-opacity">
            <span class="w-1.5 h-1.5 rounded-full bg-slate-400/80 group-hover:bg-cyan-400 transition-colors"></span>
            <span class="font-mono text-[10px] font-medium tracking-wider text-slate-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] group-hover:text-white transition-colors">
              ${town.name}
            </span>
          </div>
        `;

      const icon = L.divIcon({
        className: 'town-marker-icon',
        html: badgeHtml,
        iconSize: [100, 20],
        iconAnchor: [4, 10],
      });

      const marker = L.marker(town.coords, { icon, zIndexOffset: isHQ ? 60 : 30 })
        .addTo(townsGroupRef.current!)
        .on('click', () => {
          mapInstanceRef.current?.flyTo(town.coords, 13, { duration: 1 });
        });

      marker.bindPopup(`
        <div class="p-2 space-y-1 font-mono text-xs">
          <div class="flex items-center justify-between border-b border-cyan-500/30 pb-1">
            <span class="font-bold text-cyan-300 text-sm">${town.name}</span>
            <span class="text-[10px] text-slate-400 font-bold">${town.population ?? ''}</span>
          </div>
          <div class="text-[11px] text-slate-300 pt-1">Sector: <span class="text-white">${town.sector}</span></div>
          <div class="text-[10px] text-cyan-400 pt-1">Coordinates: ${town.coords[0].toFixed(4)}°N, ${Math.abs(town.coords[1]).toFixed(4)}°W</div>
        </div>
      `);
    });
  }, [layers.towns]);

  // Render North Perth Agricultural Infrastructure Hubs (Elevators, Feed Mills, Auctions)
  useEffect(() => {
    if (!agriHubsGroupRef.current || !mapInstanceRef.current) return;
    agriHubsGroupRef.current.clearLayers();

    if (!layers.agriHubs) return;

    NORTH_PERTH_AGRI_HUBS.forEach((hub) => {
      const isElevator = hub.category === 'ELEVATOR';
      const isAuction = hub.category === 'LIVESTOCK_AUCTION';
      const isFeedMill = hub.category === 'FEED_MILL';

      const badgeHtml = `
        <div class="agri-hub-badge flex items-center gap-1.5 cursor-pointer pointer-events-auto select-none group">
          <div class="flex items-center justify-center w-6 h-6 rounded ${
            isElevator
              ? 'bg-amber-950/90 border border-amber-400 text-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.4)]'
              : isAuction
              ? 'bg-blue-950/90 border border-blue-400 text-blue-300 shadow-[0_0_8px_rgba(59,130,246,0.4)]'
              : 'bg-emerald-950/90 border border-emerald-400 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.4)]'
          }">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/>
              <path d="M6 12h12"/>
              <path d="M6 8h12"/>
              <path d="M6 16h12"/>
            </svg>
          </div>
          <div class="flex flex-col">
            <span class="font-mono text-[10px] font-bold tracking-wider text-slate-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] group-hover:text-emerald-300 transition-colors">
              ${hub.name.split('(')[0].trim()}
            </span>
            <span class="font-mono text-[8px] font-semibold tracking-wider text-emerald-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              ${hub.category.replace('_', ' ')}
            </span>
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'agri-hub-icon',
        html: badgeHtml,
        iconSize: [140, 28],
        iconAnchor: [12, 14],
      });

      const marker = L.marker([hub.lat, hub.lng], { icon, zIndexOffset: 45 })
        .addTo(agriHubsGroupRef.current!)
        .on('click', () => {
          mapInstanceRef.current?.flyTo([hub.lat, hub.lng], 14, { duration: 1 });
        });

      marker.bindPopup(`
        <div class="p-2 space-y-1.5 font-mono text-xs max-w-xs">
          <div class="flex items-center justify-between border-b border-emerald-500/30 pb-1">
            <span class="font-bold text-emerald-300 text-sm">${hub.name}</span>
          </div>
          <div class="text-[10px] text-amber-300 font-bold">${hub.category.replace('_', ' ')} // ${hub.town}</div>
          <p class="text-[11px] text-slate-300 leading-relaxed">${hub.description}</p>
          <div class="pt-1 border-t border-slate-800 text-[10px] text-slate-400">
            ${hub.address}${hub.approximatePin ? ' · pin approximate' : ''}
          </div>
        </div>
      `);
    });
  }, [layers.agriHubs]);

  // Render MTO 511 Road Cameras
  useEffect(() => {
    if (!camsGroupRef.current || !mapInstanceRef.current) return;
    camsGroupRef.current.clearLayers();
    if (!layers.cams) return;

    const icon = L.divIcon({
      className: 'camera-marker-icon',
      html: '<div class="flex items-center justify-center w-7 h-7 rounded-full bg-slate-950/95 border-2 border-indigo-400 text-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.5)] cursor-pointer hover:scale-110 transition-transform"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    cameras.forEach((cam) => {
      let stopLive = () => {};
      L.marker([cam.latitude, cam.longitude], { icon, zIndexOffset: 60 })
        .bindPopup(() => cameraPopupHtml(cam), { maxWidth: 300 })
        .on('popupopen', (e) => {
          stopLive = attachLiveCamera(e.popup.getElement(), cam);
        })
        .on('popupclose', () => stopLive())
        .addTo(camsGroupRef.current!);
    });
  }, [cameras, layers.cams]);

  // Render Ontario 511: winter road conditions (coloured lines), closures/incidents/roadwork, load limits
  useEffect(() => {
    const group = roads511GroupRef.current;
    if (!group || !mapInstanceRef.current) return;
    group.clearLayers();
    if (!ontario511?.configured) return;

    for (const c of ontario511.conditions ?? []) {
      const color = CONDITION_STYLE[conditionLevel(c)].color;
      for (const line of c.lines) {
        L.polyline(line, { color, weight: 5, opacity: 0.85, lineCap: 'round' })
          .bindPopup(() => conditionPopupHtml(c), { maxWidth: 300 })
          .addTo(group);
      }
    }

    const eventIcon = (color: string, glyph: string) =>
      L.divIcon({
        className: 'ontario511-icon',
        html: `<div style="background:${color}" class="flex items-center justify-center w-6 h-6 rounded-md border-2 border-slate-950 text-[11px] font-black text-slate-950 shadow-lg cursor-pointer">${glyph}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
    const glyph = { closure: '⛔', incident: '!', roadwork: '⚒' } as const;
    const drawEvent = (e: Ontario511Event) => {
      const kind = eventKind(e);
      const { color } = EVENT_STYLE[kind];
      if (e.line) L.polyline(e.line, { color, weight: 4, opacity: 0.9, dashArray: '6 6' }).addTo(group);
      L.marker([e.lat, e.lon], { icon: eventIcon(color, glyph[kind]), zIndexOffset: kind === 'closure' ? 80 : 70 })
        .bindPopup(() => eventPopupHtml(e), { maxWidth: 300 })
        .addTo(group);
    };
    (ontario511.construction ?? []).forEach(drawEvent);
    (ontario511.events ?? []).forEach(drawEvent);

    for (const l of ontario511.loads ?? []) {
      L.marker([l.lat, l.lon], { icon: eventIcon('#a78bfa', '½'), zIndexOffset: 65 })
        .bindPopup(() => loadPopupHtml(l), { maxWidth: 300 })
        .addTo(group);
    }
  }, [ontario511]);

  // Credits for data layers, shown only while the layer is on (adsb.fi's terms ask for the aircraft one)
  useEffect(() => {
    const credits = creditsRef.current;
    if (!credits) return;
    const wanted: [string, boolean][] = [
      [AIRCRAFT_CREDIT, layers.flights || layers.military],
      [ONTARIO511_CREDIT, layers.roads511 && !!ontario511?.configured],
      [RIVER_CREDIT, layers.river],
    ];
    for (const [text, on] of wanted) {
      credits.removeAttribution(text); // Leaflet counts additions; keep each at most once
      if (on) credits.addAttribution(text);
    }
  }, [layers.flights, layers.military, layers.roads511, layers.river, ontario511?.configured]);

  // Render Flights
  useEffect(() => {
    if (!flightsGroupRef.current || !mapInstanceRef.current) return;
    flightsGroupRef.current.clearLayers();

    if (!layers.flights) return;

    flights.forEach((flight) => {
      const heading = flight.trackHeading ?? 0;
      const isSelected = selectedFlight?.icao24 === flight.icao24;
      const isOrnge = flight.callsign.includes('ORNGE');

      const planeSvg = `
        <div class="relative group cursor-pointer pointer-events-auto">
          <div class="flex items-center justify-center w-8 h-8 rounded-full ${
            isSelected
              ? 'bg-amber-500/40 ring-2 ring-amber-400 shadow-[0_0_15px_#f59e0b]'
              : isOrnge
              ? 'bg-rose-500/40 ring-2 ring-rose-400 shadow-[0_0_15px_#ef4444]'
              : 'bg-cyan-500/30 ring-2 ring-cyan-400 shadow-[0_0_10px_#00f2fe]'
          }">
            <svg class="w-5 h-5 ${
              isSelected ? 'text-amber-200' : isOrnge ? 'text-rose-200' : 'text-cyan-200'
            }" style="transform: rotate(${heading}deg)" viewBox="0 0 24 24" fill="currentColor">
              <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
            </svg>
          </div>
          <div class="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-950/95 text-[10px] font-mono px-1.5 py-0.5 rounded border ${
            isOrnge ? 'border-rose-500/60 text-rose-300' : 'border-cyan-500/50 text-cyan-300'
          }">
            ${flight.callsign} <span class="text-white font-bold">${flight.altitudeFeet ? `${Math.round(flight.altitudeFeet / 1000)}k'` : ''}</span>
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'flight-marker-icon',
        html: planeSvg,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([flight.latitude, flight.longitude], { icon, zIndexOffset: 80 })
        .addTo(flightsGroupRef.current!)
        .on('click', () => onSelectFlight(flight));

      marker.bindPopup(`
        <div class="p-2 space-y-1 text-xs font-mono">
          <div class="flex items-center justify-between border-b border-cyan-500/30 pb-1">
            <span class="font-bold text-cyan-400 text-sm">${flight.callsign}</span>
            <span class="text-[10px] text-slate-400">${flight.originCountry}</span>
          </div>
          ${flight.aircraftType ? `<div class="text-[10px] text-slate-300 font-mono">${flight.aircraftType}</div>` : ''}
          <div class="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 text-slate-300">
            <div>ALT: <span class="text-white font-bold">${flight.altitudeFeet?.toLocaleString() ?? 'Ground'} ft</span></div>
            <div>SPD: <span class="text-white font-bold">${flight.velocityKmh ?? 'N/A'} km/h</span></div>
            <div>HDG: <span class="text-white">${flight.trackHeading ?? 'N/A'}°</span></div>
            <div>SQUAWK: <span class="text-amber-400 font-bold">${flight.squawk ?? '1200'}</span></div>
            <div class="col-span-2 pt-1 border-t border-slate-800 text-cyan-300">
              DIST TO LISTOWEL: <span class="font-bold text-white">${flight.distanceKmToListowel} km</span>
            </div>
            <div class="col-span-2 text-[9px] text-emerald-400 font-bold">
              • LIVE ADS-B TRANSPONDER
            </div>
          </div>
        </div>
      `);
    });
  }, [flights, layers.flights, selectedFlight]);

  // Render Lake Huron Maritime AIS Vessels (God's Eye Maritime Layer)
  useEffect(() => {
    if (!vesselsGroupRef.current || !mapInstanceRef.current) return;
    vesselsGroupRef.current.clearLayers();
    if (!layers.maritime) return;

    vessels.forEach((vessel) => {
      const isSelected = selectedVessel?.mmsi === vessel.mmsi;
      const isCargo = vessel.vesselTypeCategory === 'CARGO';
      const isGov = vessel.vesselTypeCategory === 'GOV_LAW';
      const isTanker = vessel.vesselTypeCategory === 'TANKER';
      const isTug = vessel.vesselTypeCategory === 'TUG';

      const color = isGov ? '#ef4444' : isCargo ? '#00f2fe' : isTanker ? '#f59e0b' : isTug ? '#a855f7' : '#10b981';

      const shipSvg = `
        <div class="relative group cursor-pointer pointer-events-auto">
          ${isSelected ? '<div class="absolute -inset-2 rounded-full border-2 border-dashed border-cyan-400 target-lock-ring"></div>' : ''}
          <div class="flex items-center justify-center w-7 h-7 rounded-full bg-slate-950/90 border-2 shadow-lg" style="border-color: ${color};">
            <svg class="w-4 h-4" style="color: ${color}; transform: rotate(${vessel.headingDeg}deg);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>
              <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76"/>
              <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/>
              <path d="M12 10V2"/>
              <path d="M12 2 8 6"/>
              <path d="M12 2l4 4"/>
            </svg>
          </div>
          <div class="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-950/95 text-[9px] font-mono px-1.5 py-0.2 rounded border border-slate-700 text-slate-300 font-bold group-hover:border-cyan-400 shadow-md">
            ${vessel.name.substring(0, 12)}
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'vessel-marker-icon',
        html: shipSvg,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([vessel.latitude, vessel.longitude], { icon, zIndexOffset: 70 })
        .addTo(vesselsGroupRef.current!)
        .on('click', () => {
          if (onSelectVessel) onSelectVessel(vessel);
        });

      marker.bindPopup(`
        <div class="p-2 space-y-1 text-xs font-mono">
          <div class="flex items-center justify-between border-b border-cyan-500/30 pb-1">
            <span class="font-bold text-cyan-400 text-sm">${vessel.name}</span>
            <span class="text-[9px] px-1 rounded bg-slate-800 text-slate-300 font-bold">${vessel.flag || 'AIS'}</span>
          </div>
          <div class="text-[10px] text-slate-300 font-tactical">${vessel.vesselType}</div>
          <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 text-[10px] text-slate-300">
            <div>SPD: <span class="text-white font-bold">${vessel.speedKnots} kts</span></div>
            <div>HDG: <span class="text-white font-bold">${vessel.headingDeg}°</span></div>
            <div>MMSI: <span class="text-slate-400">${vessel.mmsi}</span></div>
            <div>DEST: <span class="text-slate-400">${vessel.destination || 'LAKE HURON'}</span></div>
          </div>
          <div class="flex items-center justify-between text-[10px] text-cyan-300 pt-1 border-t border-slate-800">
            <span>Range: ${vessel.distanceKmToListowel} km (${Math.round(vessel.distanceKmToListowel * 0.54)} NM)</span>
            <span>Brg: ${vessel.bearingFromListowelDeg}°</span>
          </div>
          <div class="text-[9px] text-emerald-400 font-bold pt-0.5">
            • LIVE OPENWATERS AIS STREAM
          </div>
        </div>
      `);
    });
  }, [vessels, layers.maritime, selectedVessel]);

  // Render River Gauges (Middle Maitland River)
  useEffect(() => {
    if (!riverGroupRef.current || !mapInstanceRef.current) return;
    riverGroupRef.current.clearLayers();

    if (!layers.river) return;

    riverGauges.forEach((gauge) => {
      let coords: [number, number] = [43.727, -80.972]; // Listowel
      if (gauge.stationId === '02FE011') coords = [43.913, -80.865]; // Harriston
      else if (gauge.stationId === '02FE013') coords = [43.682, -81.144]; // Ethel

      const icon = L.divIcon({
        className: 'river-marker-icon',
        html: `
          <div class="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-950/95 border-2 border-emerald-400 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.4)] font-mono text-[11px] whitespace-nowrap cursor-pointer hover:scale-105 transition-transform pointer-events-auto">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
            <span>${gauge.stationId === '02FE003' ? 'LISTOWEL' : gauge.stationId === '02FE011' ? 'HARRISTON' : 'ETHEL'}: ${gauge.waterLevelMeters.toFixed(2)}m</span>
          </div>
        `,
        iconSize: [110, 26],
        iconAnchor: [55, 13],
      });

      const marker = L.marker(coords, { icon, zIndexOffset: 70 }).addTo(riverGroupRef.current!);
      marker.bindPopup(`
        <div class="p-2 space-y-1 text-xs font-mono">
          <div class="font-bold text-emerald-400 text-sm border-b border-emerald-500/30 pb-1">
            ${gauge.stationName}
          </div>
          <div class="text-[11px] text-slate-300">Station ID: <span class="text-white font-bold">${gauge.stationId}</span></div>
          <div class="text-[11px] text-slate-300">Water Level: <span class="text-emerald-300 font-bold">${gauge.waterLevelMeters.toFixed(3)} m</span></div>
          <div class="text-[11px] text-slate-300">Discharge Flow: <span class="text-cyan-300 font-bold">${gauge.dischargeM3s.toFixed(3)} m³/s</span></div>
          <div class="text-[11px] text-slate-300">Trend: <span class="text-emerald-400 font-semibold">${gauge.trend}</span></div>
          <div class="text-[11px] text-slate-300">Reading: <span class="text-white">${formatUpdated(gauge.timestamp)}</span></div>
          <div class="text-[10px] text-emerald-400 pt-1 font-semibold">• LIVE WATEROFFICE TELEMETRY</div>
        </div>
      `);
    });
  }, [riverGauges, layers.river]);

  // Render Listowel Memorial Hospital Helipad (CPN5)
  useEffect(() => {
    if (!helipadGroupRef.current || !mapInstanceRef.current) return;
    helipadGroupRef.current.clearLayers();

    if (!layers.helipad) return;

    const icon = L.divIcon({
      className: 'helipad-marker-icon',
      html: `
        <div class="relative flex items-center justify-center w-8 h-8 rounded-full bg-slate-950/95 border-2 border-rose-500 text-rose-400 shadow-[0_0_15px_rgba(239,68,68,0.5)] cursor-pointer">
          <span class="font-tactical font-black text-xs">H</span>
          <span class="absolute -bottom-4 whitespace-nowrap text-[8px] bg-slate-950/90 text-rose-300 px-1 rounded border border-rose-500/40 font-mono">LMH HELIPORT</span>
        </div>
      `,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const marker = L.marker(LISTOWEL_HELIPAD_COORDS, { icon, zIndexOffset: 75 }).addTo(helipadGroupRef.current);

    // 1.2km approach radius circle
    L.circle(LISTOWEL_HELIPAD_COORDS, {
      radius: 1200,
      color: '#ef4444',
      weight: 1.5,
      opacity: 0.6,
      fillColor: '#ef4444',
      fillOpacity: 0.05,
      dashArray: '4, 6',
    }).addTo(helipadGroupRef.current);

    marker.bindPopup(`
      <div class="p-2 space-y-1 text-xs font-mono">
        <div class="font-bold text-rose-400 text-sm border-b border-rose-500/30 pb-1 flex items-center justify-between">
          <span>LISTOWEL MEMORIAL HOSPITAL</span>
          <span class="text-[9px] bg-rose-950 px-1 rounded border border-rose-500">CPN5</span>
        </div>
        <div class="text-[11px] text-slate-300">ICAO / Identifier: <span class="text-white font-bold">CPN5 (Heliport)</span></div>
        <div class="text-[11px] text-slate-300">Primary Operator: <span class="text-rose-300 font-semibold">Ornge Air Ambulance (Rotary 793)</span></div>
        <div class="text-[11px] text-slate-300">Coordinates: <span class="text-white">43.7372°N, 80.9568°W</span></div>
        <div class="text-[10px] text-slate-400 pt-1">Critical Care Trauma Rendezvous & Landing Zone</div>
      </div>
    `);
  }, [layers.helipad]);

  // Render Lake Huron Snow Squall Streamer Trajectory
  useEffect(() => {
    if (!squallGroupRef.current || !mapInstanceRef.current) return;
    squallGroupRef.current.clearLayers();

    if (!layers.squall) return;

    // Only draw a corridor when the squall model says one is active (no placeholder corridor)
    if (!squallTrajectory?.isActive || squallTrajectory.streamerPolygon.length < 3) return;
    const polygonCoords = squallTrajectory.streamerPolygon;

    const polygon = L.polygon(polygonCoords as L.LatLngExpression[], {
      color: '#38bdf8',
      weight: 2,
      opacity: 0.8,
      fillColor: '#0284c7',
      fillOpacity: 0.18,
      dashArray: '6, 8',
    }).addTo(squallGroupRef.current);

    polygon.bindPopup(`
      <div class="p-2 space-y-1.5 text-xs font-mono max-w-[280px]">
        <div class="font-bold text-sky-400 text-sm border-b border-sky-500/30 pb-1 flex items-center gap-1.5">
          <span>LAKE-EFFECT SNOW (SITE ESTIMATE)</span>
        </div>
        <div class="text-[10px] text-slate-400 leading-normal">
          ${squallTrajectory?.summary || 'Lake effect squall streamer corridor projected downwind across North Perth.'}
        </div>
      </div>
    `);
  }, [layers.squall, squallTrajectory]);

  // Render ISS Satellite Live Marker
  useEffect(() => {
    if (!issGroupRef.current || !mapInstanceRef.current) return;
    issGroupRef.current.clearLayers();

    if (!layers.satellites || !iss) return;

    const icon = L.divIcon({
      className: 'iss-marker-icon',
      html: `
        <div class="relative flex items-center justify-center w-8 h-8 rounded-full bg-slate-950/95 border-2 border-purple-400 text-purple-300 shadow-[0_0_15px_#c084fc] cursor-pointer">
          <svg class="w-4 h-4 animate-spin" style="animation-duration: 30s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="3"/>
            <path d="M3 12h3M18 12h3M12 3v3M12 18v3"/>
          </svg>
          <span class="absolute -bottom-4 whitespace-nowrap text-[8px] bg-slate-950/90 text-purple-300 px-1 rounded border border-purple-500/40 font-mono">ISS (${iss.altitudeKm}km)</span>
        </div>
      `,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const marker = L.marker([iss.latitude, iss.longitude], { icon, zIndexOffset: 95 }).addTo(
      issGroupRef.current
    );

    // 800km visibility footprint radius
    L.circle([iss.latitude, iss.longitude], {
      radius: 800000,
      color: '#c084fc',
      weight: 1,
      opacity: 0.4,
      fillColor: '#c084fc',
      fillOpacity: 0.04,
    }).addTo(issGroupRef.current);

    marker.bindPopup(`
      <div class="p-2 space-y-1 text-xs font-mono">
        <div class="font-bold text-purple-400 text-sm border-b border-purple-500/30 pb-1">
          INTERNATIONAL SPACE STATION (ISS)
        </div>
        <div class="text-[11px] text-slate-300">Altitude: <span class="text-white font-bold">${iss.altitudeKm} km</span></div>
        <div class="text-[11px] text-slate-300">Velocity: <span class="text-white font-bold">${iss.velocityKmh.toLocaleString()} km/h</span></div>
        <div class="text-[11px] text-slate-300">Dist to Listowel: <span class="text-cyan-300 font-bold">${iss.distanceKmToListowel} km</span></div>
      </div>
    `);
  }, [layers.satellites, iss]);

  // Render USGS Earthquakes
  useEffect(() => {
    if (!seismicGroupRef.current || !mapInstanceRef.current) return;
    seismicGroupRef.current.clearLayers();

    if (!layers.seismic || !earthquakes || earthquakes.length === 0) return;

    earthquakes.forEach((eq) => {
      const isSignificant = eq.magnitude >= 2.0;

      const icon = L.divIcon({
        className: 'seismic-marker-icon',
        html: `
          <div class="relative flex items-center justify-center cursor-pointer pointer-events-auto">
            <div class="w-7 h-7 rounded-full ${
              isSignificant
                ? 'bg-rose-500/30 border-2 border-rose-400 shadow-[0_0_15px_#f43f5e]'
                : 'bg-amber-500/25 border-2 border-amber-400 shadow-[0_0_10px_#f59e0b]'
            } flex items-center justify-center">
              <span class="text-[9px] font-bold font-mono ${isSignificant ? 'text-rose-200' : 'text-amber-200'}">
                ${eq.magnitude}
              </span>
            </div>
            <div class="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-950/90 text-[8px] font-mono px-1 py-0.2 rounded border border-amber-500/40 text-amber-300">
              ${eq.place.split(',')[0]}
            </div>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([eq.latitude, eq.longitude], { icon, zIndexOffset: 75 })
        .addTo(seismicGroupRef.current!);

      marker.bindPopup(`
        <div class="p-2 space-y-1 text-xs font-mono">
          <div class="flex items-center justify-between border-b border-amber-500/40 pb-1">
            <span class="font-bold text-amber-400 text-sm">M ${eq.magnitude} EARTHQUAKE</span>
            <span class="text-[9px] text-slate-400 font-bold">USGS LIVE</span>
          </div>
          <div class="text-white font-semibold text-xs pt-0.5">${eq.place}</div>
          <div class="grid grid-cols-2 gap-x-2 gap-y-1 pt-1 text-slate-300 text-[11px]">
            <div>DEPTH: <span class="text-white">${eq.depthKm} km</span></div>
            <div>TIME: <span class="text-slate-400">${eq.time}</span></div>
            <div class="col-span-2 pt-1 border-t border-slate-800 text-cyan-300">
              DISTANCE TO LISTOWEL: <span class="font-bold text-white">${eq.distanceKmToListowel} km</span>
            </div>
          </div>
        </div>
      `);
    });
  }, [earthquakes, layers.seismic]);

  // Military & CAF Installations and Flights Layer
  useEffect(() => {
    if (!militaryGroupRef.current) return;
    militaryGroupRef.current.clearLayers();

    if (!layers.military) return;

    // 1. Canadian Armed Forces Installations
    CANADIAN_MILITARY_INSTALLATIONS.forEach((base) => {
      const typeColor =
        base.type === 'BASE'
          ? 'bg-red-600 border-red-400 text-white'
          : base.type === 'TRAINING_RANGE'
          ? 'bg-amber-600 border-amber-400 text-white'
          : base.type === 'AMMUNITION_DEPOT'
          ? 'bg-rose-700 border-rose-300 text-white'
          : 'bg-slate-800 border-cyan-400 text-cyan-300';

      const icon = L.divIcon({
        className: 'custom-military-base-marker',
        html: `
          <div class="relative group cursor-pointer">
            <div class="w-6 h-6 rounded-md ${typeColor} flex items-center justify-center border shadow-[0_0_12px_rgba(239,68,68,0.5)]">
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>
            </div>
            <div class="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-950/90 text-[8px] font-mono px-1 py-0.2 rounded border border-red-500/50 text-red-300 font-bold shadow-lg">
              ${base.name.split('(')[0].trim()}
            </div>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([base.latitude, base.longitude], { icon, zIndexOffset: 85 })
        .addTo(militaryGroupRef.current!);

      marker.bindPopup(`
        <div class="p-2 space-y-1.5 text-xs font-mono">
          <div class="flex items-center justify-between border-b border-red-500/40 pb-1">
            <span class="font-bold text-red-400 text-xs">CAF INSTALLATION</span>
            <span class="text-[9px] px-1 py-0.2 bg-red-950 text-red-200 border border-red-500/40 rounded">${base.type}</span>
          </div>
          <div class="text-white font-bold text-sm">${base.name}</div>
          <div class="text-[11px] text-slate-300">${base.description}</div>
          <div class="pt-1.5 border-t border-slate-800 grid grid-cols-2 gap-1 text-[10px]">
            <div>COMMAND: <span class="text-cyan-300 font-semibold">${base.command}</span></div>
            <div>DIST TO LISTOWEL: <span class="text-amber-300 font-bold">${base.distanceKmToListowel} km</span></div>
          </div>
        </div>
      `);
    });

    // 2. Live Military Flights (api.adsb.lol/v2/mil)
    milFlights.forEach((ac) => {
      const heading = ac.headingDeg ?? 0;
      const icon = L.divIcon({
        className: 'custom-mil-flight-marker',
        html: `
          <div class="relative group cursor-pointer">
            <div class="w-6 h-6 rounded-full bg-red-950/90 border border-red-400 flex items-center justify-center shadow-[0_0_15px_rgba(239,68,68,0.7)]" style="transform: rotate(${heading}deg);">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none" class="text-red-400"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.3c.4-.2.6-.6.5-1.1z"/></svg>
            </div>
            <div class="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap bg-red-950 text-[8px] font-mono px-1 py-0.2 rounded border border-red-500 text-red-200 font-bold">
              ${ac.callsign}
            </div>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([ac.latitude, ac.longitude], { icon, zIndexOffset: 95 })
        .addTo(militaryGroupRef.current!);

      marker.on('click', () => {
        // Map to FlightData format for God's Eye target tracking
        onSelectFlight({
          icao24: ac.hex,
          callsign: ac.callsign,
          originCountry: 'MILITARY / DND',
          latitude: ac.latitude,
          longitude: ac.longitude,
          altitudeMeters: ac.altitudeFeet ? Math.round(ac.altitudeFeet * 0.3048) : null,
          altitudeFeet: ac.altitudeFeet,
          velocityKmh: ac.speedKnots ? Math.round(ac.speedKnots * 1.852) : null,
          trackHeading: ac.headingDeg,
          verticalRate: null,
          onGround: false,
          squawk: ac.squawk || null,
          distanceKmToListowel: ac.distanceKmToListowel,
          aircraftType: ac.aircraftType || 'Military Airframe',
          registration: ac.registration,
        });
      });

      marker.bindPopup(`
        <div class="p-2 space-y-1.5 text-xs font-mono">
          <div class="flex items-center justify-between border-b border-red-500/40 pb-1">
            <span class="font-bold text-red-400 text-xs">${ac.callsign}</span>
            <span class="text-[9px] px-1 py-0.2 bg-red-900 text-white rounded font-bold">MIL ADSB</span>
          </div>
          <div class="grid grid-cols-2 gap-1 text-[11px] text-slate-300">
            <div>TYPE: <span class="text-white font-bold">${ac.aircraftType || 'N/A'}</span></div>
            <div>REG: <span class="text-white font-bold">${ac.registration || ac.hex}</span></div>
            <div>ALT: <span class="text-white font-bold">${ac.altitudeFeet ? ac.altitudeFeet.toLocaleString() + ' ft' : 'N/A'}</span></div>
            <div>SPEED: <span class="text-white font-bold">${ac.speedKnots ? ac.speedKnots + ' kts' : 'N/A'}</span></div>
            <div>HEADING: <span class="text-white font-bold">${ac.headingDeg ?? 0}°</span></div>
            <div>SQUAWK: <span class="text-amber-300 font-bold">${ac.squawk || 'AUTO'}</span></div>
          </div>
          <div class="pt-1.5 border-t border-slate-800 text-cyan-300 text-[10px]">
            DISTANCE TO LISTOWEL: <span class="text-white font-bold">${ac.distanceKmToListowel} km</span>
          </div>
        </div>
      `);
    });
  }, [milFlights, layers.military]);

  return (
    <div className="relative w-full h-full">
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* Top Floating Quick Preset Bar */}
      {onApplyPreset && (
        <div className="absolute top-3 left-3 sm:left-4 z-20 flex items-center gap-1.5 p-1 rounded bg-slate-950/90 border border-cyan-500/40 backdrop-blur-md font-mono text-[10px] shadow-2xl overflow-x-auto max-w-[calc(100vw-32px)]">
          <span className="text-[9px] text-slate-500 px-1 font-semibold uppercase tracking-wider hidden sm:inline">
            PRESETS:
          </span>
          <button
            onClick={() => onApplyPreset('all')}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-cyan-500/50 cursor-pointer transition-all whitespace-nowrap"
          >
            ALL
          </button>
          <button
            onClick={() => onApplyPreset('weather')}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-cyan-300 hover:text-cyan-200 border border-slate-800 hover:border-cyan-500/50 cursor-pointer transition-all whitespace-nowrap"
          >
            WEATHER & SQUALL
          </button>
          <button
            onClick={() => onApplyPreset('rivers')}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-emerald-300 hover:text-emerald-200 border border-slate-800 hover:border-emerald-500/50 cursor-pointer transition-all whitespace-nowrap"
          >
            RIVERS & FLOOD
          </button>
          <button
            onClick={() => onApplyPreset('airspace')}
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-amber-300 hover:text-amber-200 border border-slate-800 hover:border-amber-500/50 cursor-pointer transition-all whitespace-nowrap"
          >
            AIRSPACE & SEA
          </button>
        </div>
      )}

      {/* God's Eye Target Acquisition & Tracking Lock Card (bilawalsidhu/gods-eye-view) */}
      {(selectedFlight || selectedVessel) && (
        <div className="absolute top-14 sm:top-16 right-3 sm:right-4 z-20 bg-slate-950/95 border border-cyan-400 rounded-lg p-3 font-mono shadow-[0_0_30px_rgba(0,242,254,0.25)] backdrop-blur-md w-72 sm:w-80 text-xs">
          {/* Header */}
          <div className="flex items-center justify-between pb-1.5 border-b border-cyan-500/30 mb-2">
            <div className="flex items-center gap-1.5">
              <Target className="w-4 h-4 text-cyan-400" />
              <span className="font-tactical font-bold text-white tracking-wider text-xs">
                Tracking
              </span>
            </div>
            <button
              onClick={() => {
                if (onSelectFlight) onSelectFlight(null);
                if (onSelectVessel) onSelectVessel(null);
                setCameraTrackLock(false);
              }}
              className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <TargetSummary flight={selectedFlight} vessel={selectedVessel} />

          {/* Action Row */}
          <div className="pt-2 mt-2 border-t border-slate-800 flex items-center justify-between">
            <button
              onClick={() => setCameraTrackLock(!cameraTrackLock)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-tactical font-bold cursor-pointer transition-colors ${
                cameraTrackLock
                  ? 'bg-cyan-500 text-black shadow-[0_0_12px_#00f2fe]'
                  : 'bg-black/60 text-cyan-400 border border-cyan-500/50 hover:bg-cyan-950/40'
              }`}
            >
              {cameraTrackLock ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              {cameraTrackLock ? 'TRACK LOCK: ENGAGED' : 'CAMERA TRACK LOCK'}
            </button>
            <span className="text-[9px] text-slate-500 font-mono">NORTH PERTH SENSOR MESH</span>
          </div>
        </div>
      )}

      {/* Live Weather Radar Player HUD (Visible when Radar Layer is Active) */}
      {layers.radar && radarData && radarData.frames.length > 0 && (
        <div data-map-overlay className={`absolute bottom-36 sm:bottom-16 left-3 right-3 sm:right-auto sm:left-5 z-20 bg-slate-950/95 border border-cyan-500/50 rounded-lg p-2 font-mono shadow-[0_0_25px_rgba(0,242,254,0.15)] backdrop-blur-md transition-all ${
          isRadarMinimized ? 'max-w-xs' : 'max-w-sm sm:max-w-md p-2.5'
        }`}>
          {isRadarMinimized ? (
            /* Compact / Minimized Single-Row Mode */
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-1.5 font-bold text-white">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[10px] tracking-wider text-cyan-200">
                  {radarEngine === 'loop' ? 'RADAR' : 'ECCC'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setIsPlayingRadar(!isPlayingRadar)}
                  className="flex items-center justify-center w-5 h-5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition-all shadow-[0_0_8px_#00f2fe] cursor-pointer"
                  title={isPlayingRadar ? 'Pause Radar Loop' : 'Play Radar Loop'}
                >
                  {isPlayingRadar ? (
                    <Pause className="w-2.5 h-2.5 fill-current" />
                  ) : (
                    <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                  )}
                </button>
                <span className="text-[9px] font-bold text-cyan-300 bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-500/30">
                  {radarFrameIndex >= 0 && radarData.frames[radarFrameIndex]
                    ? radarData.frames[radarFrameIndex].formattedTime
                    : 'LIVE'}
                </span>
                <button
                  onClick={() => setIsRadarMinimized(false)}
                  className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 cursor-pointer ml-0.5"
                  title="Expand Radar Loop Controls & Storm View"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ) : (
            /* Full Expanded Mode */
            <>
              {/* Header */}
              <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="text-[11px] font-tactical font-bold text-white tracking-wider">
                    {radarEngine === 'loop' ? 'EXETER COMPOSITE LOOP' : 'ECCC 1KM NATIVE RADAR'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center bg-black/60 rounded border border-slate-800 p-0.5">
                    <button
                      onClick={() => setRadarEngine('loop')}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                        radarEngine === 'loop'
                          ? 'bg-cyan-500 text-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      LOOP
                    </button>
                    <button
                      onClick={() => setRadarEngine('eccc')}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                        radarEngine === 'eccc'
                          ? 'bg-cyan-500 text-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      ECCC 1KM
                    </button>
                  </div>

                  {radarEngine === 'loop' && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        isPlayingRadar
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isPlayingRadar ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                        }`}
                      />
                      {isPlayingRadar ? 'LOOPING' : 'PAUSED'}
                    </span>
                  )}

                  <span className="text-[10px] font-bold text-cyan-400 bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-500/30">
                    {radarEngine === 'loop'
                      ? radarFrameIndex >= 0 && radarData.frames[radarFrameIndex]
                        ? `${radarData.frames[radarFrameIndex].formattedTime} (${radarFrameIndex + 1}/${radarData.frames.length})`
                        : 'LIVE'
                      : 'NATIVE ECCC'}
                  </span>

                  <button
                    onClick={() => setIsRadarMinimized(true)}
                    className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 cursor-pointer ml-0.5"
                    title="Minimize Radar HUD to compact bar"
                  >
                    <Minimize2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* North Perth Radar Atmospheric Status */}
              <div className="flex items-center justify-between text-[9px] bg-slate-900/80 rounded px-2 py-1 mb-2 border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                  NORTH PERTH: <span className="text-white font-bold">CLEAR (0.0 mm/h)</span>
                </span>
                <span className="text-slate-500 font-mono">13 FRAMES BUFFERED</span>
              </div>

              {/* Controls Bar */}
              <div className="flex items-center gap-2 mb-2">
                {/* Play / Pause Button */}
                <button
                  onClick={() => setIsPlayingRadar(!isPlayingRadar)}
                  className="flex items-center justify-center w-7 h-7 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition-all shadow-[0_0_10px_#00f2fe] cursor-pointer flex-shrink-0"
                  title={isPlayingRadar ? 'Pause' : 'Play Loop'}
                >
                  {isPlayingRadar ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>

                {/* Step Back */}
                <button
                  onClick={() => {
                    setIsPlayingRadar(false);
                    setRadarFrameIndex((prev) => (prev > 0 ? prev - 1 : radarData.frames.length - 1));
                  }}
                  className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 cursor-pointer"
                  title="Previous Frame"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>

                {/* Frame Scrubber */}
                <input
                  type="range"
                  min={0}
                  max={radarData.frames.length - 1}
                  value={radarFrameIndex >= 0 ? radarFrameIndex : radarData.frames.length - 1}
                  onChange={(e) => {
                    setIsPlayingRadar(false);
                    setRadarFrameIndex(parseInt(e.target.value));
                  }}
                  className="flex-1 accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none"
                />

                {/* Step Forward */}
                <button
                  onClick={() => {
                    setIsPlayingRadar(false);
                    setRadarFrameIndex((prev) => (prev + 1) % radarData.frames.length);
                  }}
                  className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 cursor-pointer"
                  title="Next Frame"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Color Scheme & Status Footer */}
              <div className="flex items-center justify-between text-[9px] text-slate-400 pt-1 border-t border-slate-800/60">
                <div className="flex items-center gap-1.5">
                  <span>PALETTE:</span>
                  <button
                    onClick={() => setRadarColorScheme(2)}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      radarColorScheme === 2
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    BLUE
                  </button>
                  <button
                    onClick={() => setRadarColorScheme(8)}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      radarColorScheme === 8
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    NEXRAD
                  </button>
                  <button
                    onClick={() => setRadarColorScheme(4)}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      radarColorScheme === 4
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    RAINBOW
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => mapInstanceRef.current?.flyTo([46.0, -81.5], 6.5, { duration: 1.2 })}
                    className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 hover:border-cyan-400 cursor-pointer text-[9px] font-bold"
                    title="Pan to view active regional precipitation storm echoes over Ontario / Great Lakes"
                  >
                    REGIONAL STORM
                  </button>
                  <button
                    onClick={() => mapInstanceRef.current?.flyTo(NORTH_PERTH_COORDS, 11, { duration: 1.2 })}
                    className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 hover:border-slate-500 cursor-pointer text-[9px] font-bold"
                    title="Focus on North Perth / Listowel HQ"
                  >
                    LISTOWEL HQ
                  </button>
                </div>
              </div>
            </>
          )}

          {/* What's actually on radar near North Perth (latest ECCC scan) */}
          <div className="mt-1.5 pt-1.5 border-t border-slate-800">
            <RadarPrecipStatus
              onShow={(nearest) => {
                if (!mapInstanceRef.current) return;
                mapInstanceRef.current.flyToBounds(
                  L.latLngBounds([NORTH_PERTH_COORDS, [nearest.lat, nearest.lon]]),
                  { padding: [60, 60], maxZoom: 10, duration: 1.5 }
                );
              }}
            />
          </div>
        </div>
      )}

      {/* Map Style Selector Bar */}
      <div data-map-overlay className="absolute bottom-16 left-3 right-3 sm:right-auto sm:bottom-5 sm:left-5 z-20 flex flex-wrap items-center bg-slate-950/95 border border-cyan-500/40 rounded p-1 font-mono text-[10px] sm:text-xs backdrop-blur-md shadow-2xl gap-1 max-w-[calc(100vw-24px)] overflow-x-auto">
        <button
          onClick={() => setMapStyle('streets')}
          className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded transition-all font-semibold whitespace-nowrap ${
            mapStyle === 'streets'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_#00f2fe]'
              : 'text-slate-300 hover:text-white hover:bg-slate-900'
          }`}
        >
          <MapPin className="w-3 h-3" />
          Streets
        </button>
        <button
          onClick={() => setMapStyle('tactical')}
          className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded transition-all font-semibold whitespace-nowrap ${
            mapStyle === 'tactical'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_#00f2fe]'
              : 'text-slate-300 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Layers className="w-3 h-3" />
          Dark
        </button>
        <button
          onClick={() => setMapStyle('satellite')}
          className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded transition-all font-semibold whitespace-nowrap ${
            mapStyle === 'satellite'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_#00f2fe]'
              : 'text-slate-300 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Navigation2 className="w-3 h-3" />
          Satellite
        </button>
        <button
          onClick={() => setMapStyle('topo')}
          className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded transition-all font-semibold whitespace-nowrap ${
            mapStyle === 'topo'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_#00f2fe]'
              : 'text-slate-300 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Mountain className="w-3 h-3" />
          Terrain
        </button>

        {/* Subtle Sector Selector */}
        <div className="h-3 w-px bg-slate-800 mx-0.5 hidden sm:block" />
        <select
          onChange={(e) => {
            const town = NORTH_PERTH_TOWNS.find((t) => t.id === e.target.value);
            if (town) mapInstanceRef.current?.flyTo(town.coords, 13, { duration: 1.2 });
            e.target.value = '';
          }}
          defaultValue=""
          className="bg-slate-900 border border-slate-700/80 rounded px-1.5 py-1 text-[10px] sm:text-[11px] text-slate-300 font-mono hover:border-cyan-500/50 focus:outline-none cursor-pointer max-w-[120px] sm:max-w-none"
        >
          <option value="" disabled>
            Go to town…
          </option>
          {NORTH_PERTH_TOWNS.map((town) => (
            <option key={town.id} value={town.id}>
              {town.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
