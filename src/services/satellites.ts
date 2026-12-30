// Live satellites from CelesTrak orbital elements (via /api/satellites), propagated in the browser with SGP4
// (satellite.js). Positions are computed, not observed: accurate to a few km for recent elements.
import {
  json2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  eciToEcf,
  ecfToLookAngles,
  degreesLat,
  degreesLong,
  degreesToRadians,
  sunPos,
  jday,
  shadowFraction,
  type SatRec,
} from 'satellite.js';
import type { Contact } from '../components/godseye/contacts';
import { sunElevationDeg } from './weather4d';

export type SatGroupId = 'stations' | 'visual' | 'gps-ops' | 'weather' | 'starlink';

export const SAT_GROUPS: { id: SatGroupId; name: string; color: string; defaultOn: boolean }[] = [
  { id: 'stations', name: 'Space stations', color: '#f0abfc', defaultOn: true },
  { id: 'visual', name: 'Brightest', color: '#e9d5ff', defaultOn: false },
  { id: 'gps-ops', name: 'GPS', color: '#86efac', defaultOn: false },
  { id: 'weather', name: 'Weather', color: '#7dd3fc', defaultOn: false },
  { id: 'starlink', name: 'Starlink', color: '#94a3b8', defaultOn: false },
];

export interface TrackedSat {
  noradId: string;
  name: string;
  group: SatGroupId;
  satrec: SatRec;
  epoch: string;
}

export async function fetchSatGroup(group: SatGroupId): Promise<TrackedSat[] | null> {
  try {
    const res = await fetch(`/api/satellites?group=${group}`);
    if (!res.ok) return null;
    const json = await res.json();
    if (!Array.isArray(json?.satellites)) return null;
    const out: TrackedSat[] = [];
    for (const omm of json.satellites) {
      try {
        const satrec = json2satrec(omm);
        if (satrec.error) continue;
        out.push({ noradId: String(omm.NORAD_CAT_ID), name: String(omm.OBJECT_NAME), group, satrec, epoch: String(omm.EPOCH) });
      } catch {
        // skip malformed element sets
      }
    }
    return out;
  } catch {
    return null;
  }
}

export interface SatFix {
  lat: number;
  lon: number;
  altKm: number;
  speedKmh: number;
}

export function satFix(satrec: SatRec, at: Date): SatFix | null {
  const pv = propagate(satrec, at);
  if (!pv || typeof pv.position === 'boolean' || !pv.position) return null;
  const geo = eciToGeodetic(pv.position, gstime(at));
  const v = pv.velocity;
  const speed = v && typeof v !== 'boolean' ? Math.hypot(v.x, v.y, v.z) * 3600 : 0;
  const lat = degreesLat(geo.latitude);
  const lon = degreesLong(geo.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(geo.height)) return null;
  return { lat, lon, altKm: geo.height, speedKmh: speed };
}

export function satContacts(sats: TrackedSat[], at: Date): Contact[] {
  const out: Contact[] = [];
  for (const s of sats) {
    const f = satFix(s.satrec, at);
    if (!f || f.altKm < 80) continue; // decayed or bad elements
    out.push({
      key: `satellite:${s.noradId}`,
      kind: 'satellite',
      id: s.noradId,
      label: s.noradId === '25544' ? 'ISS' : s.name,
      lat: f.lat,
      lon: f.lon,
      altM: f.altKm * 1000,
      headingDeg: null,
      speedKmh: f.speedKmh,
      detail: `${SAT_GROUPS.find((g) => g.id === s.group)?.name ?? 'Satellite'} · NORAD ${s.noradId} · ${Math.round(f.altKm).toLocaleString()} km up`,
    });
  }
  return out;
}

// Ground track: [lon, lat] every `stepSec` from `minutesBack` ago to now
export function groundTrack(satrec: SatRec, at: Date, minutesBack: number, stepSec = 30): [number, number][] {
  const pts: [number, number][] = [];
  for (let t = -minutesBack * 60; t <= 0; t += stepSec) {
    const f = satFix(satrec, new Date(at.getTime() + t * 1000));
    if (f) pts.push([f.lon, f.lat]);
  }
  return pts;
}

export interface SatPass {
  rise: Date;
  peak: Date;
  set: Date;
  maxElevationDeg: number;
  visible: boolean; // sunlit satellite in a dark sky at the peak: naked-eye pass for bright objects
}

function lookElevation(satrec: SatRec, at: Date, observer: { longitude: number; latitude: number; height: number }) {
  const pv = propagate(satrec, at);
  if (!pv || typeof pv.position === 'boolean' || !pv.position) return null;
  const gmst = gstime(at);
  const look = ecfToLookAngles(observer, eciToEcf(pv.position, gmst));
  return { elDeg: (look.elevation * 180) / Math.PI, eci: pv.position };
}

// Passes above `minElDeg` over the next `hours`, stepping `stepSec` and refining rise/set to ~5 s
export function nextPasses(
  satrec: SatRec,
  lat: number,
  lon: number,
  from = new Date(),
  hours = 24,
  minElDeg = 10,
  stepSec = 30,
  max = 4
): SatPass[] {
  const observer = { longitude: degreesToRadians(lon), latitude: degreesToRadians(lat), height: 0.4 };
  const passes: SatPass[] = [];
  const end = from.getTime() + hours * 3_600_000;
  let inPass = false;
  let rise = 0;
  let peak = 0;
  let peakEl = -90;
  let prevT = from.getTime();
  const refine = (a: number, b: number, rising: boolean) => {
    for (let i = 0; i < 4; i++) {
      const m = (a + b) / 2;
      const e = lookElevation(satrec, new Date(m), observer)?.elDeg ?? -90;
      if (e >= minElDeg === rising) b = m;
      else a = m;
    }
    return (a + b) / 2;
  };
  for (let t = from.getTime(); t <= end && passes.length < max; t += stepSec * 1000) {
    const e = lookElevation(satrec, new Date(t), observer)?.elDeg;
    if (e === undefined) return passes;
    if (!inPass && e >= minElDeg) {
      inPass = true;
      rise = t === from.getTime() ? t : refine(prevT, t, true);
      peakEl = e;
      peak = t;
    } else if (inPass && e > peakEl) {
      peakEl = e;
      peak = t;
    } else if (inPass && e < minElDeg) {
      inPass = false;
      const set = refine(prevT, t, false);
      const peakDate = new Date(peak);
      const look = lookElevation(satrec, peakDate, observer);
      const sun = sunPos(jday(peakDate));
      const lit = look ? shadowFraction(sun.rsun, look.eci) < 0.5 : false;
      const dark = sunElevationDeg(lat, lon, peakDate) < -6;
      passes.push({ rise: new Date(rise), peak: peakDate, set: new Date(set), maxElevationDeg: Math.round(peakEl), visible: lit && dark });
    }
    prevT = t;
  }
  return passes;
}
