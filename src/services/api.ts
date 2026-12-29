import { formatUpdated } from './time';
import {
  FlightData,
  RiverGaugeData,
  WeatherTelemetry,
  DailyForecast,
  HourlyForecastItem,
  TrafficCamera,
  RoadCondition,
  HydroOutageReport,
  AirQualityReport,
  EmergencyDispatch,
  WeatherAlert,
  MvcaNoticeReport,
  MunicipalNoticesReport,
  SchoolBusAlert,
  SchoolBusStatus,
  LiveIncidentEvent,
} from './types';
import { NORTH_PERTH_TRAFFIC_CAMERAS, BundledCamera, CAMERA_RADIUS_KM } from './cameras';

// North Perth Reference Coordinates (Town of Listowel Town Hall)
export const NORTH_PERTH_COORDS: [number, number] = [43.7317, -80.9525];

export interface TownMarker {
  id: string;
  name: string;
  sector: string;
  coords: [number, number];
  isHQ?: boolean;
  population?: string;
}

export const NORTH_PERTH_TOWNS: TownMarker[] = [
  {
    id: 'listowel',
    name: 'LISTOWEL',
    sector: 'Commercial Hub / Seat',
    coords: [43.7317, -80.9525],
    isHQ: true,
    population: '~9,500',
  },
  {
    id: 'atwood',
    name: 'ATWOOD',
    sector: 'Elma Ward // Hwy 23 S',
    coords: [43.6822, -80.9882],
    population: '~1,200',
  },
  {
    id: 'monkton',
    name: 'MONKTON',
    sector: 'Elma / Logan Border',
    coords: [43.595, -81.085],
    population: '~800',
  },
  {
    id: 'gowanstown',
    name: 'GOWANSTOWN',
    sector: 'Wallace Ward // Hwy 23 N',
    coords: [43.7712, -80.918],
    population: '~450',
  },
  {
    id: 'trowbridge',
    name: 'TROWBRIDGE',
    sector: 'Elma Ward // Maitland River',
    coords: [43.712, -80.999],
    population: '~300',
  },
  {
    id: 'kurtzville',
    name: 'KURTZVILLE',
    sector: 'Wallace Ward NW',
    coords: [43.785, -80.988],
    population: '~250',
  },
  {
    id: 'palmerston',
    name: 'PALMERSTON',
    sector: 'North Border // Town of Minto',
    coords: [43.834, -80.849],
    population: '~2,800',
  },
  {
    id: 'milverton',
    name: 'MILVERTON',
    sector: 'South-East // Perth East',
    coords: [43.565, -80.923],
    population: '~1,750',
  },
];

// Haversine distance calculation
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radius of the Earth in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// In-Memory Mobile/Cellular SWR Cache Store
interface CacheEntry<T> {
  data: T;
  expiry: number;
}
const cacheStore: Record<string, CacheEntry<any>> = {};

function getCached<T>(key: string): T | null {
  const item = cacheStore[key];
  if (item && item.expiry > Date.now()) {
    return item.data;
  }
  return null;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  cacheStore[key] = {
    data,
    expiry: Date.now() + ttlMs,
  };
}

// 1. Fetch live flights from open ADS-B mesh (adsb.fi) & OpenSky
export async function fetchLiveFlights(): Promise<FlightData[]> {
  const cached = getCached<FlightData[]>('live-flights');
  if (cached) return cached;

  // Primary: adsb.fi Open Data API (high refresh, real transponders over North Perth / SW Ontario)
  try {
    const url = '/api/adsb/lat/43.7317/lon/-80.9525/dist/70';
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const rawList = Array.isArray(data?.ac) ? data.ac : Array.isArray(data?.aircraft) ? data.aircraft : [];
      if (rawList.length > 0) {
        const mapped: FlightData[] = rawList
          .filter((a: any) => typeof a.lat === 'number' && typeof a.lon === 'number')
          .map((a: any) => {
            const callsign = (a.flight || a.r || a.hex || 'UNKN').trim();
            const isCan = a.r?.startsWith('C-') || a.flight?.startsWith('ACA') || a.flight?.startsWith('WJA') || a.flight?.startsWith('POE');
            const isUS = a.r?.startsWith('N') || a.flight?.startsWith('DAL') || a.flight?.startsWith('UAL') || a.flight?.startsWith('AAL');
            const originCountry = isCan ? 'Canada' : isUS ? 'United States' : 'Civil Airspace';

            const altFeet = typeof a.alt_baro === 'number' ? Math.round(a.alt_baro) : (typeof a.alt_geom === 'number' ? Math.round(a.alt_geom) : null);
            const altMeters = altFeet !== null ? Math.round(altFeet * 0.3048) : null;
            const velocityKmh = typeof a.gs === 'number' ? Math.round(a.gs * 1.852) : null;
            const onGround = a.alt_baro === 'ground' || a.ground === true;
            const dist = calculateDistanceKm(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], a.lat, a.lon);

            return {
              icao24: String(a.hex).toLowerCase(),
              callsign,
              originCountry,
              latitude: a.lat,
              longitude: a.lon,
              altitudeMeters: altMeters,
              altitudeFeet: altFeet,
              velocityKmh,
              trackHeading: typeof a.track === 'number' ? Math.round(a.track) : null,
              verticalRate: typeof a.baro_rate === 'number' ? a.baro_rate : null,
              onGround,
              squawk: a.squawk ? String(a.squawk) : null,
              distanceKmToListowel: dist,
              aircraftType: a.t ? `${a.t}${a.desc ? ` - ${a.desc}` : ''}` : undefined,
              registration: a.r || undefined,
            };
          })
          .sort((a: FlightData, b: FlightData) => a.distanceKmToListowel - b.distanceKmToListowel)
          .slice(0, 35);

        if (mapped.length > 0) {
          setCached('live-flights', mapped, 12 * 1000);
          return mapped;
        }
      }
    }
  } catch (err) {
    console.warn('ADSB live feed unavailable:', err);
  }

  // Secondary fallback attempt: OpenSky Network
  try {
    const proxyUrl = '/api/opensky/states/all?lamin=43.3&lomin=-81.6&lamax=44.2&lomax=-80.4';
    const res = await fetch(proxyUrl);
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.states) && data.states.length > 0) {
        const mapped = data.states
          .filter((state: any[]) => typeof state[5] === 'number' && typeof state[6] === 'number')
          .map((state: any[]) => {
          const icao24 = state[0];
          const callsign = (state[1] || 'UNKN').trim();
          const originCountry = state[2] || 'Unknown';
          const lon = state[5];
          const lat = state[6];
          const baroAlt = state[7];
          const velocity = state[9];
          const track = state[10];
          const vertRate = state[11];
          const onGround = state[8] || false;
          const squawk = state[14];

          const dist = calculateDistanceKm(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], lat, lon);

          return {
            icao24,
            callsign,
            originCountry,
            latitude: lat,
            longitude: lon,
            altitudeMeters: typeof baroAlt === 'number' ? Math.round(baroAlt) : null,
            altitudeFeet: typeof baroAlt === 'number' ? Math.round(baroAlt * 3.28084) : null,
            velocityKmh: typeof velocity === 'number' ? Math.round(velocity * 3.6) : null,
            trackHeading: typeof track === 'number' ? Math.round(track) : null,
            verticalRate: typeof vertRate === 'number' ? vertRate : null,
            onGround,
            squawk,
            distanceKmToListowel: dist,
          };
        });
        if (mapped.length > 0) {
          setCached('live-flights', mapped, 15 * 1000);
          return mapped;
        }
      }
    }
  } catch {
    // Both failed
  }

  // Return empty array rather than faking static ghost planes
  return [];
}

// 2. Fetch live hydrometric river gauges from Environment Canada / WaterOffice
// Water levels only: no official flood stages are published for these gauges, so the site doesn't rate them.
// Flood status comes from Maitland Conservation's own messages (MvcaNoticeBlock).
interface StationConfig {
  id: string;
  name: string;
}

const MAITLAND_STATIONS: StationConfig[] = [
  { id: '02FE003', name: 'Middle Maitland River near Listowel' },
  { id: '02FE011', name: 'Maitland River near Harriston' },
  { id: '02FE013', name: 'Middle Maitland River above Ethel' },
  { id: '02FE010', name: 'Boyle Drain near Atwood' },
  { id: '02FE008', name: 'Middle Maitland River near Belgrave' },
];

async function fetchSingleStationGauge(station: StationConfig): Promise<RiverGaugeData | null> {
  try {
    const proxyUrl = `/api/wateroffice/csv/ON/hourly/ON_${station.id}_hourly_hydrometric.csv`;
    const res = await fetch(proxyUrl);
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.trim().split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;

    // Rows (after the header) with a real water-level reading; provisional rows can be blank
    const readings = lines
      .slice(1)
      .map((l) => l.split(','))
      .filter((p) => Number.isFinite(parseFloat(p[2])));
    if (readings.length === 0) return null;

    const parts = readings[readings.length - 1];
    const prevParts = readings.length > 4 ? readings[readings.length - 5] : readings[0];

    const timestamp = parts[1] || new Date().toISOString();
    const waterLevel = parseFloat(parts[2]);
    const discharge = parseFloat(parts[6]) || 0;
    const prevWaterLevel = parseFloat(prevParts[2]);

    let trend: RiverGaugeData['trend'] = 'STABLE';
    const diff = waterLevel - prevWaterLevel;
    if (diff > 0.05) trend = 'RISING';
    else if (diff < -0.05) trend = 'FALLING';

    return {
      stationId: station.id,
      stationName: station.name,
      timestamp,
      waterLevelMeters: Math.round(waterLevel * 100) / 100,
      dischargeM3s: Math.round(discharge * 1000) / 1000,
      trend,
    };
  } catch {
    return null;
  }
}

export async function fetchRiverGauges(): Promise<RiverGaugeData[]> {
  const cached = getCached<RiverGaugeData[]>('wateroffice-gauges');
  if (cached) return cached;

  try {
    const promises = MAITLAND_STATIONS.map((st) => fetchSingleStationGauge(st));
    const results = await Promise.allSettled(promises);
    const validGauges = results
      .filter((r): r is PromiseFulfilledResult<RiverGaugeData | null> => r.status === 'fulfilled' && r.value !== null)
      .map((r) => r.value as RiverGaugeData);

    if (validGauges.length > 0) {
      setCached('wateroffice-gauges', validGauges, 4 * 60 * 1000);
      return validGauges;
    }
    return [];
  } catch (err) {
    console.warn('WaterOffice hydrometric feed error:', err);
    return [];
  }
}

// 3. Fetch hyper-local North Perth weather telemetry
export async function fetchWeatherTelemetry(): Promise<WeatherTelemetry | null> {
  const cached = getCached<WeatherTelemetry>('weather-telemetry');
  if (cached) return cached;

  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95&current=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,is_day,precipitation,rain,snowfall,visibility,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,cloud_cover,uv_index,shortwave_radiation,snow_depth&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset&timezone=America%2FToronto&forecast_days=7';
    const res = await fetch(url);
    if (!res.ok) throw new Error('Weather API error');
    const data = await res.json();
    const curr = data.current;

    // Parse daily 7-day forecast
    const dailyForecast: DailyForecast[] = [];
    if (data.daily && Array.isArray(data.daily.time)) {
      data.daily.time.forEach((dateStr: string, idx: number) => {
        dailyForecast.push({
          date: dateStr,
          weatherCode: data.daily.weather_code[idx] ?? 0,
          conditionLabel: getWeatherConditionLabel(data.daily.weather_code[idx] ?? 0),
          tempMaxC: Math.round(data.daily.temperature_2m_max[idx] * 10) / 10,
          tempMinC: Math.round(data.daily.temperature_2m_min[idx] * 10) / 10,
          precipProbMax: data.daily.precipitation_probability_max?.[idx] ?? null,
          apparentMaxC: typeof data.daily.apparent_temperature_max?.[idx] === 'number' ? Math.round(data.daily.apparent_temperature_max[idx] * 10) / 10 : null,
          apparentMinC: typeof data.daily.apparent_temperature_min?.[idx] === 'number' ? Math.round(data.daily.apparent_temperature_min[idx] * 10) / 10 : null,
          precipSumMm: typeof data.daily.precipitation_sum?.[idx] === 'number' ? Math.round(data.daily.precipitation_sum[idx] * 10) / 10 : null,
          snowfallSumCm: typeof data.daily.snowfall_sum?.[idx] === 'number' ? Math.round(data.daily.snowfall_sum[idx] * 10) / 10 : null,
          windMaxKmh: typeof data.daily.wind_speed_10m_max?.[idx] === 'number' ? Math.round(data.daily.wind_speed_10m_max[idx]) : null,
          gustsMaxKmh: typeof data.daily.wind_gusts_10m_max?.[idx] === 'number' ? Math.round(data.daily.wind_gusts_10m_max[idx]) : null,
          uvMax: typeof data.daily.uv_index_max?.[idx] === 'number' ? Math.round(data.daily.uv_index_max[idx] * 10) / 10 : null,
          sunrise: data.daily.sunrise?.[idx] ? String(data.daily.sunrise[idx]).split('T')[1]?.substring(0, 5) ?? null : null,
          sunset: data.daily.sunset?.[idx] ? String(data.daily.sunset[idx]).split('T')[1]?.substring(0, 5) ?? null : null,
        });
      });
    }

    // Parse next 24 hours from hourly
    const hourlyForecast: HourlyForecastItem[] = [];
    if (data.hourly && Array.isArray(data.hourly.time)) {
      // hourly.time is America/Toronto local time; anchor on the API's own local current hour
      const nowLocalHour = String(curr?.time ?? '').substring(0, 13);
      const startIndex = nowLocalHour ? data.hourly.time.findIndex((t: string) => t.startsWith(nowLocalHour)) : -1;
      const fromIdx = startIndex >= 0 ? startIndex : 0;
      for (let i = fromIdx; i < Math.min(fromIdx + 24, data.hourly.time.length); i++) {
        const timeStr = data.hourly.time[i];
        const hour = timeStr.split('T')[1]?.substring(0, 5) || timeStr;
        hourlyForecast.push({
          time: hour,
          tempC: Math.round(data.hourly.temperature_2m[i] * 10) / 10,
          precipProb: data.hourly.precipitation_probability ? data.hourly.precipitation_probability[i] ?? 0 : 0,
          weatherCode: data.hourly.weather_code ? data.hourly.weather_code[i] ?? 0 : 0,
          isDay: data.hourly.is_day ? data.hourly.is_day[i] === 1 : true,
          apparentTempC: typeof data.hourly.apparent_temperature?.[i] === 'number' ? Math.round(data.hourly.apparent_temperature[i] * 10) / 10 : null,
          precipMm: typeof data.hourly.precipitation?.[i] === 'number' ? Math.round(data.hourly.precipitation[i] * 10) / 10 : null,
          windKmh: typeof data.hourly.wind_speed_10m?.[i] === 'number' ? Math.round(data.hourly.wind_speed_10m[i]) : null,
          gustsKmh: typeof data.hourly.wind_gusts_10m?.[i] === 'number' ? Math.round(data.hourly.wind_gusts_10m[i]) : null,
          humidityPercent: typeof data.hourly.relative_humidity_2m?.[i] === 'number' ? Math.round(data.hourly.relative_humidity_2m[i]) : null,
        });
      }
    }

    const result: WeatherTelemetry = {
      temperatureC: Math.round(curr.temperature_2m * 10) / 10,
      apparentTempC: Math.round(curr.apparent_temperature * 10) / 10,
      dewPointC: typeof curr.dew_point_2m === 'number' ? Math.round(curr.dew_point_2m * 10) / 10 : null,
      isDay: curr.is_day !== 0,
      humidityPercent: Math.round(curr.relative_humidity_2m),
      windSpeedKmh: Math.round(curr.wind_speed_10m),
      windDirectionDeg: Math.round(curr.wind_direction_10m),
      windGustsKmh: Math.round(curr.wind_gusts_10m),
      weatherCode: curr.weather_code,
      conditionLabel: getWeatherConditionLabel(curr.weather_code),
      barometricPressureHpa: Math.round(curr.pressure_msl),
      cloudCoverPercent: Math.round(curr.cloud_cover ?? 0),
      visibilityKm: typeof curr.visibility === 'number' ? Math.round((curr.visibility / 1000) * 10) / 10 : null,
      precipitationMm: typeof curr.precipitation === 'number' ? Math.round(curr.precipitation * 10) / 10 : null,
      rainMm: typeof curr.rain === 'number' ? Math.round(curr.rain * 10) / 10 : null,
      snowfallCm: typeof curr.snowfall === 'number' ? Math.round(curr.snowfall * 10) / 10 : null,
      uv_index: typeof curr.uv_index === 'number' ? Math.round(curr.uv_index * 10) / 10 : null,
      shortwave_radiation: typeof curr.shortwave_radiation === 'number' ? Math.round(curr.shortwave_radiation) : null,
      snow_depth: typeof curr.snow_depth === 'number' ? Math.round(curr.snow_depth * 1000) / 1000 : null,
      dailyForecast,
      hourlyForecast,
      updatedAt: new Date().toISOString(),
    };
    setCached('weather-telemetry', result, 2 * 60 * 1000);
    return result;
  } catch (err) {
    console.warn('Weather feed unavailable:', err);
    return null;
  }
}

// WMO weather codes as Open-Meteo uses them (model forecast wording, not alerts)
export function getWeatherConditionLabel(code: number): string {
  const labels: Record<number, string> = {
    0: 'Clear',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Freezing fog',
    51: 'Light drizzle',
    53: 'Drizzle',
    55: 'Heavy drizzle',
    56: 'Freezing drizzle',
    57: 'Freezing drizzle',
    61: 'Light rain',
    63: 'Rain',
    65: 'Heavy rain',
    66: 'Freezing rain',
    67: 'Freezing rain',
    71: 'Light snow',
    73: 'Snow',
    75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Rain showers',
    81: 'Rain showers',
    82: 'Heavy rain showers',
    85: 'Snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorms',
    96: 'Thunderstorms with hail',
    99: 'Thunderstorms with hail',
  };
  return labels[code] ?? 'Unknown';
}

// The site's 511 key lives server-side (ONTARIO_511_KEY env var on the Pages proxy).
// A user-supplied key (argument or localStorage) is forwarded and takes precedence.
function ontario511KeyParam(apiKey?: string): string {
  const key = apiKey || (typeof window !== 'undefined' ? localStorage.getItem('ONTARIO_511_KEY') : null);
  return key ? `&key=${encodeURIComponent(key)}` : '';
}

// 4. Traffic Cameras along Southwestern Ontario & Perth County Corridors
function toTrafficCamera(c: BundledCamera): TrafficCamera {
  return {
    id: `511-${c.id}`,
    name: c.name,
    highway: c.highway,
    latitude: c.latitude,
    longitude: c.longitude,
    // Snapshot URL without a cache-buster; viewers append ?t= when they open a camera
    imageUrl: `/api/511/map/Cctv/${c.views[0].id}`,
    lastUpdated: 'LIVE MTO 511 SNAPSHOT',
    direction: c.direction,
    distanceKm: calculateDistanceKm(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], c.latitude, c.longitude),
    views: c.views.map((v) => ({ id: v.id, description: v.description, url: `/api/511/map/Cctv/${v.id}` })),
  };
}

export async function fetchTrafficCameras(apiKey?: string): Promise<TrafficCamera[]> {
  const cached = getCached<TrafficCamera[]>('511-cameras');
  if (cached) return cached;

  // Live camera list needs a 511 key (ONTARIO_511_KEY on the Pages proxy, or a user key)
  try {
    const res = await fetch(`/api/511/api/v2/get/cameras?format=json${ontario511KeyParam(apiKey)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        const mapped = data
          .filter((c: any) => typeof c.Latitude === 'number' && typeof c.Longitude === 'number' && c.Views?.length > 0)
          .map((c: any) =>
            toTrafficCamera({
              id: c.Id,
              name: c.Location || c.Roadway || 'MTO Traffic Camera',
              highway: c.Roadway || 'Highway',
              latitude: c.Latitude,
              longitude: c.Longitude,
              direction: c.Direction || 'Both Directions',
              views: c.Views.map((v: any) => ({ id: v.Id, description: v.Description || 'Camera Angle' })),
            })
          )
          .filter((c) => (c.distanceKm ?? Infinity) <= CAMERA_RADIUS_KM)
          .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

        if (mapped.length > 0) {
          setCached('511-cameras', mapped, 10 * 60 * 1000);
          return mapped;
        }
      }
    }
  } catch (err) {
    console.warn('Live 511 camera list unavailable, using bundled catalog:', err);
  }

  // Keyless fallback: bundled camera locations; snapshots are still live
  const bundled = NORTH_PERTH_TRAFFIC_CAMERAS.map(toTrafficCamera);
  setCached('511-cameras', bundled, 10 * 60 * 1000);
  return bundled;
}

export async function fetchRoadConditions(apiKey?: string): Promise<RoadCondition[]> {
  const cached = getCached<RoadCondition[]>('511-roads');
  if (cached) return cached;

  {
    try {
      const url = `/api/511/api/v2/get/roadconditions?format=json${ontario511KeyParam(apiKey)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          // Look for Hwy 23, 86, 8, 7 near North Perth
          const relevant = data.filter((r: any) => {
            const road = String(r.RoadwayName ?? '').trim().toLowerCase();
            const text = `${road} ${r.LocationDescription ?? ''}`.toLowerCase();
            // Whole-number match only, so Hwy 123 / 286 / km 230 don't slip through
            const isLocalHighway =
              /^(?:hwy|highway)?\s*(?:23|86)$/.test(road) || /\b(?:hwy|highway)\s*(?:23|86)\b/.test(text);
            return isLocalHighway || /\b(?:atwood|harriston|stratford|listowel)\b/.test(text);
          });

          if (relevant.length > 0) {
            const mapped = relevant.map((r: any, idx: number) => {
              const cond = Array.isArray(r.Condition) ? r.Condition.join(', ') : (r.Condition || 'Bare & Dry');
              let status: RoadCondition['status'] = 'BARE_DRY';
              const condLower = cond.toLowerCase();
              if (condLower.includes('closed')) status = 'CLOSED';
              else if (condLower.includes('snow covered') || condLower.includes('packed')) status = 'SNOW_COVERED';
              else if (condLower.includes('partly')) status = 'PARTLY_SNOW_COVERED';
              else if (condLower.includes('wet')) status = 'BARE_WET';

              return {
                id: `511-road-${idx}`,
                highway: `Hwy ${r.RoadwayName || '23'}`,
                segment: r.LocationDescription || 'Regional Segment',
                status,
                visibility: (r.Visibility || 'GOOD').toUpperCase() as any,
                driftingSnow: (r.Drifting || '').toLowerCase() === 'yes',
                lastUpdated: 'Live MTO Patrol Feed',
                coords: getFallbackRoadCoords(String(r.RoadwayName || '')),
              };
            });
            setCached('511-roads', mapped, 4 * 60 * 1000);
            return mapped;
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch road conditions from 511:', err);
    }
  }

  return [];
}

function getIncidentDistanceFromListowel(lat: number, lon: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat - NORTH_PERTH_COORDS[0]) * Math.PI) / 180;
  const dLon = ((lon - NORTH_PERTH_COORDS[1]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((NORTH_PERTH_COORDS[0] * Math.PI) / 180) *
      Math.cos((lat * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// 5b. Fetch real-time active MTO/OPP emergency incidents & road closures
export async function fetchLive511Incidents(apiKey?: string): Promise<LiveIncidentEvent[]> {
  const cached = getCached<LiveIncidentEvent[]>('511-incidents');
  if (cached) return cached;

  {
    try {
      const url = `/api/511/api/v2/get/event?format=json${ontario511KeyParam(apiKey)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          // Filter to Perth County & surrounding regional corridors (radius ~95km from Listowel + corridor text matching)
          const localEvents = data.filter((e: any) => {
            const lat = Number(e.Latitude);
            const lon = Number(e.Longitude);
            const text = `${e.Description || ''} ${e.RoadwayName || ''}`.toLowerCase();
            const inBox = lat >= 43.0 && lat <= 44.5 && lon >= -82.0 && lon <= -80.0;
            const isPerthCorridor =
              text.includes('perth') ||
              text.includes('listowel') ||
              text.includes('stratford') ||
              text.includes('huron') ||
              text.includes('hwy 23') ||
              text.includes('hwy 86') ||
              text.includes('highway 23') ||
              text.includes('highway 86');
            return inBox || isPerthCorridor;
          });

          const results = localEvents
            .map((e: any) => {
              const lat = Number(e.Latitude);
              const lon = Number(e.Longitude);
              const typeStr = String(e.EventType || '').toLowerCase();
              let eventType: LiveIncidentEvent['eventType'] = 'other';
              if (
                typeStr.includes('accident') ||
                typeStr.includes('incident') ||
                typeStr.includes('collision')
              ) {
                eventType = 'accident';
              } else if (e.IsFullClosure || typeStr.includes('closure')) {
                eventType = 'closure';
              } else if (
                typeStr.includes('roadwork') ||
                typeStr.includes('construction') ||
                typeStr.includes('maintenance')
              ) {
                eventType = 'roadwork';
              } else if (
                typeStr.includes('hazard') ||
                typeStr.includes('weather') ||
                typeStr.includes('disabled')
              ) {
                eventType = 'hazard';
              }

              return {
                id: e.ID,
                road: e.RoadwayName || 'Corridor',
                direction: e.DirectionOfTravel || 'Both Directions',
                description: e.Description || 'Active Incident on Roadway',
                lanesAffected: e.LanesAffected || 'Lanes Affected',
                latitude: lat,
                longitude: lon,
                eventType,
                isFullClosure: Boolean(e.IsFullClosure),
                severity: e.Severity || 'Active',
                lastUpdated: e.LastUpdated
                  ? `Updated ${formatUpdated(e.LastUpdated * 1000)}`
                  : 'Live',
                distanceKmToListowel: getIncidentDistanceFromListowel(lat, lon),
              };
            })
            .sort((a: any, b: any) => a.distanceKmToListowel - b.distanceKmToListowel);

          setCached('511-incidents', results, 60 * 1000);
          return results;
        }
      }
    } catch (err) {
      console.warn('Failed to fetch 511 incidents:', err);
    }
  }
  return [];
}

function getFallbackRoadCoords(_roadway: string): [number, number][] {
  return [];
}

export function getFallbackTrafficCameras(): TrafficCamera[] {
  return [];
}

// Road conditions fallback (empty to prevent fabricating road states)
export function getRoadConditions(): RoadCondition[] {
  return [];
}

// Environment Canada Air Quality Health Index. Kitchener (49 km) is the nearest AQHI location to Listowel;
// the GeoMet OGC API sends CORS headers, so it's called directly.
const AQHI_API = 'https://api.weather.gc.ca/collections';
export const AQHI_LOCATION = { id: 'FEBWC', name: 'Kitchener' };

export async function fetchAirQuality(): Promise<AirQualityReport | null> {
  try {
    const q = `f=json&location_id=${AQHI_LOCATION.id}`;
    const [obsRes, fcRes] = await Promise.all([
      fetch(`${AQHI_API}/aqhi-observations-realtime/items?${q}&latest=true&limit=1`),
      // Environment Canada's own Today / Tonight / Tomorrow forecast, newest issue
      fetch(`${AQHI_API}/aqhi-forecasts-realtime/items?${q}&aqhi_type=AQHI-Forecast-Period&sortby=-publication_datetime&limit=1`),
    ]);
    if (!obsRes.ok && !fcRes.ok) return null;
    const obs = obsRes.ok ? (await obsRes.json())?.features?.[0]?.properties : null;
    const periods = fcRes.ok ? (await fcRes.json())?.features?.[0]?.properties?.forecast_period : null;

    const forecast = Object.keys(periods ?? {})
      .sort()
      .map((k) => periods[k])
      .filter((p) => p && typeof p.aqhi === 'number')
      .map((p) => ({ label: String(p.forecast_period_en), aqhi: p.aqhi as number, inSmoke: typeof p.aqhi_insmoke === 'number' ? p.aqhi_insmoke : null }));

    const current = obs && typeof obs.aqhi === 'number' ? Math.round(obs.aqhi * 10) / 10 : null;
    if (current === null && forecast.length === 0) return null;
    return {
      location: AQHI_LOCATION.name,
      current,
      observedAt: obs?.observation_datetime ?? null,
      specialNote: obs?.special_notes_en || null,
      forecast,
    };
  } catch {
    return null;
  }
}

// Hydro One outages around North Perth (Storm Centre map data, via /api/outages)
export const HYDRO_ONE_OUTAGE_MAP_URL = 'https://stormcentre.hydroone.com/';

export async function fetchHydroOutages(): Promise<HydroOutageReport | null> {
  try {
    const res = await fetch('/api/outages');
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.outages) ? (data as HydroOutageReport) : null;
  } catch {
    return null;
  }
}

// Environment Canada alerts covering Listowel (GeoMet OGC API, CORS enabled). A tiny box around the town
// returns every alert area that contains it.
export const ECCC_LOCATION_URL = 'https://weather.gc.ca/en/location/index.html?coords=43.732,-80.953';
const ECCC_ALERTS_URL = 'https://api.weather.gc.ca/collections/weather-alerts/items?f=json&bbox=-80.96,43.728,-80.945,43.736&limit=50';

const ECCC_TYPE: Record<string, WeatherAlert['type']> = {
  warning: 'WARNING',
  watch: 'WATCH',
  advisory: 'ADVISORY',
  statement: 'SPECIAL_STATEMENT',
};

export async function fetchEcccAlerts(): Promise<WeatherAlert[] | null> {
  try {
    const res = await fetch(ECCC_ALERTS_URL);
    if (!res.ok) return null;
    const features: any[] = (await res.json())?.features ?? [];
    const now = Date.now();
    const seen = new Set<string>();
    const rank = { WARNING: 0, WATCH: 1, ADVISORY: 2, SPECIAL_STATEMENT: 3, NORMAL: 4 };
    return features
      .map((f) => f?.properties ?? {})
      .filter((p) => p.status_en !== 'ended' && !(Date.parse(p.expiration_datetime) < now))
      .filter((p) => {
        // One alert can cover several overlapping areas
        const key = `${p.alert_code}|${p.alert_type}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((p): WeatherAlert => {
        const type = ECCC_TYPE[p.alert_type] ?? 'ADVISORY';
        const issued = Date.parse(p.publication_datetime);
        return {
          id: `eccc-${p.alert_code}-${p.alert_type}`,
          type,
          title: String(p.alert_name_en ?? 'Environment Canada alert').toUpperCase(),
          severity: type === 'WARNING' ? 'CRITICAL' : type === 'SPECIAL_STATEMENT' ? 'INFO' : 'ELEVATED',
          issuedTime: Number.isNaN(issued)
            ? 'ENVIRONMENT CANADA'
            : `ECCC ${formatUpdated(issued)}`,
          source: 'ECCC',
          description: String(p.alert_text_en ?? '').trim(),
          link: ECCC_LOCATION_URL,
        };
      })
      .sort((x, y) => rank[x.type] - rank[y.type]);
  } catch {
    return null;
  }
}

async function fetchJsonOrNull<T>(url: string, valid: (d: any) => boolean): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    return valid(data) ? (data as T) : null;
  } catch {
    return null;
  }
}

// Latest Maitland Valley Conservation Authority flood message (via /api/mvca-notice)
export const MVCA_FLOOD_NOTICES_URL = 'https://mvca.on.ca/water-management/flood-notices/';
export const fetchMvcaNotice = () => fetchJsonOrNull<MvcaNoticeReport>('/api/mvca-notice', (d) => typeof d?.current === 'boolean');

// North Perth road / water / construction notices (via /api/municipal-notices)
export const NORTH_PERTH_NEWS_URL = 'https://www.northperth.ca/news';
export const fetchMunicipalNotices = () =>
  fetchJsonOrNull<MunicipalNoticesReport>('/api/municipal-notices', (d) => Array.isArray(d?.notices));

// Emergency dispatches: Disabled simulated CAD calls to preserve strict data integrity
export function getEmergencyDispatches(): EmergencyDispatch[] {
  return [];
}

// HPSTS school bus alerts (Huron-Perth Student Transportation Services, via /api/hpsts proxy).
// Schools/places served by North Perth-area runs; used to list those alerts first.
const NEAR_LISTOWEL = /listowel|north perth|elma|atwood|holy rosary|howick|gorrie|wallace|milverton|mornington|monkton/i;

// The BusPlanner page methods expect the DataTables request their own page sends.
function hpstsRequestBody(columns: string[]) {
  return JSON.stringify({
    alertCondition: { RangeType: '' }, // '' = today
    dataTableData: {
      draw: 1,
      start: 0,
      length: 200,
      columns: columns.map((data) => ({ data, name: '', searchable: true, orderable: true, search: { value: '', regex: false } })),
      order: [{ column: 0, dir: 'asc' }],
      search: { value: '', regex: false },
      SortFieldName: columns[0],
    },
  });
}

async function fetchHpsts(method: 'GetBusNotifications' | 'GetSchoolNotifications', columns: string[]): Promise<any[]> {
  const res = await fetch(`/api/hpsts/Alerts.aspx/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: hpstsRequestBody(columns),
  });
  if (!res.ok) throw new Error(`HPSTS ${method} ${res.status}`);
  const json = await res.json();
  return Array.isArray(json?.d?.data) ? json.d.data : [];
}

const splitSchools = (s: unknown) =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

// Returns null when the feed can't be reached, so the UI can say "unavailable" instead of "all clear".
export async function fetchSchoolBusStatus(): Promise<SchoolBusStatus | null> {
  try {
    const [buses, schools] = await Promise.all([
      fetchHpsts('GetBusNotifications', ['AppliesTo', 'RouteRun', 'Operator', 'Action', 'AffectsSchools', 'TransfersSchools']),
      fetchHpsts('GetSchoolNotifications', ['AppliesTo', 'School', 'AlertType', 'Reason']),
    ]);

    const alerts: SchoolBusAlert[] = [
      ...schools.map((s): SchoolBusAlert => {
        const name = String(s.School ?? '').trim();
        const status = String(s.AlertType ?? '').trim();
        return {
          kind: 'school',
          appliesTo: String(s.AppliesTo ?? ''),
          title: name,
          operator: '',
          status,
          cancelled: /closed|cancel/i.test(status),
          schools: [name],
          reason: String(s.Reason ?? '').replace(/\*/g, '').trim(),
          postedAt: String(s.CreateTimeDisplay ?? ''),
          nearListowel: NEAR_LISTOWEL.test(name),
        };
      }),
      ...buses.map((b): SchoolBusAlert => {
        const affected = [...splitSchools(b.AffectsSchools), ...splitSchools(b.TransfersSchools)];
        const status = String(b.Action ?? '').trim();
        return {
          kind: 'bus',
          appliesTo: String(b.AppliesTo ?? ''),
          title: String(b.RouteRun ?? '').trim(),
          operator: String(b.Operator ?? '').trim(),
          status,
          cancelled: /cancel/i.test(status),
          schools: affected,
          reason: String(b.Comment ?? '').trim(),
          postedAt: String(b.CreateTimeDisplay ?? ''),
          nearListowel: affected.some((x) => NEAR_LISTOWEL.test(x)),
        };
      }),
    ];

    const rank = (a: SchoolBusAlert) => (a.nearListowel ? 0 : 2) + (a.cancelled ? 0 : 1);
    alerts.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
    return { alerts, fetchedAt: new Date() };
  } catch (err) {
    console.warn('HPSTS school bus alerts unavailable:', err);
    return null;
  }
}

// Aircraft: Disabled simulated flights to preserve strict data integrity
export function getFallbackFlights(): FlightData[] {
  return [];
}

// River Gauges: Disabled simulated hydrometric numbers to preserve strict data integrity
export function getFallbackRiverGauges(): RiverGaugeData[] {
  return [];
}

// Weather alerts: Environment Canada's official alerts first (null = couldn't be fetched), then this site's own
// estimates from local readings (squall risk, gusts, frost, freezing surfaces), which are labelled as such.
export function getWeatherAlerts(weather: WeatherTelemetry | null, official: WeatherAlert[] | null): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];

  if (weather) {
    // Lake Huron Squall Detection logic
    const isWindFromHuron = weather.windDirectionDeg >= 260 && weather.windDirectionDeg <= 330;
    if (isWindFromHuron && weather.windSpeedKmh >= 28 && weather.temperatureC <= 1.5) {
      alerts.push({
        id: 'squall-huron',
        type: 'WARNING' as const,
        title: 'SNOW SQUALL CONDITIONS POSSIBLE',
        severity: 'ELEVATED' as const,
        issuedTime: 'LOCAL ESTIMATE',
        source: 'LOCAL' as const,
        description: `Wind off Lake Huron (${weather.windDirectionDeg}° at ${weather.windSpeedKmh} km/h) with temperatures near freezing can bring lake-effect snow squalls and sudden low visibility. Environment Canada issues the official squall warnings.`,
      });
    } else if (isWindFromHuron && weather.windSpeedKmh >= 20 && weather.temperatureC <= 3) {
      alerts.push({
        id: 'squall-watch',
        type: 'WATCH' as const,
        title: 'LAKE-EFFECT SNOW POSSIBLE',
        severity: 'INFO' as const,
        issuedTime: 'LOCAL ESTIMATE',
        source: 'LOCAL' as const,
        description: `Light wind off Lake Huron with temperatures near freezing can carry lake-effect snow bands inland. Environment Canada issues the official squall warnings.`,
      });
    }

    // High Wind Warning
    if (weather.windGustsKmh >= 65) {
      alerts.push({
        id: 'wind-warn',
        type: 'WARNING' as const,
        title: `DAMAGING GUSTS // ${weather.windGustsKmh} KM/H`,
        severity: 'CRITICAL' as const,
        issuedTime: 'LOCAL READINGS',
        source: 'LOCAL' as const,
        description: `Gusts this strong can push high-sided vehicles and trailers on open rural roads and damage loose roofing or equipment.`,
      });
    } else if (weather.windGustsKmh >= 45) {
      alerts.push({
        id: 'wind-adv',
        type: 'ADVISORY' as const,
        title: `ELEVATED GUSTS (${weather.windGustsKmh} KM/H)`,
        severity: 'INFO' as const,
        issuedTime: 'LOCAL READINGS',
        source: 'LOCAL' as const,
        description: `Gusty across open farmland; spray drift risk is high.`,
      });
    }

    // Crop frost risk from the next two nights' forecast lows, during the growing season (Apr–Oct).
    // Frost can form on crops in low spots with air temperatures a couple of degrees above zero.
    const month = Number(new Date().toLocaleDateString('en-CA', { month: 'numeric', timeZone: 'America/Toronto' }));
    const nights = (weather.dailyForecast ?? []).slice(1, 3);
    const coldest = nights.reduce<(typeof nights)[number] | null>((m, d) => (!m || d.tempMinC < m.tempMinC ? d : m), null);
    if (month >= 4 && month <= 10 && coldest && coldest.tempMinC <= 2) {
      const when = new Date(`${coldest.date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'long' });
      const low = coldest.tempMinC;
      const level =
        low <= -2
          ? { title: 'HARD FREEZE', severity: 'CRITICAL' as const, advice: 'Expect damage to tender crops and blossoms; protect what you can and drain exposed lines.' }
          : low <= 0
            ? { title: 'FROST LIKELY', severity: 'ELEVATED' as const, advice: 'Frost likely on crops and low ground; cover sensitive plants and check livestock water.' }
            : { title: 'FROST POSSIBLE', severity: 'INFO' as const, advice: 'Patchy frost possible in low-lying fields on a clear, calm night.' };
      alerts.push({
        id: 'crop-frost',
        type: 'ADVISORY' as const,
        title: `${level.title} // LOW ${low}°C ${when.toUpperCase()} MORNING`,
        severity: level.severity,
        issuedTime: 'FORECAST',
        source: 'LOCAL' as const,
        description: level.advice,
      });
    }

    // Freeze Advisory
    if (weather.temperatureC <= 0) {
      alerts.push({
        id: 'freeze-adv',
        type: 'SPECIAL_STATEMENT' as const,
        title: 'BELOW FREEZING',
        severity: 'INFO' as const,
        issuedTime: 'LOCAL READINGS',
        source: 'LOCAL' as const,
        description: `Air temperature ${weather.temperatureC}°C. Bridges, overpasses and untreated roads can be icy.`,
      });
    }
  }

  if (official?.length) return [...official, ...alerts];
  if (alerts.length === 0) {
    alerts.push(
      official
        ? {
            id: 'all-clear',
            type: 'NORMAL',
            title: 'NO ENVIRONMENT CANADA ALERTS FOR NORTH PERTH',
            severity: 'INFO',
            issuedTime: 'ENVIRONMENT CANADA',
            source: 'ECCC',
            description: 'No warnings, watches, advisories or statements in effect, and nothing severe in local readings.',
            link: ECCC_LOCATION_URL,
          }
        : {
            id: 'all-clear',
            type: 'NORMAL',
            title: 'NO SEVERE CONDITIONS IN LOCAL READINGS',
            severity: 'INFO',
            issuedTime: 'LOCAL READINGS',
            source: 'LOCAL',
            description: "Couldn't reach Environment Canada's alerts just now. Local readings show nothing severe; check weather.gc.ca for official warnings.",
            link: ECCC_LOCATION_URL,
          },
    );
  }

  return alerts;
}


