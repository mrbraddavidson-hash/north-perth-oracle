// Deterministic NOAA solar position & daylight calculator for Listowel, North Perth (43.7317°N, 80.9525°W).

const LAT = 43.7317;
const LNG = -80.9525;
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export interface DaylightInfo {
  sunrise: Date;
  sunset: Date;
  burnCutoff: Date; // North Perth rural permits require extinguishing 2h before sunset
  isDaylight: boolean;
  dayLengthMinutes: number;
  remainingMinutes: number;
}

function julianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2440587.5;
}

function solarEvent(date: Date, isSunrise: boolean): Date {
  // Anchor to local noon on the given date
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const n = Math.floor(julianDay(noon) - 2451545.0 + 0.0008);
  const jStar = n - LNG / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C =
    1.9148 * Math.sin(M * RAD) +
    0.02 * Math.sin(2 * M * RAD) +
    0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit =
    2451545.0 +
    jStar +
    0.0053 * Math.sin(M * RAD) -
    0.0069 * Math.sin(2 * lambda * RAD);
  const sinDelta = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDelta = Math.cos(Math.asin(sinDelta));
  const cosOmega =
    (Math.sin(-0.833 * RAD) - Math.sin(LAT * RAD) * sinDelta) /
    (Math.cos(LAT * RAD) * cosDelta);
  const omega = Math.acos(Math.max(-1, Math.min(1, cosOmega))) * DEG;
  const jEvent = isSunrise ? jTransit - omega / 360 : jTransit + omega / 360;
  return new Date((jEvent - 2440587.5) * 86_400_000);
}

export function getListowelDaylight(now: Date = new Date()): DaylightInfo {
  const sunrise = solarEvent(now, true);
  const sunset = solarEvent(now, false);
  const burnCutoff = new Date(sunset.getTime() - 2 * 60 * 60 * 1000);
  const dayLengthMinutes = Math.max(0, Math.round((sunset.getTime() - sunrise.getTime()) / 60_000));
  const isDaylight = now >= sunrise && now <= sunset;
  const remainingMinutes = isDaylight
    ? Math.max(0, Math.round((sunset.getTime() - now.getTime()) / 60_000))
    : 0;
  return { sunrise, sunset, burnCutoff, isDaylight, dayLengthMinutes, remainingMinutes };
}

export function formatLocalClock(d: Date): string {
  return d.toLocaleTimeString('en-CA', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Toronto',
  });
}

export function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Computes solar elevation (refraction-corrected) and clockwise-from-North azimuth
 * in degrees for a given coordinate and UTC instant using NOAA/Meeus equations.
 */
export function getSolarPositionDeg(
  lat: number,
  lon: number,
  date: Date = new Date()
): { elevationDeg: number; azimuthDeg: number } {
  const jd = julianDay(date);
  const t = (jd - 2451545.0) / 36525.0;

  const l0 = normalizeDeg(280.46646 + t * (36000.76983 + t * 0.0003032));
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const mRad = m * RAD;
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);

  const c =
    Math.sin(mRad) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * mRad) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * mRad) * 0.000289;
  const trueLon = l0 + c;
  const omega = 125.04 - 1934.136 * t;
  const lambda = trueLon - 0.00569 - 0.00478 * Math.sin(omega * RAD);

  const obliq0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliqCorr = obliq0 + 0.00256 * Math.cos(omega * RAD);

  const decl = Math.asin(Math.max(-1, Math.min(1, Math.sin(obliqCorr * RAD) * Math.sin(lambda * RAD))));

  const y = Math.pow(Math.tan((obliqCorr * RAD) / 2), 2);
  const l0Rad = l0 * RAD;
  const eqOfTime =
    4 *
    DEG *
    (y * Math.sin(2 * l0Rad) -
      2 * e * Math.sin(mRad) +
      4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * y * y * Math.sin(4 * l0Rad) -
      1.25 * e * e * Math.sin(2 * mRad));

  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60_000;
  const trueSolarTime = ((utcMinutes + eqOfTime + 4 * lon) % 1440 + 1440) % 1440;
  const hourAngle = trueSolarTime / 4 - 180;

  const latRad = lat * RAD;
  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle * RAD))
  );
  const zenithRad = Math.acos(cosZenith);
  const rawElevationDeg = 90 - zenithRad * DEG;

  // NOAA approximate atmospheric refraction correction (degrees)
  let refractionDeg = 0;
  if (rawElevationDeg <= 85) {
    const tanEl = Math.tan(rawElevationDeg * RAD);
    if (rawElevationDeg > 5) {
      refractionDeg = (58.1 / tanEl - 0.07 / Math.pow(tanEl, 3) + 0.000086 / Math.pow(tanEl, 5)) / 3600;
    } else if (rawElevationDeg > -0.575) {
      refractionDeg =
        (1735 + rawElevationDeg * (-518.2 + rawElevationDeg * (103.4 + rawElevationDeg * (-12.79 + rawElevationDeg * 0.711)))) /
        3600;
    } else {
      refractionDeg = -20.772 / tanEl / 3600;
    }
  }

  const sinZenith = Math.sin(zenithRad);
  const cosLat = Math.cos(latRad);
  let azimuthDeg = 180;
  if (sinZenith > 1e-9 && Math.abs(cosLat) > 1e-9) {
    const cosAz = (Math.sin(latRad) * cosZenith - Math.sin(decl)) / (cosLat * sinZenith);
    const azBase = Math.acos(Math.max(-1, Math.min(1, cosAz))) * DEG;
    azimuthDeg = hourAngle > 0 ? normalizeDeg(azBase + 180) : normalizeDeg(540 - azBase);
  }

  return {
    elevationDeg: Math.round((rawElevationDeg + refractionDeg) * 100) / 100,
    azimuthDeg: Math.round(azimuthDeg * 100) / 100,
  };
}

const MOON_PHASE_NAMES = [
  'New Moon',
  'Waxing Crescent',
  'First Quarter',
  'Waxing Gibbous',
  'Full Moon',
  'Waning Gibbous',
  'Last Quarter',
  'Waning Crescent',
] as const;

/**
 * Computes lunar phase in [0, 1) (0 = New, 0.5 = Full), illuminated fraction in [0, 1],
 * and phase name using Meeus Ch. 47/48 periodic terms.
 */
export function getMoonPhaseInfo(date: Date = new Date()): { phase: number; illumination: number; name: string } {
  const jd = julianDay(date);
  const t = (jd - 2451545.0) / 36525.0;
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;

  const d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t2 + t3 / 545868 - t4 / 113065000;
  const m = 357.5291092 + 35999.0502909 * t - 0.0001536 * t2 + t3 / 24490000;
  const mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t2 + t3 / 69699 - t4 / 14712000;

  const elongationDeg = normalizeDeg(
    d +
      6.289 * Math.sin(mp * RAD) -
      2.1 * Math.sin(m * RAD) +
      1.274 * Math.sin((2 * d - mp) * RAD) +
      0.658 * Math.sin(2 * d * RAD) +
      0.214 * Math.sin(2 * mp * RAD) +
      0.11 * Math.sin(d * RAD)
  );

  const phase = elongationDeg / 360;
  const illumination = (1 - Math.cos(elongationDeg * RAD)) / 2;
  const idx = Math.floor(((phase + 0.0625) % 1) * 8);

  return {
    phase: Math.round(phase * 10000) / 10000,
    illumination: Math.round(illumination * 1000) / 1000,
    name: MOON_PHASE_NAMES[idx],
  };
}

export interface UpcomingMoonPhase {
  name: 'New Moon' | 'First Quarter' | 'Full Moon' | 'Last Quarter';
  phase: 0 | 0.25 | 0.5 | 0.75;
  date: Date;
  daysAway: number;
}

const MAJOR_PHASES: Array<{ name: UpcomingMoonPhase['name']; target: 0 | 0.25 | 0.5 | 0.75 }> = [
  { name: 'New Moon', target: 0 },
  { name: 'First Quarter', target: 0.25 },
  { name: 'Full Moon', target: 0.5 },
  { name: 'Last Quarter', target: 0.75 },
];

// Signed shortest angular distance on [0, 1): returns value in (-0.5, 0.5]
function phaseDiff(current: number, target: number): number {
  let d = (current - target) % 1;
  if (d > 0.5) d -= 1;
  if (d <= -0.5) d += 1;
  return d;
}

/**
 * Finds the next occurrence of each major lunar phase (New, First Quarter, Full, Last Quarter)
 * chronologically from `from` using Meeus phase crossings refined to ~10 minutes.
 */
export function getUpcomingMoonPhases(from: Date = new Date()): UpcomingMoonPhase[] {
  const startMs = from.getTime();
  const DAY_MS = 86_400_000;
  const results: UpcomingMoonPhase[] = [];

  for (const major of MAJOR_PHASES) {
    let prevMs = startMs + 3_600_000; // start 1h ahead so we always show future phases
    let prevDiff = phaseDiff(getMoonPhaseInfo(new Date(prevMs)).phase, major.target);

    for (let h = 6; h <= 36 * 24; h += 6) {
      const curMs = startMs + h * 3_600_000;
      const curDiff = phaseDiff(getMoonPhaseInfo(new Date(curMs)).phase, major.target);

      // Crossing upward from negative to >= 0 (within half a cycle so wrap-around is ignored)
      if (prevDiff < 0 && curDiff >= 0 && curDiff - prevDiff < 0.5) {
        let lo = prevMs;
        let hi = curMs;
        for (let i = 0; i < 6; i++) {
          const mid = Math.round((lo + hi) / 2);
          const midDiff = phaseDiff(getMoonPhaseInfo(new Date(mid)).phase, major.target);
          if (midDiff < 0) lo = mid;
          else hi = mid;
        }
        const exactDate = new Date(Math.round((lo + hi) / 2));
        const daysAway = Math.max(1, Math.round((exactDate.getTime() - startMs) / DAY_MS));
        results.push({ name: major.name, phase: major.target, date: exactDate, daysAway });
        break;
      }

      prevMs = curMs;
      prevDiff = curDiff;
    }
  }

  return results.sort((a, b) => a.date.getTime() - b.date.getTime());
}
