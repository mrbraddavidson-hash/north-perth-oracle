// Unified client for Ontario 511 API endpoints proxied through /api/511 (key injected server-side).
// Filters all feeds to the North Perth / Listowel / Perth County regional area (~95 km bounding box).

import { NORTH_PERTH_COORDS } from './api';

export const ONTARIO_511_BOX = {
  minLat: 43.0,
  maxLat: 44.5,
  minLon: -82.0,
  maxLon: -80.0,
};

const CORRIDOR_TERMS = [
  'perth',
  'listowel',
  'atwood',
  'monkton',
  'stratford',
  'mitchell',
  'st. marys',
  'palmerston',
  'harriston',
  'wellington',
  'huron',
  'brussels',
  'hwy 23',
  'hwy 86',
  'hwy 8',
  'hwy 7',
  'hwy 9',
  'highway 23',
  'highway 86',
  'highway 8',
  'highway 7',
  'highway 9',
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function isInSelectedArea(latRaw: unknown, lonRaw: unknown, textRaw: string): { match: boolean; distanceKm: number | null } {
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) > 1 && Math.abs(lon) > 1;
  const distanceKm = hasCoords
    ? haversineKm(NORTH_PERTH_COORDS[0], NORTH_PERTH_COORDS[1], lat, lon)
    : null;

  const inBox =
    hasCoords &&
    lat >= ONTARIO_511_BOX.minLat &&
    lat <= ONTARIO_511_BOX.maxLat &&
    lon >= ONTARIO_511_BOX.minLon &&
    lon <= ONTARIO_511_BOX.maxLon;

  const text = textRaw.toLowerCase();
  const matchesCorridor = CORRIDOR_TERMS.some((term) => text.includes(term));

  return { match: inBox || matchesCorridor, distanceKm };
}

export interface Ontario511Alert {
  id: string;
  message: string;
  notes: string | null;
  regions: string[];
  highImportance: boolean;
  startTime: string | null;
  endTime: string | null;
}

export interface Ontario511Event {
  id: string;
  road: string;
  direction: string;
  eventType: string;
  description: string;
  isFullClosure: boolean;
  distanceKm: number | null;
  latitude: number | null;
  longitude: number | null;
}

export interface Ontario511Construction {
  id: string;
  road: string;
  direction: string;
  description: string;
  workType: string | null;
  plannedEnd: string | null;
  isFullClosure: boolean;
  distanceKm: number | null;
}

export interface Ontario511RoadCondition {
  id: string;
  road: string;
  location: string;
  condition: string;
  visibility: string | null;
  drifting: string | null;
  area: string | null;
}

export interface Ontario511ServiceCentre {
  id: string;
  name: string;
  road: string;
  location: string;
  type: string;
  distanceKm: number | null;
}

export interface Ontario511Roundabout {
  id: string;
  road: string;
  location: string;
  description: string;
  distanceKm: number | null;
}

export interface Ontario511Bundle {
  alerts: Ontario511Alert[];
  events: Ontario511Event[];
  construction: Ontario511Construction[];
  roadConditions: Ontario511RoadCondition[];
  serviceCentres: Ontario511ServiceCentre[];
  roundabouts: Ontario511Roundabout[];
  fetchedAt: number;
}

async function fetch511Json(endpoint: string): Promise<any[]> {
  try {
    const res = await fetch(`/api/511/api/v2/get/${endpoint}?format=json`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function fetchOntario511Regional(): Promise<Ontario511Bundle> {
  const [rawAlerts, rawEvents, rawConstruction, rawRoads, rawCentres, rawRoundabouts] =
    await Promise.all([
      fetch511Json('alerts'),
      fetch511Json('event'),
      fetch511Json('constructionprojects'),
      fetch511Json('roadconditions'),
      fetch511Json('servicecentres'),
      fetch511Json('roundabouts'),
    ]);

  // 1. Alerts — keep statewide/SW Ontario/Perth-relevant or high-importance notices
  const alerts: Ontario511Alert[] = rawAlerts
    .filter((a) => {
      const regions: string[] = Array.isArray(a.Regions) ? a.Regions.map(String) : [];
      const blob = `${a.Message ?? ''} ${a.Notes ?? ''} ${regions.join(' ')}`.toLowerCase();
      const regionMatch =
        regions.length === 0 ||
        regions.some((r) => /south|west|perth|huron|wellington|waterloo|london|all/i.test(r));
      return regionMatch || CORRIDOR_TERMS.some((t) => blob.includes(t));
    })
    .map((a, idx) => ({
      id: String(a.ID ?? a.Id ?? `alert-${idx}`),
      message: String(a.Message ?? a.Description ?? 'Ontario 511 Alert').trim(),
      notes: a.Notes ? String(a.Notes).trim() : null,
      regions: Array.isArray(a.Regions) ? a.Regions.map(String) : [],
      highImportance: Boolean(a.HighImportance),
      startTime: a.StartTime ? String(a.StartTime) : null,
      endTime: a.EndTime ? String(a.EndTime) : null,
    }));

  // 2. Traffic Events (closures, collisions, hazards)
  const events: Ontario511Event[] = rawEvents
    .map((e, idx) => {
      const road = String(e.RoadwayName ?? e.Road ?? 'Highway');
      const desc = String(e.Description ?? e.LocationDescription ?? '').trim();
      const { match, distanceKm } = isInSelectedArea(e.Latitude, e.Longitude, `${road} ${desc}`);
      if (!match) return null;
      return {
        id: String(e.ID ?? e.Id ?? `event-${idx}`),
        road,
        direction: String(e.DirectionOfTravel ?? 'Both Directions'),
        eventType: String(e.EventType ?? 'Incident'),
        description: desc || 'Traffic event reported',
        isFullClosure: Boolean(e.IsFullClosure) || /closure|closed/i.test(`${e.EventType ?? ''} ${desc}`),
        distanceKm,
        latitude: Number.isFinite(Number(e.Latitude)) ? Number(e.Latitude) : null,
        longitude: Number.isFinite(Number(e.Longitude)) ? Number(e.Longitude) : null,
      };
    })
    .filter((x): x is Ontario511Event => x !== null)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
    .slice(0, 40);

  // 3. Construction Projects
  const construction: Ontario511Construction[] = rawConstruction
    .map((c, idx) => {
      const road = String(c.RoadwayName ?? c.Road ?? 'Highway');
      const desc = String(c.Description ?? c.LocationDescription ?? c.Name ?? '').trim();
      const { match, distanceKm } = isInSelectedArea(c.Latitude, c.Longitude, `${road} ${desc}`);
      if (!match) return null;
      return {
        id: String(c.ID ?? c.Id ?? `const-${idx}`),
        road,
        direction: String(c.DirectionOfTravel ?? 'Both Directions'),
        description: desc || 'Active construction project',
        workType: c.WorkType ? String(c.WorkType) : null,
        plannedEnd: c.PlannedEndDate ? String(c.PlannedEndDate) : null,
        isFullClosure: Boolean(c.IsFullClosure),
        distanceKm,
      };
    })
    .filter((x): x is Ontario511Construction => x !== null)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
    .slice(0, 40);

  // 4. Road Conditions
  const roadConditions: Ontario511RoadCondition[] = rawRoads
    .filter((r) => {
      const area = String(r.AreaName ?? '');
      const road = String(r.RoadwayName ?? '');
      const loc = String(r.LocationDescription ?? '');
      const blob = `${area} ${road} ${loc}`.toLowerCase();
      return (
        /\b(?:hwy|highway)\s*(?:23|86|8|7|9|21|4)\b/.test(blob) ||
        /^(?:hwy|highway)?\s*(?:23|86|8|7|9)$/.test(road.trim().toLowerCase()) ||
        CORRIDOR_TERMS.some((t) => blob.includes(t))
      );
    })
    .map((r, idx) => {
      const conds = Array.isArray(r.Condition) ? r.Condition.join(', ') : String(r.Condition ?? 'Reported');
      return {
        id: String(r.Id ?? r.ID ?? `road-${idx}`),
        road: String(r.RoadwayName ?? 'Highway'),
        location: String(r.LocationDescription ?? r.AreaName ?? '').trim(),
        condition: conds,
        visibility: r.Visibility ? String(r.Visibility) : null,
        drifting: r.Drifting ? String(r.Drifting) : null,
        area: r.AreaName ? String(r.AreaName) : null,
      };
    })
    .slice(0, 30);

  // 5. Service Centres (ONroute / rest / inspection / truck stops in region)
  const serviceCentres: Ontario511ServiceCentre[] = rawCentres
    .map((s, idx) => {
      const name = String(s.Name ?? s.Location ?? 'Service Centre').trim();
      const road = String(s.RoadwayName ?? s.Highway ?? '').trim();
      const loc = String(s.Location ?? s.Description ?? s.City ?? '').trim();
      const { match, distanceKm } = isInSelectedArea(s.Latitude, s.Longitude, `${name} ${road} ${loc}`);
      if (!match) return null;
      return {
        id: String(s.ID ?? s.Id ?? `svc-${idx}`),
        name,
        road: road || 'Ontario Highway',
        location: loc,
        type: String(s.Type ?? s.Category ?? 'Service Centre'),
        distanceKm,
      };
    })
    .filter((x): x is Ontario511ServiceCentre => x !== null)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
    .slice(0, 25);

  // 6. Roundabouts
  const roundabouts: Ontario511Roundabout[] = rawRoundabouts
    .map((rb, idx) => {
      const road = String(rb.RoadwayName ?? rb.Highway ?? 'Highway').trim();
      const loc = String(rb.Location ?? rb.Name ?? rb.Description ?? '').trim();
      const desc = String(rb.Description ?? rb.Notes ?? '').trim();
      const { match, distanceKm } = isInSelectedArea(rb.Latitude, rb.Longitude, `${road} ${loc} ${desc}`);
      if (!match) return null;
      return {
        id: String(rb.ID ?? rb.Id ?? `rb-${idx}`),
        road,
        location: loc || road,
        description: desc,
        distanceKm,
      };
    })
    .filter((x): x is Ontario511Roundabout => x !== null)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
    .slice(0, 25);

  return {
    alerts,
    events,
    construction,
    roadConditions,
    serviceCentres,
    roundabouts,
    fetchedAt: Date.now(),
  };
}
