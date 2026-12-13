// Ontario 511 highway information near North Perth, via the official 511on.ca developer API.
// GET /api/ontario511 -> { configured, fetchedAt, events, construction, conditions, loads }
//
// The API needs a developer key (ONTARIO_511_KEY, a Pages secret) and allows 10 calls a minute, so one
// shared copy is built from 4 calls and cached for 3 minutes for every visitor. A backup copy is kept for
// 30 minutes and served if 511 is down or throttles us.

interface Env {
  ONTARIO_511_KEY?: string;
  ONTARIO_511_BASE?: string; // local testing only; defaults to https://511on.ca
}

const LISTOWEL: [number, number] = [43.7339, -80.9531]; // lat, lon
const RADIUS_KM = 75;
const FRESH_S = 180;
const BACKUP_S = 1800;

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60', ...extra },
  });

function km(lat: number, lon: number): number {
  const R = 6371;
  const dLat = ((lat - LISTOWEL[0]) * Math.PI) / 180;
  const dLon = ((lon - LISTOWEL[1]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((LISTOWEL[0] * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Google encoded polyline -> [lat, lon][]
function decodePolyline(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let result = 0;
      let shift = 0;
      let b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < str.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lon += d;
    }
    out.push([lat / 1e5, lon / 1e5]);
  }
  return out;
}

const polylines = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length > 0) : typeof v === 'string' && v ? [v] : [];

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const iso = (unix: unknown): string | null => (num(unix) ? new Date((unix as number) * 1000).toISOString() : null);

// Events and construction share the same shape
function mapEvent(e: any) {
  const lat = num(e.Latitude);
  const lon = num(e.Longitude);
  if (lat === null || lon === null) return null;
  const distanceKm = Math.round(km(lat, lon) * 10) / 10;
  if (distanceKm > RADIUS_KM) return null;
  const line = polylines(e.EncodedPolyline).flatMap(decodePolyline);
  return {
    id: String(e.ID ?? e.SourceId ?? `${lat},${lon}`),
    road: str(e.RoadwayName) ?? 'Road',
    direction: str(e.DirectionOfTravel),
    description: str(e.Description) ?? '',
    comment: str(e.Comment),
    impact: str(e.Impact),
    lanes: str(e.LanesAffected),
    type: str(e.EventType) ?? 'other', // roadwork | closures | accidentsAndIncidents
    subType: str(e.EventSubType),
    fullClosure: e.IsFullClosure === true,
    severity: str(e.Severity),
    start: iso(e.StartDate),
    plannedEnd: iso(e.PlannedEndDate),
    updated: iso(e.LastUpdated),
    lat,
    lon,
    line: line.length > 1 ? line : null,
    distanceKm,
  };
}

function mapCondition(c: any) {
  const line = polylines(c.EncodedPolyline).map(decodePolyline).filter((l) => l.length > 1);
  if (!line.length) return null;
  const nearest = Math.min(...line.flat().map(([la, lo]) => km(la, lo)));
  if (nearest > RADIUS_KM) return null;
  const condition = Array.isArray(c.Condition) ? c.Condition.filter((s: unknown) => typeof s === 'string') : str(c.Condition) ? [c.Condition] : [];
  return {
    road: str(c.RoadwayName) ?? '',
    location: str(c.LocationDescription) ?? '',
    condition: condition as string[],
    visibility: str(c.Visibility),
    drifting: str(c.Drifting),
    updated: iso(c.LastUpdated),
    lines: line,
    distanceKm: Math.round(nearest * 10) / 10,
  };
}

function mapLoad(l: any) {
  const lat = num(l.Latitude);
  const lon = num(l.Longitude);
  if (lat === null || lon === null) return null;
  const distanceKm = Math.round(km(lat, lon) * 10) / 10;
  if (distanceKm > RADIUS_KM) return null;
  return {
    road: str(l.SegmentName) ?? '',
    route: str(l.RouteDescription) ?? '',
    status: str(l.Status) ?? '',
    since: str(l.Date),
    lat,
    lon,
    distanceKm,
  };
}

const byDistance = (a: { distanceKm: number }, b: { distanceKm: number }) => a.distanceKm - b.distanceKm;
const keep = <T,>(v: T | null): v is T => v !== null;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  // Pasted keys sometimes carry spaces, a line break or quotes
  const key = context.env.ONTARIO_511_KEY?.trim().replace(/^['"]|['"]$/g, '');
  if (!key) return json({ configured: false });

  const origin = new URL(context.request.url).origin;
  const cache = caches.default;
  const freshKey = new Request(`${origin}/__ontario511/fresh`);
  const backupKey = new Request(`${origin}/__ontario511/backup`);

  const fresh = await cache.match(freshKey);
  // Browsers may keep a copy for 1 minute, whatever the server-side cache lifetime is
  if (fresh)
    return new Response(fresh.body, {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60', 'X-Proxy-Cache': 'HIT' },
    });

  const base = context.env.ONTARIO_511_BASE || 'https://511on.ca';
  // Endpoint paths as listed on 511on.ca/developers/doc (road conditions moved to v3)
  const get = async (endpoint: string) => {
    const res = await fetch(`${base}/api/${endpoint}?format=json&lang=en&key=${encodeURIComponent(key)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'north-perth-dashboard/1.0' },
    });
    if (!res.ok) {
      const why = (await res.text().catch(() => '')).trim().slice(0, 80); // e.g. "Invalid Key"
      throw new Error(`${endpoint}: HTTP ${res.status}${why ? ` (${why})` : ''}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error(`${endpoint}: unexpected response`);
    return data as any[];
  };

  try {
    // Each feed stands alone: one failing feed leaves the others showing
    const results = await Promise.allSettled([
      get('v2/get/event'),
      get('v2/get/constructionprojects'),
      get('v3/get/roadconditions'),
      get('v2/get/seasonalloadapi'),
    ]);
    const names = ['events', 'construction', 'conditions', 'loads'];
    const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`${names[i]}: ${String(r.reason?.message ?? r.reason)}`] : []));
    if (failed.length === results.length) throw new Error(failed.join('; '));
    const list = (i: number) => (results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<any[]>).value : null);
    const body = JSON.stringify({
      configured: true,
      fetchedAt: new Date().toISOString(),
      ...(failed.length ? { partialError: failed } : {}),
      events: list(0)?.map(mapEvent).filter(keep).sort(byDistance) ?? null,
      construction: list(1)?.map(mapEvent).filter(keep).sort(byDistance) ?? null,
      conditions: list(2)?.map(mapCondition).filter(keep).sort(byDistance) ?? null,
      loads: list(3)?.map(mapLoad).filter(keep).sort(byDistance) ?? null,
    });
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' };
    context.waitUntil(
      Promise.all([
        cache.put(freshKey, new Response(body, { headers: { ...headers, 'Cache-Control': `public, max-age=${FRESH_S}` } })),
        cache.put(backupKey, new Response(body, { headers: { ...headers, 'Cache-Control': `public, max-age=${BACKUP_S}` } })),
      ])
    );
    return new Response(body, { headers: { ...headers, 'X-Proxy-Cache': 'MISS' } });
  } catch (err: any) {
    const backup = await cache.match(backupKey);
    if (backup)
      return new Response(backup.body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60', 'X-Proxy-Cache': 'BACKUP' },
      });
    return json({ configured: true, error: String(err?.message ?? err) }, 502, { 'Cache-Control': 'no-store' });
  }
};
