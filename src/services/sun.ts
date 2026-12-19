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
