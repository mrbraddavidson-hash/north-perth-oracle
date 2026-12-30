// NOAA Space Weather Prediction Center & ISS Live Telemetry
import { NORTH_PERTH_COORDS, calculateDistanceKm } from './api';

export interface KpSample {
  time: string;
  kp: number;
}

export interface AuroraData {
  kpIndex: number;
  status: 'QUIET' | 'UNSETTLED' | 'ACTIVE' | 'MINOR_STORM' | 'SEVERE_STORM';
  auroraLikelihood: 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME_VIEWABLE';
  listowelGuidance: string;
  history: KpSample[];
  solarWindKms: number | null;
  bzNt: number | null;
  btNt: number | null;
  lastUpdated: string;
}

export interface IssTelemetry {
  latitude: number;
  longitude: number;
  altitudeKm: number;
  velocityKmh: number;
  footprintKm: number | null;
  distanceKmToListowel: number;
  bearingDeg: number;
  visibility: 'daylight' | 'eclipsed';
  isOverhead: boolean;
}

function calcBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function getListowelAuroraGuide(kp: number, bz: number | null): string {
  if (kp >= 7) return 'Strong storm — Aurora likely visible high overhead across Southern Ontario under clear dark skies.';
  if (kp >= 6) return 'Good chance — Look low on the northern horizon away from town lights after dark.';
  if (kp >= 5) return 'Minor storm — Possible faint glow or camera-visible aurora far north of Listowel.';
  if (bz !== null && bz <= -6) return `Quiet Kp (${kp}), but southward IMF Bz (${bz.toFixed(1)} nT) may push activity higher soon.`;
  return 'Too quiet for Southern Ontario (43.7°N) — usually needs Kp 5+ (G1 storm) and clear northern skies.';
}

// 1. Fetch live NOAA planetary K-index + 24h history + solar wind speed & IMF Bz
export async function fetchAuroraKp(): Promise<AuroraData | null> {
  try {
    const [kpRes, windRes, magRes] = await Promise.allSettled([
      fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
      fetch('https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json'),
      fetch('https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json'),
    ]);

    if (kpRes.status !== 'fulfilled' || !kpRes.value.ok) {
      throw new Error('Failed to fetch NOAA Kp index');
    }

    const data = await kpRes.value.json();
    if (!Array.isArray(data) || data.length <= 1) {
      throw new Error('Unrecognised NOAA Kp payload');
    }

    const rows = data.slice(1).map((row: any) => {
      const timeTag = String(Array.isArray(row) ? row[0] : row?.time_tag ?? '');
      const kpVal = parseFloat(Array.isArray(row) ? row[1] : row?.Kp);
      return { time: timeTag, kp: kpVal };
    }).filter((r) => Number.isFinite(r.kp));

    if (rows.length === 0) throw new Error('Empty Kp rows');

    const latest = rows[rows.length - 1];
    const kp = Math.round(latest.kp * 10) / 10;

    let solarWindKms: number | null = null;
    if (windRes.status === 'fulfilled' && windRes.value.ok) {
      try {
        const w = await windRes.value.json();
        const row = Array.isArray(w) ? w[w.length - 1] : w;
        const spd = parseFloat(row?.proton_speed ?? row?.WindSpeed);
        if (Number.isFinite(spd)) solarWindKms = Math.round(spd);
      } catch {}
    }

    let bzNt: number | null = null;
    let btNt: number | null = null;
    if (magRes.status === 'fulfilled' && magRes.value.ok) {
      try {
        const m = await magRes.value.json();
        const row = Array.isArray(m) ? m[m.length - 1] : m;
        const bz = parseFloat(row?.bz_gsm ?? row?.Bz);
        const bt = parseFloat(row?.bt ?? row?.Bt);
        if (Number.isFinite(bz)) bzNt = Math.round(bz * 10) / 10;
        if (Number.isFinite(bt)) btNt = Math.round(bt * 10) / 10;
      } catch {}
    }

    let status: AuroraData['status'] = 'QUIET';
    let likelihood: AuroraData['auroraLikelihood'] = 'LOW';

    if (kp >= 7) {
      status = 'SEVERE_STORM';
      likelihood = 'EXTREME_VIEWABLE';
    } else if (kp >= 5) {
      status = 'MINOR_STORM';
      likelihood = 'HIGH';
    } else if (kp >= 4) {
      status = 'ACTIVE';
      likelihood = 'MODERATE';
    } else if (kp >= 3) {
      status = 'UNSETTLED';
    }

    return {
      kpIndex: kp,
      status,
      auroraLikelihood: likelihood,
      listowelGuidance: getListowelAuroraGuide(kp, bzNt),
      history: rows.slice(-12),
      solarWindKms,
      bzNt,
      btNt,
      lastUpdated: latest.time || new Date().toISOString(),
    };
  } catch (err) {
    console.warn('NOAA Space Weather fallback:', err);
    return null;
  }
}

// 2. Fetch real-time International Space Station orbit
export async function fetchLiveIss(): Promise<IssTelemetry | null> {
  try {
    const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544', {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error('Failed to fetch ISS');
    const data = await res.json();

    const dist = calculateDistanceKm(
      NORTH_PERTH_COORDS[0],
      NORTH_PERTH_COORDS[1],
      data.latitude,
      data.longitude
    );
    const bearingDeg = calcBearingDeg(
      NORTH_PERTH_COORDS[0],
      NORTH_PERTH_COORDS[1],
      data.latitude,
      data.longitude
    );

    return {
      latitude: data.latitude,
      longitude: data.longitude,
      altitudeKm: Math.round(data.altitude),
      velocityKmh: Math.round(data.velocity),
      footprintKm: typeof data.footprint === 'number' ? Math.round(data.footprint) : null,
      distanceKmToListowel: dist,
      bearingDeg,
      visibility: data.visibility || 'daylight',
      isOverhead: dist < 800,
    };
  } catch (err) {
    console.warn('ISS telemetry unavailable:', err);
    return null;
  }
}
