import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

if (typeof window !== 'undefined' && (maplibregl as any).setWorkerUrl) {
  (maplibregl as any).setWorkerUrl(maplibreWorkerUrl);
}
import {
  FlightData,
  RiverGaugeData,
  ActiveLayers,
  OpticMode,
} from '../services/types';
import { NORTH_PERTH_COORDS, NORTH_PERTH_TOWNS } from '../services/api';
import { NORTH_PERTH_AGRI_HUBS } from '../services/agri';
import { cameraPopupHtml, attachLiveCamera, escapeHtml } from '../services/cameras';
import { SquallTrajectory, LISTOWEL_HELIPAD_COORDS } from '../services/squall';
import { SeismicEvent } from '../services/hazards';
import { fetchEcccRadarTimes } from '../services/radar';
import { RadarPrecipStatus } from './RadarPrecipStatus';
import { overlayClearance, fadeOverlaysUnder, restoreOverlays } from '../services/popupClearance';
import {
  Ontario511Report,
  eventKind,
  EVENT_STYLE,
  conditionLevel,
  CONDITION_STYLE,
  ROAD_CASING,
  eventPopupHtml,
  conditionPopupHtml,
  loadPopupHtml,
} from '../services/ontario511';
import { GOOGLE_MAPS_KEY, attachGoogle3DTiles, Google3DTilesHandle } from '../services/google3dTiles';
import type { TrafficCamera } from '../services/types';
import { MilitaryFlight, CANADIAN_MILITARY_INSTALLATIONS } from '../services/godseye';
import { MaritimeVessel } from '../services/maritime';
import { IssTelemetry } from '../services/space';
import { buildContacts, Contact, KIND_STYLE } from './godseye/contacts';
import { TrackCard } from './godseye/TrackCard';
import { TacticalHud } from './godseye/TacticalHud';
import { Weather4DControl, WX_STEPS, WX_NOW_INDEX } from './godseye/Weather4DControl';
import {
  GEOMET_LAYERS,
  geometTiles,
  fetchGeometTimeRanges,
  snapToRange,
  sunElevationDeg,
  fetchFireHotspots,
  FireHotspot,
  TimeRange,
} from '../services/weather4d';
import { readSharedView, buildShareUrl } from '../services/shareLink';
import {
  SAT_GROUPS,
  SatGroupId,
  TrackedSat,
  fetchSatGroup,
  satContacts,
  groundTrack,
  nextPasses,
} from '../services/satellites';
import { SatellitePanel, UpcomingPass } from './godseye/SatellitePanel';
import { AIRCRAFT_CREDIT, ONTARIO511_CREDIT } from '../services/credits';
import {
  RotateCw,
  Compass,
  Plane,
  Ship,
  Crosshair,
  X,
  Orbit,
  ArrowUpRight,
  Eye,
  MapPin,
  Waves,
  Shield,
  Layers,
  Play,
  Pause,
  Building2,
  Share2,
  ScanLine,
} from 'lucide-react';

// Environment Canada 1 km radar, animated. Rain and snow are separate WMS layers (GeoMet allows one
// layer per request). Every frame is its own hidden raster layer so the loop swaps instantly once loaded.
const RADAR_PRODUCTS = [
  { key: 'rain', wms: 'RADAR_1KM_RRAI' },
  { key: 'snow', wms: 'RADAR_1KM_RSNO' },
] as const;
const RADAR_FRAME_COUNT = 8; // 8 scans x 6 min = ~45 min loop
const RADAR_REFRESH_MS = 6 * 60 * 1000; // ECCC publishes a scan every 6 minutes
const RADAR_FRAME_MS = 700;
const RADAR_LAST_FRAME_HOLD = 3; // linger on the latest scan for 3 ticks
const radarFrameId = (product: string, time: string) => `radar-${product}-${time}`;
const ecccRadarTiles = (wmsLayer: string, time: string) =>
  `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=${wmsLayer}&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true&time=${time}`;
// ---- GeoJSON overlay helpers (squall corridor, helipad approach ring, ISS footprint) ----
type Ring = [number, number][]; // [lon, lat]
const circleRing = (lat: number, lon: number, radiusKm: number, steps = 72): Ring => {
  const ring: Ring = [];
  const latR = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    const dLat = (radiusKm / 111.32) * Math.cos(a);
    const dLon = (radiusKm / (111.32 * Math.cos(latR))) * Math.sin(a);
    ring.push([lon + dLon, lat + dLat]);
  }
  return ring;
};
const polygonFC = (ring: Ring | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : [],
});
// Create the source + fill/outline layers once, then just swap data (empty = hidden)
function setPolygonOverlay(map: maplibregl.Map, id: string, ring: Ring | null, color: string, fillOpacity: number, dashed = true) {
  const data = polygonFC(ring);
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  if (src) {
    src.setData(data);
    return;
  }
  map.addSource(id, { type: 'geojson', data });
  map.addLayer({ id: `${id}-fill`, type: 'fill', source: id, paint: { 'fill-color': color, 'fill-opacity': fillOpacity } });
  map.addLayer({
    id: `${id}-line`,
    type: 'line',
    source: id,
    paint: { 'line-color': color, 'line-width': 1.5, 'line-opacity': 0.8, ...(dashed ? { 'line-dasharray': [3, 3] } : {}) },
  });
}
const DROUGHT_TILES =
  'https://agriculture.canada.ca/imagery-images/services/canadian_drought_monitor/ImageServer/WMSServer?service=WMS&version=1.3.0&request=GetMap&layers=canadian_drought_monitor:canadian_drought_monitor&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true';

const markerHtmlPopup = (html: string) =>
  new maplibregl.Popup({ offset: 16, maxWidth: '300px', className: 'hud-popup' }).setHTML(html);

// Esri basemap layers swapped out while Google 3D tiles are on (Google's tiles replace the imagery and terrain)
const ESRI_BASEMAP_LAYERS = ['satellite-layer', 'roads-layer', 'labels-layer'];
// Sources and layers can be added once the base style is in. Not isStyleLoaded(): that stays false
// while any tiles load, and by then 'load' has usually fired, so a layer waiting on it never appears.
const styleReady = (map: maplibregl.Map) => !!map.getLayer('roads-layer');
const MAP_TERRAIN = { source: 'dem-terrain', exaggeration: 1.6 };

const formatRadarTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit' });

const floor10 = (ms: number) => Math.floor(ms / 600_000) * 600_000;
const wxClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' });
const TRACK_ZOOM: Record<Contact['kind'], number> = {
  flight: 11,
  military: 10,
  vessel: 11,
  satellite: 3.5,
  camera: 13,
  fire: 9,
  quake: 7,
};
const MOVING = new Set<Contact['kind']>(['flight', 'military', 'vessel']);
const TRAIL_MAX = 150;
const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

// Raster overlay whose tiles are swapped as the timeline moves (one source per product)
function setTimedRaster(map: maplibregl.Map, id: string, url: string | null, opacity: number, beforeId?: string) {
  const src = map.getSource(id) as maplibregl.RasterTileSource | undefined;
  if (!url) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    return;
  }
  if (!src) {
    map.addSource(id, { type: 'raster', tiles: [url], tileSize: 256, attribution: 'Weather © Environment and Climate Change Canada' });
    const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacity, 'raster-fade-duration': 0 } }, before);
    return;
  }
  if ((src as any).tiles?.[0] !== url) src.setTiles([url]);
  map.setLayoutProperty(id, 'visibility', 'visible');
}

interface GodsEye3DViewProps {
  layers: ActiveLayers;
  flights: FlightData[];
  riverGauges: RiverGaugeData[];
  selectedFlight: FlightData | null;
  onSelectFlight: (flight: FlightData | null) => void;
  radarOpacity: number;
  iss?: IssTelemetry | null;
  vessels?: MaritimeVessel[];
  opticMode?: OpticMode;
  selectedVessel?: MaritimeVessel | null;
  onSelectVessel?: (vessel: MaritimeVessel | null) => void;
  milFlights?: MilitaryFlight[];
  cameras?: TrafficCamera[];
  ontario511?: Ontario511Report | null; // null when the layer is off
  squallTrajectory?: SquallTrajectory | null;
  earthquakes?: SeismicEvent[];
  toolbarHost?: HTMLElement | null; // shared map-button row to put the View menu in
}

export const GodsEye3DView: React.FC<GodsEye3DViewProps> = ({
  layers,
  flights,
  riverGauges,
  selectedFlight,
  onSelectFlight,
  radarOpacity,
  iss,
  vessels = [],
  opticMode = 'normal',
  selectedVessel = null,
  onSelectVessel,
  milFlights = [],
  cameras = [],
  ontario511 = null,
  squallTrajectory = null,
  earthquakes = [],
  toolbarHost = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  // Live Camera Telemetry
  const [pitch, setPitch] = useState<number>(62);
  const [bearing, setBearing] = useState<number>(-25);
  const [zoom, setZoom] = useState<number>(11.5);
  const [center, setCenter] = useState<[number, number]>([NORTH_PERTH_COORDS[1], NORTH_PERTH_COORDS[0]]);

  // Auto-Orbit Recon State
  const [isOrbiting, setIsOrbiting] = useState<boolean>(false);
  const [radarTimes, setRadarTimes] = useState<string[]>([]);
  const [radarFrame, setRadarFrame] = useState<number>(0);
  const [isRadarPlaying, setIsRadarPlaying] = useState<boolean>(true);
  const [isViewMenuOpen, setIsViewMenuOpen] = useState<boolean>(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  // Close the View menu on an outside click or Escape
  useEffect(() => {
    if (!isViewMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) setIsViewMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsViewMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isViewMenuOpen]);
  const [showTelemetry, setShowTelemetry] = useState<boolean>(false);
  const orbitReqRef = useRef<number | null>(null);

  // Google Photorealistic 3D Tiles (only offered when a key is configured)
  const [isGoogle3D, setIsGoogle3D] = useState<boolean>(false);
  const [googleCredits, setGoogleCredits] = useState<string[]>([]);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Markers cache
  const markersRef = useRef<{ [id: string]: maplibregl.Marker }>({});
  const [mapInst, setMapInst] = useState<maplibregl.Map | null>(null);

  // A shared link may carry a camera and a tracked target
  const sharedRef = useRef(readSharedView());

  // Track anything: one locked target (aircraft, ship, satellite, camera, fire, quake), its trail and what's nearby
  const [trackKey, setTrackKey] = useState<string | null>(sharedRef.current?.track ?? null);
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [nearbyKm, setNearbyKm] = useState<number>(50);
  const trailsRef = useRef(new Map<string, [number, number][]>());
  const [trailTick, setTrailTick] = useState(0);
  const lastTrackedRef = useRef<Contact | null>(null);

  // Tactical HUD + share link
  const [hudOn, setHudOn] = useState<boolean>(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  // Satellites: CelesTrak groups propagated with SGP4, positions refreshed every 2 s
  const [satGroups, setSatGroups] = useState<Set<SatGroupId>>(() => new Set(SAT_GROUPS.filter((g) => g.defaultOn).map((g) => g.id)));
  const [satData, setSatData] = useState<Partial<Record<SatGroupId, TrackedSat[]>>>({});
  const [satLoading, setSatLoading] = useState<Set<SatGroupId>>(new Set());
  const [satNow, setSatNow] = useState<number>(() => Date.now());
  const [upcomingPasses, setUpcomingPasses] = useState<UpcomingPass[] | null>(null);

  // 4D weather timeline (clouds / lightning observed, wind forecast) and wildfire hotspots
  const [fires, setFires] = useState<FireHotspot[]>([]);
  const [wxIndex, setWxIndex] = useState<number>(WX_NOW_INDEX);
  const [wxPlaying, setWxPlaying] = useState<boolean>(false);
  const [wxBase, setWxBase] = useState<number>(() => floor10(Date.now()));
  const [wxRanges, setWxRanges] = useState<Record<string, TimeRange | null>>({});

  // Initialize MapLibre 3D Terrain & Globe
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      // Several data credits (imagery, ECCC radar, AAFC drought): keep them behind the ⓘ button
      attributionControl: { compact: true },
      center: sharedRef.current?.camera
        ? [sharedRef.current.camera.lon, sharedRef.current.camera.lat]
        : [NORTH_PERTH_COORDS[1], NORTH_PERTH_COORDS[0]], // [lon, lat]
      zoom: sharedRef.current?.camera?.zoom ?? 11.5,
      pitch: sharedRef.current?.camera?.pitch ?? 62,
      bearing: sharedRef.current?.camera?.bearing ?? -25,
      maxPitch: 85,
      style: {
        version: 8,
        sources: {
          'esri-satellite': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
            attribution: 'Esri World Imagery',
          },
          'esri-roads': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
          },
          'esri-labels': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
          },
          'dem-terrain': {
            type: 'raster-dem',
            tiles: [
              'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
            ],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
        },
        layers: [
          {
            id: 'satellite-layer',
            type: 'raster',
            source: 'esri-satellite',
            minzoom: 0,
            maxzoom: 22,
          },
          {
            id: 'roads-layer',
            type: 'raster',
            source: 'esri-roads',
            minzoom: 6,
            maxzoom: 22,
            paint: { 'raster-opacity': 0.75 },
          },
          {
            id: 'labels-layer',
            type: 'raster',
            source: 'esri-labels',
            minzoom: 6,
            maxzoom: 22,
            paint: { 'raster-opacity': 0.85 },
          },
        ],
        terrain: MAP_TERRAIN,
        sky: {
          'sky-color': '#070a11',
          'sky-horizon-blend': 0.6,
          'horizon-color': '#002b3d',
          'horizon-fog-blend': 0.8,
          'fog-color': '#050c18',
          'fog-ground-blend': 0.5,
        },
      },
    });

    // Add navigation controls
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    const updateCameraState = () => {
      setPitch(Math.round(map.getPitch()));
      setBearing(Math.round(map.getBearing()));
      setZoom(Math.round(map.getZoom() * 10) / 10);
      const c = map.getCenter();
      setCenter([Math.round(c.lng * 1000) / 1000, Math.round(c.lat * 1000) / 1000]);
    };

    map.on('pitch', updateCameraState);
    map.on('rotate', updateCameraState);
    map.on('zoom', updateCameraState);
    map.on('move', updateCameraState);

    mapRef.current = map;
    setMapInst(map);
    // Dragging the map yourself releases the camera lock
    map.on('dragstart', () => setIsLocked(false));

    // Compact attribution opens itself expanded the first time sources bring credits (any time after
    // 'load', and 'idle' may never fire while the radar loop repaints). Collapse it to the ⓘ button
    // the first time that happens; the user can still tap ⓘ to read the credits.
    const attrib = containerRef.current?.querySelector('.maplibregl-ctrl-attrib');
    const attribObserver = new MutationObserver(() => {
      if (attrib?.classList.contains('maplibregl-compact-show')) {
        attrib.classList.remove('maplibregl-compact-show');
        attribObserver.disconnect();
      }
    });
    if (attrib) attribObserver.observe(attrib, { attributes: true, attributeFilter: ['class'] });

    return () => {
      attribObserver.disconnect();
      if (orbitReqRef.current) cancelAnimationFrame(orbitReqRef.current);
      map.remove();
      mapRef.current = null;
      setMapInst(null);
      // Markers belonged to the removed map; forget them so a re-created map gets fresh ones
      markersRef.current = {};
    };
  }, []);

  // Continuous 360° Recon Orbit Loop
  useEffect(() => {
    if (!isOrbiting || !mapRef.current) {
      if (orbitReqRef.current) cancelAnimationFrame(orbitReqRef.current);
      return;
    }

    const orbitStep = () => {
      if (!mapRef.current) return;
      const currentBearing = mapRef.current.getBearing();
      mapRef.current.setBearing((currentBearing + 0.18) % 360);
      orbitReqRef.current = requestAnimationFrame(orbitStep);
    };

    orbitReqRef.current = requestAnimationFrame(orbitStep);
    return () => {
      if (orbitReqRef.current) cancelAnimationFrame(orbitReqRef.current);
    };
  }, [isOrbiting]);

  // Apply God's Eye Optic Shader (FLIR/NVG/CRT)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.classList.remove('optic-flir', 'optic-nvg', 'optic-crt');
    if (opticMode === 'flir') el.classList.add('optic-flir');
    else if (opticMode === 'nvg') el.classList.add('optic-nvg');
    else if (opticMode === 'crt') el.classList.add('optic-crt');
  }, [opticMode]);

  // Fly to coordinates requested elsewhere in the app (e.g. the header's ISS button)
  useEffect(() => {
    const onFocus = (e: Event) => {
      const { coords, zoom: z } = (e as CustomEvent<{ coords: [number, number]; zoom?: number }>).detail ?? {};
      if (!coords || !mapRef.current) return;
      setIsOrbiting(false);
      mapRef.current.flyTo({ center: [coords[1], coords[0]], zoom: z ?? 4, pitch: 40, duration: 1800 });
    };
    window.addEventListener('focus-coordinates', onFocus);
    return () => window.removeEventListener('focus-coordinates', onFocus);
  }, []);

  // ---- Area overlays: drought, squall corridor, helipad approach ring, ISS footprint ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      // AAFC drought monitor raster (below radar, above imagery)
      if (!map.getSource('aafc-drought')) {
        map.addSource('aafc-drought', {
          type: 'raster',
          tiles: [DROUGHT_TILES],
          tileSize: 256,
          attribution: 'Drought © Agriculture and Agri-Food Canada',
        });
        const firstRadar = map.getStyle().layers.find((l) => l.id.startsWith('radar-'))?.id ?? 'roads-layer';
        map.addLayer(
          { id: 'aafc-drought-layer', type: 'raster', source: 'aafc-drought', paint: { 'raster-opacity': 0.3 } },
          firstRadar
        );
      }
      map.setLayoutProperty('aafc-drought-layer', 'visibility', layers.drought ? 'visible' : 'none');

      // Squall corridor only when the model says a squall is active (no placeholder corridor)
      const squallRing =
        layers.squall && squallTrajectory?.isActive && squallTrajectory.streamerPolygon.length >= 3
          ? ([...squallTrajectory.streamerPolygon, squallTrajectory.streamerPolygon[0]].map(([la, lo]) => [lo, la]) as Ring)
          : null;
      setPolygonOverlay(map, 'squall-corridor', squallRing, '#38bdf8', 0.18);
      setPolygonOverlay(
        map,
        'helipad-approach',
        layers.helipad ? circleRing(LISTOWEL_HELIPAD_COORDS[0], LISTOWEL_HELIPAD_COORDS[1], 1.2) : null,
        '#ef4444',
        0.06
      );
      setPolygonOverlay(
        map,
        'iss-footprint',
        layers.satellites && iss ? circleRing(iss.latitude, iss.longitude, 800) : null,
        '#c084fc',
        0.04,
        false
      );
    };
    if (map.getLayer('roads-layer')) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [layers.drought, layers.squall, layers.helipad, layers.satellites, squallTrajectory, iss]);

  // ---- Satellites ----
  useEffect(() => {
    if (!layers.satellites) return;
    let cancelled = false;
    (async () => {
      for (const g of satGroups) {
        if (satData[g] || cancelled) continue;
        setSatLoading((prev) => new Set(prev).add(g));
        const sats = await fetchSatGroup(g);
        if (cancelled) return;
        setSatLoading((prev) => {
          const next = new Set(prev);
          next.delete(g);
          return next;
        });
        if (sats) setSatData((prev) => ({ ...prev, [g]: sats }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.satellites, satGroups]);

  useEffect(() => {
    if (!layers.satellites) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setSatNow(Date.now());
    }, 2000);
    return () => window.clearInterval(timer);
  }, [layers.satellites]);

  const activeSats = useMemo(() => {
    const seen = new Set<string>();
    const out: TrackedSat[] = [];
    SAT_GROUPS.forEach((g) => {
      if (!satGroups.has(g.id)) return;
      (satData[g.id] ?? []).forEach((sat) => {
        if (seen.has(sat.noradId)) return; // a satellite can be in several groups
        seen.add(sat.noradId);
        out.push(sat);
      });
    });
    return out;
  }, [satGroups, satData]);
  const satList = useMemo(
    () => (layers.satellites ? satContacts(activeSats, new Date(satNow)) : []),
    [layers.satellites, activeSats, satNow]
  );

  // Naked-eye passes over Listowel for space stations and the brightest satellites (computed in small batches)
  useEffect(() => {
    if (!layers.satellites) return;
    const pool = [...(satData.stations ?? []), ...(satData.visual ?? [])].filter(
      (sat, i, arr) => arr.findIndex((x) => x.noradId === sat.noradId) === i
    );
    if (pool.length === 0) return;
    let cancelled = false;
    let timer = 0;
    const found: UpcomingPass[] = [];
    const from = new Date();
    let i = 0;
    setUpcomingPasses(null);
    const step = () => {
      if (cancelled) return;
      const end = Math.min(pool.length, i + 15);
      for (; i < end; i++) {
        const sat = pool[i];
        nextPasses(sat.satrec, NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], from, 24, 10, 60, 3)
          .filter((pp) => pp.visible)
          .forEach((pp) => found.push({ ...pp, key: `satellite:${sat.noradId}`, name: sat.noradId === '25544' ? 'ISS' : sat.name }));
      }
      if (i < pool.length) timer = window.setTimeout(step, 0);
      else setUpcomingPasses(found.sort((a, b) => a.rise.getTime() - b.rise.getTime()).slice(0, 8));
    };
    timer = window.setTimeout(step, 50);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [layers.satellites, satData.stations, satData.visual]);

  // ---- Track anything ----
  const contacts = useMemo(
    () =>
      buildContacts({
        flights: layers.flights ? flights : [],
        milFlights: layers.military ? milFlights : [],
        vessels: layers.maritime ? vessels : [],
        iss: layers.satellites ? iss : null,
        satellites: satList,
        cameras: layers.cams ? cameras : [],
        fires: layers.fires ? fires : [],
        earthquakes: layers.seismic ? earthquakes : [],
      }),
    [layers.flights, layers.military, layers.maritime, layers.satellites, layers.cams, layers.fires, layers.seismic, flights, milFlights, vessels, iss, satList, cameras, fires, earthquakes]
  );
  const tracked = trackKey ? contacts.find((c) => c.key === trackKey) ?? null : null;
  if (tracked) lastTrackedRef.current = tracked;
  const shownTarget = tracked ?? (lastTrackedRef.current?.key === trackKey ? lastTrackedRef.current : null);

  const flightsRef = useRef(flights);
  flightsRef.current = flights;
  const vesselsRef = useRef(vessels);
  vesselsRef.current = vessels;
  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;

  const selectContact = useCallback(
    (c: Contact | null, fly = true) => {
      setTrackKey(c?.key ?? null);
      onSelectFlight(c?.kind === 'flight' ? flightsRef.current.find((f) => f.icao24 === c.id) ?? null : null);
      onSelectVessel?.(c?.kind === 'vessel' ? vesselsRef.current.find((v) => String(v.mmsi) === c.id) ?? null : null);
      if (!c) return;
      setIsLocked(true);
      setIsOrbiting(false);
      if (fly) mapRef.current?.flyTo({ center: [c.lon, c.lat], zoom: TRACK_ZOOM[c.kind], pitch: c.kind === 'satellite' ? 30 : 60, duration: 1200 });
    },
    [onSelectFlight, onSelectVessel]
  );
  // Marker click handlers are created once, so they call through a ref to the latest contacts
  const selectByKeyRef = useRef<(key: string) => void>(() => {});
  selectByKeyRef.current = (key: string) => {
    const c = contactsRef.current.find((x) => x.key === key);
    if (c) selectContact(c);
  };

  // Keep in step with selections made elsewhere (2D map, side panel)
  const prevSelRef = useRef<string | null>(null);
  useEffect(() => {
    const key = selectedFlight ? `flight:${selectedFlight.icao24}` : selectedVessel ? `vessel:${selectedVessel.mmsi}` : null;
    const prev = prevSelRef.current;
    prevSelRef.current = key;
    if (key && key !== trackKey) {
      setTrackKey(key);
      setIsLocked(true);
    } else if (!key && prev && trackKey === prev) {
      setTrackKey(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFlight?.icao24, selectedVessel?.mmsi]);

  // A shared link's target: once it shows up in the feed, select it properly
  useEffect(() => {
    if (!tracked || !sharedRef.current?.track || sharedRef.current.track !== tracked.key) return;
    sharedRef.current = { ...sharedRef.current, track: undefined };
    selectContact(tracked, !sharedRef.current.camera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked?.key]);

  // Trails: remember recent fixes for everything that moves, so a newly tracked target already has a trail
  useEffect(() => {
    const trails = trailsRef.current;
    const seen = new Set<string>();
    contacts.forEach((c) => {
      if (!MOVING.has(c.kind)) return;
      seen.add(c.key);
      const t = trails.get(c.key) ?? [];
      const last = t[t.length - 1];
      if (!last || Math.abs(last[0] - c.lon) > 1e-4 || Math.abs(last[1] - c.lat) > 1e-4) {
        t.push([c.lon, c.lat]);
        if (t.length > TRAIL_MAX) t.shift();
        trails.set(c.key, t);
      }
    });
    trails.forEach((_, k) => {
      if (!seen.has(k) && k !== trackKey) trails.delete(k);
    });
    setTrailTick((n) => n + 1);
  }, [contacts, trackKey]);

  const trackedSat = tracked?.kind === 'satellite' ? activeSats.find((x) => x.noradId === tracked.id) ?? null : null;
  useEffect(() => {
    if (!trackedSat || !trackKey) return;
    trailsRef.current.set(trackKey, groundTrack(trackedSat.satrec, new Date(satNow), 45, 30));
    setTrailTick((n) => n + 1);
  }, [trackedSat, trackKey, satNow]);
  const trackedSatPasses = useMemo(
    () => (trackedSat ? nextPasses(trackedSat.satrec, NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], new Date(), 24, 10, 30, 3) : []),
    // Recompute once a minute, not on every position tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trackedSat, Math.floor(satNow / 60_000)]
  );

  // Draw the tracked target's trail, fading toward its oldest fix
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const draw = () => {
      const pts = trackKey ? trailsRef.current.get(trackKey) ?? [] : [];
      // Satellites cross the antimeridian; split the line where it jumps
      const lines: [number, number][][] = [[]];
      pts.forEach((pt, i) => {
        if (i > 0 && Math.abs(pt[0] - pts[i - 1][0]) > 180) lines.push([]);
        lines[lines.length - 1].push(pt);
      });
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: lines
          .filter((l) => l.length > 1)
          .map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })),
      };
      const color = shownTarget ? KIND_STYLE[shownTarget.kind].color : '#22d3ee';
      const src = map.getSource('track-trail') as maplibregl.GeoJSONSource | undefined;
      if (!src) {
        map.addSource('track-trail', { type: 'geojson', data, lineMetrics: true });
        map.addLayer({
          id: 'track-trail-line',
          type: 'line',
          source: 'track-trail',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-width': 3 },
        });
      } else {
        src.setData(data);
      }
      map.setPaintProperty('track-trail-line', 'line-gradient', [
        'interpolate',
        ['linear'],
        ['line-progress'],
        0,
        'rgba(0,0,0,0)',
        1,
        color,
      ]);
    };
    if (styleReady(map)) draw();
    else map.once('load', draw);
    return () => {
      map.off('load', draw);
    };
  }, [trailTick, trackKey, shownTarget?.kind, mapInst]);

  // Camera lock: keep the tracked target centred as its position updates (but let the fly-in to a newly
  // picked target finish first)
  const lockedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isLocked || !tracked) return;
    if (lockedKeyRef.current !== tracked.key) {
      lockedKeyRef.current = tracked.key;
      if (map.isMoving()) return;
    }
    map.easeTo({ center: [tracked.lon, tracked.lat], duration: 1000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocked, tracked?.lat, tracked?.lon]);

  // ---- Share link ----
  const shareView = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    const url = buildShareUrl({
      view: '3d',
      camera: { lat: c.lat, lon: c.lng, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() },
      optic: opticMode,
      layers: (Object.keys(layers) as (keyof typeof layers)[]).filter((k) => layers[k]),
      track: trackKey ?? undefined,
    });
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg(trackKey ? 'Link copied (with tracked target)' : 'Link copied');
    } catch {
      window.prompt('Copy this link', url);
      setShareMsg(null);
      return;
    }
    window.setTimeout(() => setShareMsg(null), 2500);
  }, [layers, opticMode, trackKey]);

  // ---- Wildfire hotspots (CWFIS, last 24 h) ----
  useEffect(() => {
    if (!layers.fires) return;
    let cancelled = false;
    const load = async () => {
      const f = await fetchFireHotspots();
      if (!cancelled && f) setFires(f);
    };
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 30 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [layers.fires]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: layers.fires
          ? fires.map((f) => ({
              type: 'Feature',
              properties: { key: `fire:${f.lat},${f.lon},${f.time}`, frp: f.frpMw ?? 0 },
              geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
            }))
          : [],
      };
      const src = map.getSource('fires') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(data);
        return;
      }
      map.addSource('fires', { type: 'geojson', data, attribution: 'Wildfire hotspots © Natural Resources Canada (CWFIS)' });
      map.addLayer({
        id: 'fires-glow',
        type: 'circle',
        source: 'fires',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'frp'], 0, 6, 100, 16],
          'circle-color': '#f97316',
          'circle-opacity': 0.25,
          'circle-blur': 0.8,
        },
      });
      map.addLayer({
        id: 'fires-core',
        type: 'circle',
        source: 'fires',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'frp'], 0, 2.5, 100, 6],
          'circle-color': '#fdba74',
          'circle-stroke-color': '#ea580c',
          'circle-stroke-width': 1,
        },
      });
      map.on('click', 'fires-core', (e) => {
        const key = e.features?.[0]?.properties?.key;
        if (typeof key === 'string') selectByKeyRef.current(key);
      });
      map.on('mouseenter', 'fires-core', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'fires-core', () => (map.getCanvas().style.cursor = ''));
    };
    if (styleReady(map)) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [fires, layers.fires, mapInst]);

  // ---- Ontario 511: road-condition lines, closures/incidents/roadwork and load limits ----
  const popup511Ref = useRef<(() => string)[]>([]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const builders: (() => string)[] = [];
    const features: GeoJSON.Feature[] = [];
    const add = (geometry: GeoJSON.Geometry, color: string, kind: string, html: () => string) => {
      builders.push(html);
      features.push({ type: 'Feature', properties: { idx: builders.length - 1, color, kind }, geometry });
    };
    const lonLat = (line: [number, number][]) => line.map(([la, lo]) => [lo, la]);
    if (ontario511?.configured) {
      for (const c of ontario511.conditions ?? []) {
        const color = CONDITION_STYLE[conditionLevel(c)].color;
        for (const line of c.lines) add({ type: 'LineString', coordinates: lonLat(line) }, color, 'condition', () => conditionPopupHtml(c));
      }
      for (const e of [...(ontario511.construction ?? []), ...(ontario511.events ?? [])]) {
        const kind = eventKind(e);
        const color = EVENT_STYLE[kind].color;
        if (e.line) add({ type: 'LineString', coordinates: lonLat(e.line) }, color, 'eventline', () => eventPopupHtml(e));
        add({ type: 'Point', coordinates: [e.lon, e.lat] }, color, kind, () => eventPopupHtml(e));
      }
      for (const l of ontario511.loads ?? []) add({ type: 'Point', coordinates: [l.lon, l.lat] }, '#a78bfa', 'load', () => loadPopupHtml(l));
    }
    popup511Ref.current = builders;

    const apply = () => {
      const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features };
      const src = map.getSource('ontario511') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(data);
        return;
      }
      map.addSource('ontario511', { type: 'geojson', data, attribution: ONTARIO511_CREDIT });
      // Dark outline under the coloured line so it stands out on satellite imagery; wider as you zoom in
      map.addLayer({
        id: 'ontario511-casing',
        type: 'line',
        source: 'ontario511',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ROAD_CASING,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 6.5, 11, 12, 15, 18],
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'ontario511-lines',
        type: 'line',
        source: 'ontario511',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3.5, 11, 7, 15, 11],
          'line-opacity': 1,
          'line-dasharray': ['case', ['==', ['get', 'kind'], 'eventline'], ['literal', [2, 1.5]], ['literal', [1, 0]]],
        },
      });
      map.addLayer({
        id: 'ontario511-points',
        type: 'circle',
        source: 'ontario511',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['case', ['==', ['get', 'kind'], 'closure'], 8, 6.5],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#020617',
          'circle-stroke-width': 2,
        },
      });
      // One pop-up per click: a marker wins over the road line underneath it
      map.on('click', (e) => {
        const hits = map.queryRenderedFeatures(e.point, { layers: ['ontario511-points', 'ontario511-lines', 'ontario511-casing'] });
        if (!hits.length) return;
        const hit = hits.find((f) => f.layer.id === 'ontario511-points') ?? hits[0];
        const idx = hit.properties?.idx;
        const build = typeof idx === 'number' ? popup511Ref.current[idx] : undefined;
        if (!build) return;
        new maplibregl.Popup({ maxWidth: '300px', className: 'cam-popup' }).setLngLat(e.lngLat).setHTML(build()).addTo(map);
      });
      for (const id of ['ontario511-points', 'ontario511-lines', 'ontario511-casing']) {
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
      }
    };
    if (styleReady(map)) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [ontario511, mapInst]);

  // ---- Aircraft data credit (adsb.fi's terms ask for it) while planes are shown ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const show = layers.flights || layers.military;
    const apply = () => {
      const has = !!map.getSource('aircraft-credit');
      if (show && !has) {
        // MapLibre credits only sources a layer uses, so pair an empty source with an invisible layer
        map.addSource('aircraft-credit', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: AIRCRAFT_CREDIT });
        map.addLayer({ id: 'aircraft-credit', type: 'circle', source: 'aircraft-credit', paint: { 'circle-radius': 0 } });
      } else if (!show && has) {
        map.removeLayer('aircraft-credit');
        map.removeSource('aircraft-credit');
      }
    };
    if (styleReady(map)) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [layers.flights, layers.military, mapInst]);

  // ---- Satellite dots ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const groupOf = new Map(activeSats.map((x) => [x.noradId, x.group]));
    const apply = () => {
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: satList
          .filter((c) => c.id !== '25544' || !iss) // the ISS keeps its own marker
          .map((c) => ({
            type: 'Feature',
            properties: { key: c.key, group: groupOf.get(c.id) ?? 'visual' },
            geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
          })),
      };
      const src = map.getSource('sats') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(data);
        return;
      }
      map.addSource('sats', { type: 'geojson', data, attribution: 'Orbits: CelesTrak' });
      map.addLayer({
        id: 'sats-core',
        type: 'circle',
        source: 'sats',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2, 8, 4],
          'circle-color': ['match', ['get', 'group'], ...SAT_GROUPS.flatMap((g) => [g.id, g.color]), '#e9d5ff'] as any,
          'circle-stroke-color': '#0f172a',
          'circle-stroke-width': 0.5,
        },
      });
      map.on('click', 'sats-core', (e) => {
        const key = e.features?.[0]?.properties?.key;
        if (typeof key === 'string') selectByKeyRef.current(key);
      });
      map.on('mouseenter', 'sats-core', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'sats-core', () => (map.getCanvas().style.cursor = ''));
    };
    if (styleReady(map)) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [satList, activeSats, iss, mapInst]);

  // ---- 4D weather: time ranges for the products that are on ----
  const wxOn = layers.clouds || layers.lightning || layers.wind;
  useEffect(() => {
    if (!wxOn) return;
    let cancelled = false;
    let retry = 0;
    const load = async () => {
      const wanted = [
        ...(layers.clouds ? [GEOMET_LAYERS.cloudsDay, GEOMET_LAYERS.cloudsNight] : []),
        ...(layers.lightning ? [GEOMET_LAYERS.lightning] : []),
        ...(layers.wind ? [GEOMET_LAYERS.windArrows] : []),
      ];
      const ranges = await fetchGeometTimeRanges(wanted);
      if (cancelled) return;
      // GeoMet sometimes refuses a burst: try the missing layers again shortly
      if (!ranges || wanted.some((l) => !ranges[l])) {
        window.clearTimeout(retry);
        retry = window.setTimeout(load, 30_000);
      }
      if (!ranges) return;
      // Keep the last good range for a layer if this lookup came back empty
      setWxRanges((prev) => {
        const next = { ...prev };
        Object.entries(ranges).forEach(([k, v]) => {
          if (v || !(k in next)) next[k] = v;
        });
        return next;
      });
      setWxBase(floor10(Date.now()));
    };
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 10 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(retry);
    };
  }, [wxOn, layers.clouds, layers.lightning, layers.wind]);

  useEffect(() => {
    if (!wxPlaying) return;
    const timer = window.setInterval(() => setWxIndex((i) => (i + 1) % WX_STEPS.length), 1300);
    return () => window.clearInterval(timer);
  }, [wxPlaying]);

  const wxAt = wxBase + WX_STEPS[wxIndex] * 60_000;
  const cloudsNight = sunElevationDeg(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], new Date(wxAt)) < -6;
  const cloudLayer = cloudsNight ? GEOMET_LAYERS.cloudsNight : GEOMET_LAYERS.cloudsDay;
  // Observed products may lag "now" by a scan or two: fall back to their latest time when asked for now
  const snapObserved = (range: TimeRange | null | undefined) =>
    snapToRange(range ?? null, WX_STEPS[wxIndex] === 0 && range ? Math.min(wxAt, range.end) : wxAt);
  const cloudTime = layers.clouds ? snapObserved(wxRanges[cloudLayer]) : null;
  const lightningTime = layers.lightning ? snapObserved(wxRanges[GEOMET_LAYERS.lightning]) : null;
  const windTime = layers.wind ? snapToRange(wxRanges[GEOMET_LAYERS.windArrows] ?? null, wxAt) : null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const firstRadar = map.getStyle().layers.find((l) => l.id.startsWith('radar-'))?.id ?? 'roads-layer';
      setTimedRaster(map, 'wx-clouds', cloudTime ? geometTiles(cloudLayer, cloudTime) : null, 0.75, firstRadar);
      setTimedRaster(map, 'wx-wind-speed', windTime ? geometTiles(GEOMET_LAYERS.windSpeed, windTime, 'WINDSPEEDKMH') : null, 0.4, firstRadar);
      setTimedRaster(map, 'wx-lightning', lightningTime ? geometTiles(GEOMET_LAYERS.lightning, lightningTime) : null, 0.9, 'labels-layer');
      setTimedRaster(map, 'wx-wind-arrows', windTime ? geometTiles(GEOMET_LAYERS.windArrows, windTime, 'WINDARROWKMH') : null, 0.85, 'labels-layer');
    };
    if (map.getLayer('roads-layer')) apply();
    else map.once('load', apply);
    return () => {
      map.off('load', apply);
    };
  }, [cloudTime, cloudLayer, lightningTime, windTime, mapInst]);

  const wxStatus = [
    layers.clouds && (cloudTime ? `${cloudsNight ? 'Night clouds' : 'Clouds'} ${wxClock(cloudTime)}` : 'Clouds: observed only, none for this time'),
    layers.lightning && (lightningTime ? `Lightning ${wxClock(lightningTime)}` : 'Lightning: last 3 h only'),
    layers.wind && (windTime ? `Wind (HRDPS) ${wxClock(windTime)}` : 'Wind: no forecast for this time'),
  ].filter(Boolean) as string[];

  // ---- Animated Doppler radar ----
  // Keep the frame list fresh (latest 8 ECCC scans) while the radar layer is on
  useEffect(() => {
    if (!layers.radar) return;
    let cancelled = false;
    const load = async () => {
      const times = await fetchEcccRadarTimes(RADAR_FRAME_COUNT);
      if (!cancelled && times.length > 0) setRadarTimes(times);
    };
    // Always load once (even in a background tab); skip periodic refreshes while hidden,
    // and catch up as soon as the tab is shown again.
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, RADAR_REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [layers.radar]);

  // Add one raster layer per scan (rain + snow) and drop scans that aged out
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
      const wanted = new Set(radarTimes.flatMap((t) => RADAR_PRODUCTS.map((p) => radarFrameId(p.key, t))));
      map.getStyle().layers
        .filter((l) => l.id.startsWith('radar-') && !wanted.has(l.id))
        .forEach((l) => {
          map.removeLayer(l.id);
          if (map.getSource(l.id)) map.removeSource(l.id);
        });
      radarTimes.forEach((t) =>
        RADAR_PRODUCTS.forEach((p) => {
          const id = radarFrameId(p.key, t);
          if (map.getLayer(id)) return;
          map.addSource(id, {
            type: 'raster',
            tiles: [ecccRadarTiles(p.wms, t)],
            tileSize: 256,
            attribution: 'Radar © Environment and Climate Change Canada',
          });
          // Below roads/labels so they stay readable; opacity 0 still preloads tiles
          map.addLayer(
            { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } },
            'roads-layer'
          );
        })
      );
      setRadarFrame((f) => Math.min(f, Math.max(0, radarTimes.length - 1)));
    };
    if (map.getLayer('roads-layer')) sync();
    else map.once('load', sync);
    return () => {
      map.off('load', sync);
    };
  }, [radarTimes]);

  // Advance the loop (holding a moment on the latest scan)
  useEffect(() => {
    if (!layers.radar || !isRadarPlaying || radarTimes.length <= 1) return;
    let hold = 0;
    const timer = window.setInterval(() => {
      setRadarFrame((f) => {
        if (f === radarTimes.length - 1 && hold < RADAR_LAST_FRAME_HOLD) {
          hold += 1;
          return f;
        }
        hold = 0;
        return (f + 1) % radarTimes.length;
      });
    }, RADAR_FRAME_MS);
    return () => window.clearInterval(timer);
  }, [layers.radar, isRadarPlaying, radarTimes.length]);

  // Show only the current scan, at the user's opacity; hide everything when the layer is off
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = radarTimes[radarFrame];
    radarTimes.forEach((t) =>
      RADAR_PRODUCTS.forEach((p) => {
        const id = radarFrameId(p.key, t);
        if (!map.getLayer(id)) return;
        map.setLayoutProperty(id, 'visibility', layers.radar ? 'visible' : 'none');
        map.setPaintProperty(id, 'raster-opacity', layers.radar && t === current ? radarOpacity : 0);
      })
    );
  }, [radarTimes, radarFrame, radarOpacity, layers.radar]);

  // Sync 3D Markers (Aircraft, Military, Ships, Towns, River Gauges)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentMarkers = markersRef.current;
    const activeIds = new Set<string>();

    // 1. Towns & Sectors (North Perth)
    if (layers.towns) {
      NORTH_PERTH_TOWNS.forEach((town) => {
        const id = `town-${town.id}`;
        activeIds.add(id);

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none';
          el.innerHTML = `
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-950/80 border ${
              town.isHQ ? 'border-cyan-400 text-cyan-300 shadow-[0_0_10px_#00f2fe]' : 'border-slate-700 text-slate-300'
            } font-mono text-[11px] font-bold backdrop-blur-md">
              <span class="w-1.5 h-1.5 rounded-full ${town.isHQ ? 'bg-cyan-400 animate-ping' : 'bg-slate-400'}"></span>
              <span>${town.name}</span>
            </div>
          `;
          el.onclick = () => {
            map.flyTo({ center: [town.coords[1], town.coords[0]], zoom: 13, pitch: 65, duration: 1200 });
          };

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([town.coords[1], town.coords[0]])
            .addTo(map);
          currentMarkers[id] = marker;
        }
      });
    }

    // 1b. North Perth Agricultural Hubs in 3D (Elevators, Auctions, Mills)
    if (layers.agriHubs) {
      NORTH_PERTH_AGRI_HUBS.forEach((hub) => {
        const id = `agri-${hub.id}`;
        activeIds.add(id);

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none';
          el.innerHTML = `
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-950/90 border border-emerald-400 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.4)] font-mono text-[11px] font-bold backdrop-blur-md hover:scale-110 transition-transform">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>${hub.name.split('(')[0].trim()}</span>
            </div>
          `;
          el.onclick = () => {
            map.flyTo({ center: [hub.lng, hub.lat], zoom: 14, pitch: 70, duration: 1200 });
          };

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([hub.lng, hub.lat])
            .addTo(map);
          currentMarkers[id] = marker;
        }
      });
    }

    // 1d. Listowel Memorial Hospital heliport (CPN5)
    if (layers.helipad) {
      const id = 'helipad-cpn5';
      activeIds.add(id);
      if (!currentMarkers[id]) {
        const el = document.createElement('div');
        el.className = 'cursor-pointer select-none';
        el.innerHTML = `
          <div class="relative flex items-center justify-center w-8 h-8 rounded-full bg-slate-950/95 border-2 border-rose-500 text-rose-400 shadow-[0_0_15px_rgba(239,68,68,0.5)]">
            <span class="font-tactical font-black text-xs">H</span>
            <span class="absolute -bottom-4 whitespace-nowrap text-[10px] bg-slate-950/90 text-rose-300 px-1 rounded border border-rose-500/40 font-mono">Hospital helipad</span>
          </div>`;
        currentMarkers[id] = new maplibregl.Marker({ element: el })
          .setLngLat([LISTOWEL_HELIPAD_COORDS[1], LISTOWEL_HELIPAD_COORDS[0]])
          .setPopup(
            markerHtmlPopup(`
              <div class="p-2 space-y-1 text-xs font-mono">
                <div class="font-bold text-rose-400 text-sm border-b border-rose-500/30 pb-1">Listowel Memorial Hospital helipad · CPN5</div>
                <div class="text-[13px] text-slate-300">Primary operator: <span class="text-rose-300 font-semibold">Ornge Air Ambulance</span></div>
                <div class="text-[13px] text-slate-300">Coordinates: <span class="text-white">43.7372°N, 80.9568°W</span></div>
                <div class="text-xs text-slate-400 pt-1">Dashed ring: 1.2 km approach area</div>
              </div>`)
          )
          .addTo(map);
      }
    }

    // 1e. USGS earthquakes (Great Lakes / Eastern Canada)
    if (layers.seismic) {
      earthquakes.forEach((eq) => {
        const id = `quake-${eq.id}`;
        activeIds.add(id);
        if (currentMarkers[id]) return;
        const big = eq.magnitude >= 2.0;
        const el = document.createElement('div');
        el.className = 'cursor-pointer select-none';
        el.innerHTML = `
          <div class="flex items-center justify-center w-7 h-7 rounded-full ${
            big
              ? 'bg-rose-500/30 border-2 border-rose-400 shadow-[0_0_15px_#f43f5e] text-rose-200'
              : 'bg-amber-500/25 border-2 border-amber-400 shadow-[0_0_10px_#f59e0b] text-amber-200'
          } text-[11px] font-bold font-mono">${eq.magnitude}</div>`;
        currentMarkers[id] = new maplibregl.Marker({ element: el })
          .setLngLat([eq.longitude, eq.latitude])
          .setPopup(
            markerHtmlPopup(`
              <div class="p-2 space-y-1 text-xs font-mono">
                <div class="flex items-center justify-between border-b border-amber-500/40 pb-1">
                  <span class="font-bold text-amber-400 text-sm">M ${eq.magnitude} EARTHQUAKE</span>
                  <span class="text-[11px] text-slate-400 font-bold">USGS</span>
                </div>
                <div class="text-white font-semibold">${escapeHtml(eq.place)}</div>
                <div class="text-[13px] text-slate-300">Depth: <span class="text-white">${eq.depthKm} km</span> · ${escapeHtml(eq.time)}</div>
                <div class="text-[13px] text-cyan-300">Distance to Listowel: <span class="font-bold text-white">${eq.distanceKmToListowel} km</span></div>
              </div>`)
          )
          .addTo(map);
      });
    }

    // 1f. International Space Station (live position)
    if (layers.satellites && iss) {
      const id = 'iss';
      activeIds.add(id);
      const label = `ISS · ${iss.altitudeKm} km · ${Math.round(iss.distanceKmToListowel).toLocaleString()} km away`;
      if (!currentMarkers[id]) {
        const el = document.createElement('div');
        el.className = 'cursor-pointer select-none';
        el.innerHTML = `
          <div class="relative flex items-center justify-center w-8 h-8 rounded-full bg-slate-950/95 border-2 border-purple-400 text-purple-300 shadow-[0_0_15px_#c084fc]">
            <svg class="w-4 h-4 animate-spin" style="animation-duration: 30s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M3 12h3M18 12h3M12 3v3M12 18v3"/></svg>
            <span data-iss-label class="absolute -bottom-4 whitespace-nowrap text-[10px] bg-slate-950/90 text-purple-300 px-1 rounded border border-purple-500/40 font-mono"></span>
          </div>`;
        el.onclick = () => selectByKeyRef.current('satellite:25544');
        currentMarkers[id] = new maplibregl.Marker({ element: el }).setLngLat([iss.longitude, iss.latitude]).addTo(map);
      } else {
        currentMarkers[id].setLngLat([iss.longitude, iss.latitude]);
      }
      const labelEl = currentMarkers[id].getElement().querySelector('[data-iss-label]');
      if (labelEl) labelEl.textContent = label;
    }

    // 1c. MTO 511 Road Cameras (click for live snapshot)
    if (layers.cams) {
      cameras.forEach((cam) => {
        const id = `cam-${cam.id}`;
        activeIds.add(id);
        if (currentMarkers[id]) return;

        const el = document.createElement('div');
        el.className = 'cursor-pointer select-none';
        el.title = `${cam.highway} – ${cam.name}`;
        el.innerHTML = '<div class="flex items-center justify-center w-7 h-7 rounded-full bg-slate-950/95 border-2 border-indigo-400 text-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.5)] cursor-pointer hover:scale-110 transition-transform"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></div>';
        const popup = new maplibregl.Popup({ offset: 16, maxWidth: '300px', className: 'cam-popup' });
        // Rebuild on open (fresh snapshot) and keep it live until closed
        let stopLive = () => {};
        popup.on('open', () => {
          popup.setHTML(cameraPopupHtml(cam));
          stopLive = attachLiveCamera(popup.getElement(), cam);
          // MapLibre popups don't auto-pan like Leaflet's; nudge the map so the snapshot isn't cut off.
          // setHTML has already positioned the popup, so it can be measured right away. At a steep 3D tilt
          // a pan doesn't move the marker by exactly the pixels asked, so check once more after it settles.
          const keepPopupOnScreen = (retry: boolean) => {
            const el = popup.getElement();
            if (!el || !popup.isOpen()) return;
            const box = map.getContainer().getBoundingClientRect();
            const r = el.getBoundingClientRect();
            const m = 12;
            const bottomClear = window.innerWidth < 640 ? 64 : m; // phone toolbar along the bottom
            let dx = 0;
            let dy = 0;
            if (r.left < box.left + m) dx = r.left - box.left - m;
            else if (r.right > box.right - m) dx = r.right - box.right + m;
            if (r.top < box.top + m) dy = r.top - box.top - m;
            else if (r.bottom > box.bottom - bottomClear) dy = r.bottom - box.bottom + bottomClear;
            const ov = overlayClearance(r, box); // radar box, map buttons
            if (dy === 0) dy = ov;
            else if (dy > 0) dy = Math.max(dy, ov);
            if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return fadeOverlaysUnder(el);
            map.once('moveend', () => (retry ? keepPopupOnScreen(false) : fadeOverlaysUnder(popup.getElement())));
            map.panBy([dx, dy], { duration: 300 });
          };
          keepPopupOnScreen(true);
        });
        popup.on('close', () => {
          stopLive();
          restoreOverlays();
        });
        currentMarkers[id] = new maplibregl.Marker({ element: el })
          .setLngLat([cam.longitude, cam.latitude])
          .setPopup(popup)
          .addTo(map);
      });
    }

    // 2. Civilian ADS-B Aircraft in 3D
    if (layers.flights) {
      flights.forEach((flight) => {
        const id = `flight-${flight.icao24}`;
        activeIds.add(id);

        const heading = flight.trackHeading ?? 0;
        const altFt = flight.altitudeFeet ? `${flight.altitudeFeet.toLocaleString()}ft` : 'GND';

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none group';
          el.innerHTML = `
            <div class="flex flex-col items-center">
              <div class="flex items-center justify-center w-6 h-6 rounded-full bg-amber-950/80 border border-amber-400 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.5)] transform hover:scale-125 transition-transform" style="transform: rotate(${heading}deg);">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>
                </svg>
              </div>
              <div class="px-1.5 py-0.5 rounded bg-slate-950/90 border border-amber-500/40 text-[10px] font-mono font-bold text-amber-200 mt-0.5 whitespace-nowrap shadow-md">
                ${flight.callsign} <span class="text-amber-400 font-normal">(${altFt})</span>
              </div>
            </div>
          `;
          el.onclick = () => {
            onSelectFlight(flight);
            map.flyTo({ center: [flight.longitude, flight.latitude], zoom: 12.5, pitch: 70, duration: 1200 });
          };

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([flight.longitude, flight.latitude])
            .addTo(map);
          currentMarkers[id] = marker;
        } else {
          currentMarkers[id].setLngLat([flight.longitude, flight.latitude]);
        }
      });
    }

    // 3. Military Airspace & Aircraft (God's Eye DND/CAF Mesh)
    if (layers.military) {
      milFlights.forEach((mil) => {
        const id = `mil-${mil.hex}`;
        activeIds.add(id);

        const heading = mil.headingDeg ?? 0;
        const altFt = mil.altitudeFeet ? `${mil.altitudeFeet.toLocaleString()}ft` : 'MIL';

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none group';
          el.innerHTML = `
            <div class="flex flex-col items-center">
              <div class="flex items-center justify-center w-7 h-7 rounded-full bg-cyan-950/90 border-2 border-cyan-400 text-cyan-300 shadow-[0_0_15px_#00f2fe] transform hover:scale-125 transition-transform" style="transform: rotate(${heading}deg);">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                </svg>
              </div>
              <div class="px-1.5 py-0.5 rounded bg-slate-950 border border-cyan-400 text-[10px] font-mono font-bold text-cyan-200 mt-0.5 whitespace-nowrap shadow-[0_0_10px_rgba(0,242,254,0.4)]">
                MIL: ${mil.callsign} <span class="text-white">(${altFt})</span>
              </div>
            </div>
          `;
          el.onclick = () => selectByKeyRef.current(`military:${mil.hex}`);

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([mil.longitude, mil.latitude])
            .addTo(map);
          currentMarkers[id] = marker;
        } else {
          currentMarkers[id].setLngLat([mil.longitude, mil.latitude]);
        }
      });

      // Military Bases
      CANADIAN_MILITARY_INSTALLATIONS.forEach((base) => {
        const id = `base-${base.id}`;
        activeIds.add(id);

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none';
          el.innerHTML = `
            <div class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/90 border border-cyan-500 text-cyan-300 text-[10px] font-mono font-bold shadow-[0_0_8px_rgba(0,242,254,0.3)]">
              <span class="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
              <span>${base.name.split('(')[0].trim()}</span>
            </div>
          `;
          el.onclick = () => {
            map.flyTo({ center: [base.longitude, base.latitude], zoom: 12, pitch: 65, duration: 1200 });
          };
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([base.longitude, base.latitude])
            .addTo(map);
          currentMarkers[id] = marker;
        }
      });
    }

    // 4. Lake Huron Maritime Ships
    if (layers.maritime) {
      vessels.forEach((v) => {
        const id = `vessel-${v.mmsi}`;
        activeIds.add(id);

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none';
          el.innerHTML = `
            <div class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-950/90 border border-teal-400 text-teal-200 text-[10px] font-mono font-bold shadow-md">
              <span class="w-1.5 h-1.5 rounded-full bg-teal-400"></span>
              <span>${v.name} (${v.speedKnots ?? 0}kn)</span>
            </div>
          `;
          el.onclick = () => {
            if (onSelectVessel) onSelectVessel(v);
            map.flyTo({ center: [v.longitude, v.latitude], zoom: 11, pitch: 60, duration: 1200 });
          };
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([v.longitude, v.latitude])
            .addTo(map);
          currentMarkers[id] = marker;
        } else {
          currentMarkers[id].setLngLat([v.longitude, v.latitude]);
        }
      });
    }

    // 5. Maitland River Gauges
    if (layers.river) {
      riverGauges.forEach((gauge) => {
        const id = `gauge-${gauge.stationId}`;
        activeIds.add(id);

        if (!currentMarkers[id]) {
          const el = document.createElement('div');
          el.className = 'cursor-pointer select-none';
          el.innerHTML = `
            <div class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400 text-emerald-200 text-[10px] font-mono font-bold shadow-md">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>${gauge.waterLevelMeters.toFixed(2)}m</span>
            </div>
          `;
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([-80.95, 43.73]) // Approx gauge location
            .addTo(map);
          currentMarkers[id] = marker;
        }
      });
    }

    // Clean up dead markers
    Object.keys(currentMarkers).forEach((id) => {
      if (!activeIds.has(id)) {
        currentMarkers[id].remove();
        delete currentMarkers[id];
      }
    });
  }, [layers, flights, milFlights, vessels, riverGauges, cameras, earthquakes, iss, onSelectFlight, onSelectVessel]);

  // Camera presets
  const flyToPreset = (target: 'north-perth' | 'theater' | 'high-orbit' | 'top-down') => {
    const map = mapRef.current;
    if (!map) return;
    setIsOrbiting(false);

    if (target === 'north-perth') {
      map.flyTo({ center: [-80.9525, 43.7317], zoom: 12, pitch: 65, bearing: -25, duration: 1500 });
    } else if (target === 'theater') {
      map.flyTo({ center: [-81.2, 44.0], zoom: 8, pitch: 58, bearing: -10, duration: 1500 });
    } else if (target === 'high-orbit') {
      map.flyTo({ center: [-80.9525, 43.7317], zoom: 4.5, pitch: 72, bearing: 0, duration: 1800 });
    } else if (target === 'top-down') {
      map.flyTo({ center: [-80.9525, 43.7317], zoom: 12, pitch: 0, bearing: 0, duration: 1200 });
    }
  };

  // Swap the Esri imagery + MapLibre terrain for Google's 3D tiles while the toggle is on
  useEffect(() => {
    const map = mapRef.current;
    if (!isGoogle3D || !map || !GOOGLE_MAPS_KEY) return;
    let handle: Google3DTilesHandle | null = null;
    let cancelled = false;

    const enable = () => {
      ESRI_BASEMAP_LAYERS.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', 'none'));
      map.setTerrain(null);
      attachGoogle3DTiles(map, GOOGLE_MAPS_KEY!, setGoogleCredits, setGoogleError)
        .then((h) => {
          if (cancelled) h.detach();
          else handle = h;
        })
        .catch((err) => setGoogleError(String(err?.message ?? err)));
    };
    if (styleReady(map)) enable();
    else map.once('load', enable);

    return () => {
      cancelled = true;
      map.off('load', enable);
      handle?.detach();
      if (!mapRef.current) return; // map already removed
      ESRI_BASEMAP_LAYERS.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', 'visible'));
      map.setTerrain(MAP_TERRAIN);
      setGoogleCredits([]);
    };
  }, [isGoogle3D]);

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#050c18]">
      {/* MapLibre 3D WebGL Canvas */}
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* VIEW MENU: camera presets and view options, in the shared map-button row when there is one */}
      {(() => {
        const toggle = (on: boolean, label: string, hint: string, onClick: () => void, icon: React.ReactNode) => (
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={on}
            onClick={onClick}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <span className={on ? 'text-cyan-400' : 'text-slate-400'}>{icon}</span>
            <span className="flex-1">
              {label}
              <span className="block text-xs text-slate-400">{hint}</span>
            </span>
            <span className={`w-7 h-4 rounded-full p-0.5 transition-colors ${on ? 'bg-cyan-500' : 'bg-slate-700'}`}>
              <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${on ? 'translate-x-3' : ''}`} />
            </span>
          </button>
        );
        const menu = (
          <div ref={viewMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsViewMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={isViewMenuOpen}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-100 text-xs shadow-xl backdrop-blur-md cursor-pointer"
              title="Camera angle and 3D options"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              View
              {(isOrbiting || hudOn || isGoogle3D) && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" aria-label="options on" />}
            </button>
            {isViewMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 bottom-full mb-1.5 sm:bottom-auto sm:top-full sm:mt-1.5 sm:mb-0 w-64 py-1 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl z-50"
              >
                <div className="px-3 pt-1.5 pb-1 text-xs text-slate-400">Go to</div>
                <div className="grid grid-cols-2 gap-1 px-2 pb-2">
                  {(
                    [
                      ['north-perth', 'Listowel'],
                      ['theater', 'Region'],
                      ['high-orbit', 'Whole globe'],
                      ['top-down', 'From above'],
                    ] as const
                  ).map(([target, label]) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => {
                        flyToPreset(target);
                        setIsViewMenuOpen(false);
                      }}
                      className="px-2 py-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="border-t border-slate-800 py-1">
                  {toggle(isOrbiting, 'Slowly rotate', 'Turns the camera around the centre', () => setIsOrbiting(!isOrbiting), <RotateCw className="w-4 h-4" />)}
                  {toggle(hudOn, 'Label everything', 'Boxes and names on planes, ships and more', () => setHudOn((v) => !v), <ScanLine className="w-4 h-4" />)}
                  {GOOGLE_MAPS_KEY &&
                    toggle(
                      isGoogle3D,
                      '3D buildings',
                      'Google photo-real 3D (hides radar tints)',
                      () => {
                        setGoogleError(null);
                        setIsGoogle3D((v) => !v);
                      },
                      <Building2 className="w-4 h-4" />
                    )}
                </div>
                <div className="border-t border-slate-800 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      shareView();
                      setIsViewMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-slate-400" />
                    Copy a link to this view
                  </button>
                </div>
              </div>
            )}
          </div>
        );
        return toolbarHost ? (
          createPortal(menu, toolbarHost)
        ) : (
          <div className="absolute top-3 left-3 sm:left-4 z-30">{menu}</div>
        );
      })()}
      {shareMsg && (
        <div
          className="absolute top-14 left-3 sm:left-4 z-30 px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-xs"
          role="status"
        >
          {shareMsg}
        </div>
      )}

      {/* TACTICAL HUD (canvas over the map) */}
      {hudOn && <TacticalHud map={mapInst} contacts={contacts} trackedKey={trackKey} mono={opticMode !== 'normal'} />}

      {/* TRACK CARD: locked target, its trail and what's nearby */}
      {shownTarget && (
        <div className="absolute top-28 right-3 bottom-24 z-20 pointer-events-none flex flex-col items-end">
          <div className="pointer-events-auto max-h-full flex">
            <TrackCard
              target={shownTarget}
              all={contacts}
              radiusKm={nearbyKm}
              onRadius={setNearbyKm}
              onSelect={(c) => selectContact(c)}
              onClose={() => selectContact(null)}
              locked={isLocked}
              onToggleLock={() => setIsLocked((l) => !l)}
              trailPoints={trackKey ? trailsRef.current.get(trackKey)?.length ?? 0 : 0}
            >
              {!tracked && (
                <p className="text-xs text-amber-300">Not in the latest feed. Showing its last known position.</p>
              )}
              {trackedSat && (
                <div className="pt-1.5 border-t border-slate-800 text-xs">
                  <div className="text-purple-200 font-bold mb-0.5">Next passes over Listowel</div>
                  {trackedSatPasses.length === 0 ? (
                    <p className="text-slate-400">None above 10° in the next 24 h.</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {trackedSatPasses.map((pp) => (
                        <li key={pp.rise.getTime()} className="text-slate-300">
                          {pp.rise.toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                          {' '}· up to {pp.maxElevationDeg}°{' '}
                          <span className={pp.visible ? 'text-emerald-300' : 'text-slate-400'}>{pp.visible ? 'visible' : 'not visible'}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-slate-400 mt-0.5">Elements epoch {trackedSat.epoch.slice(0, 16).replace('T', ' ')} UTC</p>
                </div>
              )}
            </TrackCard>
          </div>
        </div>
      )}

      {/* 4D WEATHER TIMELINE */}
      {wxOn && (
        <div className="absolute bottom-[7.5rem] sm:bottom-[4.5rem] left-1/2 -translate-x-1/2 z-20">
          <Weather4DControl
            index={wxIndex}
            onIndex={(i) => {
              setWxPlaying(false);
              setWxIndex(i);
            }}
            playing={wxPlaying}
            onTogglePlay={() => setWxPlaying((p) => !p)}
            baseMs={wxBase}
            status={wxStatus}
          />
        </div>
      )}

      {/* RADAR LOOP CONTROL (bottom right, above the map attribution) */}
      {layers.radar && radarTimes.length > 0 && (
        <div data-map-overlay className="absolute bottom-16 sm:bottom-10 right-3 z-20 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 max-w-[17rem] sm:max-w-none whitespace-nowrap px-2.5 py-1 rounded-2xl sm:rounded-full bg-slate-950/95 border border-cyan-500/50 font-mono text-xs text-slate-300 shadow-[0_0_15px_rgba(0,242,254,0.15)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => setIsRadarPlaying((p) => !p)}
            className="flex items-center justify-center w-5 h-5 rounded-full bg-cyan-950 border border-cyan-500/60 text-cyan-300 hover:text-white cursor-pointer"
            title={isRadarPlaying ? 'Pause radar loop' : 'Play radar loop'}
          >
            {isRadarPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <span className="text-cyan-300 font-bold">Radar</span>
          <span className="text-white font-bold tabular-nums">{formatRadarTime(radarTimes[radarFrame] ?? radarTimes[radarTimes.length - 1])}</span>
          <span className="hidden sm:flex items-center gap-0.5" aria-hidden="true">
            {radarTimes.map((t, i) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setIsRadarPlaying(false);
                  setRadarFrame(i);
                }}
                className={`w-1.5 h-3 rounded-sm cursor-pointer ${i === radarFrame ? 'bg-cyan-400' : 'bg-slate-700 hover:bg-slate-500'}`}
                title={formatRadarTime(t)}
              />
            ))}
          </span>
          {radarFrame === radarTimes.length - 1 && <span className="text-emerald-400 font-bold">LATEST</span>}
          <RadarPrecipStatus
            time={radarTimes[radarTimes.length - 1]}
            className="w-full sm:w-auto justify-end sm:pl-2 sm:border-l border-slate-700"
            onShow={(nearest) => {
              const map = mapRef.current;
              if (!map) return;
              setIsOrbiting(false);
              // Frame both Listowel and the nearest precipitation, top-down
              map.fitBounds(
                [
                  [Math.min(NORTH_PERTH_COORDS[1], nearest.lon), Math.min(NORTH_PERTH_COORDS[0], nearest.lat)],
                  [Math.max(NORTH_PERTH_COORDS[1], nearest.lon), Math.max(NORTH_PERTH_COORDS[0], nearest.lat)],
                ],
                { padding: 80, pitch: 0, bearing: 0, duration: 1500, maxZoom: 10 }
              );
            }}
          />
        </div>
      )}

      {/* GOOGLE 3D TILES ATTRIBUTION (required: "Google Maps" plus the providers of the tiles on screen) */}
      {isGoogle3D && (
        <div className="absolute bottom-[46px] sm:bottom-0 inset-x-0 z-30 flex justify-center px-2 sm:pr-10 pointer-events-none">
          <div className="max-w-full truncate px-2 py-0.5 rounded-t bg-black/70 font-sans text-xs text-white" aria-label="Google Maps attribution">
            {googleError ? (
              <span className="text-amber-300">Google 3D tiles unavailable: {googleError}</span>
            ) : (
              <>
                <span className="font-bold">Google Maps</span>
                {googleCredits.length > 0 && <span className="text-slate-300"> · {googleCredits.join('; ')}</span>}
              </>
            )}
          </div>
        </div>
      )}

      {/* SATELLITE GROUPS + VISIBLE PASSES */}
      {layers.satellites && (
        <div className="absolute bottom-28 sm:bottom-14 left-3 sm:left-4 z-20">
          <SatellitePanel
            enabled={satGroups}
            counts={Object.fromEntries(SAT_GROUPS.map((g) => [g.id, satData[g.id]?.length])) as Partial<Record<SatGroupId, number>>}
            loading={satLoading}
            onToggle={(g) =>
              setSatGroups((prev) => {
                const next = new Set(prev);
                if (next.has(g)) next.delete(g);
                else next.add(g);
                return next;
              })
            }
            passes={upcomingPasses}
            onPick={(key) => selectByKeyRef.current(key)}
          />
        </div>
      )}

      {/* CAMERA READOUT (collapsed by default; desktop only) */}
      <div className="hidden sm:block absolute bottom-4 left-4 z-20 font-mono text-xs">
        {showTelemetry ? (
          <div className="bg-slate-950/95 border border-cyan-500/50 rounded-lg p-2 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 text-cyan-300 font-bold mb-1">
              <span className="flex items-center gap-1">
                <Crosshair className="w-3 h-3 text-cyan-400" /> CAMERA
              </span>
              <button type="button" onClick={() => setShowTelemetry(false)} className="text-slate-400 hover:text-white cursor-pointer" title="Hide">
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="text-slate-300 tabular-nums">
              Pitch {pitch}° · Bearing {bearing}° · Zoom {zoom}
            </div>
            <div className="text-slate-400">
              {Math.abs(center[1])}°{center[1] >= 0 ? 'N' : 'S'}, {Math.abs(center[0])}°{center[0] >= 0 ? 'E' : 'W'} · right-drag to tilt/rotate
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowTelemetry(true)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-slate-950/80 border border-slate-700 text-slate-400 hover:text-cyan-300 cursor-pointer"
            title="Show camera pitch, bearing and zoom"
          >
            <Crosshair className="w-3 h-3" /> CAMERA
          </button>
        )}
      </div>
    </div>
  );
};
