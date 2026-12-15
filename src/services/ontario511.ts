// Ontario 511 highway information near North Perth (closures, incidents, construction, winter road
// conditions, seasonal load limits), from the site's /api/ontario511 function (official 511on.ca API).

export interface Ontario511Event {
  id: string;
  road: string;
  direction: string | null;
  description: string;
  comment: string | null;
  impact: string | null;
  lanes: string | null;
  type: string; // roadwork | closures | accidentsAndIncidents
  subType: string | null;
  fullClosure: boolean;
  severity: string | null;
  start: string | null;
  plannedEnd: string | null;
  updated: string | null;
  lat: number;
  lon: number;
  line: [number, number][] | null;
  distanceKm: number;
}

export interface Ontario511Condition {
  road: string;
  location: string;
  condition: string[];
  visibility: string | null;
  drifting: string | null;
  updated: string | null;
  lines: [number, number][][];
  distanceKm: number;
}

export interface Ontario511Load {
  road: string;
  route: string;
  status: string;
  since: string | null;
  lat: number;
  lon: number;
  distanceKm: number;
}

export interface Ontario511Report {
  configured: boolean; // false until the site's 511 developer key is set
  fetchedAt?: string;
  error?: string;
  partialError?: string[]; // feeds 511 didn't answer this time
  // null = that feed is unavailable right now (not the same as "nothing reported")
  events?: Ontario511Event[] | null;
  construction?: Ontario511Event[] | null;
  conditions?: Ontario511Condition[] | null;
  loads?: Ontario511Load[] | null;
}

export async function fetchOntario511(): Promise<Ontario511Report> {
  const res = await fetch('/api/ontario511');
  const data = (await res.json()) as Ontario511Report;
  if (!res.ok && !data.error) throw new Error(`Ontario 511: HTTP ${res.status}`);
  return data;
}

// ---- Plain-language labels and colours ----

export type EventKind = 'closure' | 'incident' | 'roadwork';

export function eventKind(e: Ontario511Event): EventKind {
  if (e.fullClosure || e.type === 'closures') return 'closure';
  if (e.type === 'accidentsAndIncidents') return 'incident';
  return 'roadwork';
}

export const EVENT_STYLE: Record<EventKind, { label: string; color: string }> = {
  closure: { label: 'Closure', color: '#ef4444' }, // can be a ramp or lanes, not always the whole road
  incident: { label: 'Collision or incident', color: '#f97316' },
  roadwork: { label: 'Roadwork', color: '#f59e0b' },
};

export type ConditionLevel = 'good' | 'fair' | 'poor' | 'bad' | 'closed' | 'unknown';

// Worst of the listed conditions, e.g. ["Bare and wet road", "Partly snow covered"] -> fair
export function conditionLevel(c: Ontario511Condition): ConditionLevel {
  const text = c.condition.join(' ').toLowerCase();
  if (!text) return 'unknown';
  if (/closed/.test(text)) return 'closed';
  if (/ice|icy|slush|snow packed|snow-packed/.test(text)) return 'bad';
  if (/snow covered|snow-covered/.test(text) && !/partly/.test(text)) return 'poor';
  if (/partly|patches|wet|loose snow|frost/.test(text)) return 'fair';
  if (/bare|dry/.test(text)) return 'good';
  return 'unknown';
}

// Bright colours, drawn over a dark outline on the maps so they stand out on street and satellite maps alike
export const CONDITION_STYLE: Record<ConditionLevel, { label: string; color: string }> = {
  good: { label: 'Bare and dry', color: '#4ade80' },
  fair: { label: 'Wet or partly snow covered', color: '#fde047' },
  poor: { label: 'Snow covered', color: '#fb923c' },
  bad: { label: 'Icy or snow packed', color: '#ef4444' },
  closed: { label: 'Closed', color: '#e879f9' },
  unknown: { label: 'Not reported', color: '#94a3b8' },
};

// Order for the map key, best to worst
export const CONDITION_ORDER: ConditionLevel[] = ['good', 'fair', 'poor', 'bad', 'closed', 'unknown'];

// Dark outline drawn under each road line
export const ROAD_CASING = '#0b1120';

// "23", "7/8", "7 & 85", "HWY 23" -> "Highway 23", "Highway 7/8", "Highway 7 & 85", "Highway 23"
export const roadName = (road: string) => {
  const r = road.trim();
  return /^\d/.test(r) ? `Highway ${r}` : r.replace(/^HWY\b/i, 'Highway');
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const when = (isoTime: string | null) =>
  isoTime
    ? new Date(isoTime).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;

const SOURCE = '<div class="mt-2 text-xs text-slate-400">Source: <a href="https://511on.ca/map" target="_blank" rel="noopener noreferrer" class="underline">Ontario 511</a></div>';

/** Pop-up HTML for an event or construction project (2D and 3D maps). */
export function eventPopupHtml(e: Ontario511Event): string {
  const style = EVENT_STYLE[eventKind(e)];
  const rows = [
    e.lanes && `<div><span class="text-slate-400">Lanes:</span> ${escapeHtml(e.lanes)}</div>`,
    e.impact && `<div><span class="text-slate-400">Impact:</span> ${escapeHtml(e.impact)}</div>`,
    e.comment && `<div class="text-slate-300">${escapeHtml(e.comment)}</div>`,
    e.plannedEnd && `<div><span class="text-slate-400">Expected to end:</span> ${when(e.plannedEnd)}</div>`,
    e.updated && `<div class="text-slate-400">Updated ${when(e.updated)}</div>`,
  ].filter(Boolean);
  return `<div class="text-xs text-slate-200 space-y-1" style="min-width:200px;max-width:280px">
    <div class="font-semibold" style="color:${style.color}">${style.label}${e.direction && e.direction !== 'Unknown' ? ` · ${escapeHtml(e.direction)}` : ''}</div>
    <div class="font-semibold text-white">${escapeHtml(roadName(e.road))} · ${e.distanceKm} km from Listowel</div>
    <div>${escapeHtml(e.description)}</div>
    ${rows.join('')}
    ${SOURCE}
  </div>`;
}

export function conditionPopupHtml(c: Ontario511Condition): string {
  const style = CONDITION_STYLE[conditionLevel(c)];
  return `<div class="text-xs text-slate-200 space-y-1" style="min-width:200px;max-width:280px">
    <div class="font-semibold text-white">${escapeHtml(roadName(c.road))}</div>
    <div class="text-slate-300">${escapeHtml(c.location)}</div>
    <div class="font-semibold" style="color:${style.color}">${escapeHtml(c.condition.join(', ') || style.label)}</div>
    ${c.visibility ? `<div><span class="text-slate-400">Visibility:</span> ${escapeHtml(c.visibility)}</div>` : ''}
    ${c.drifting ? `<div><span class="text-slate-400">Drifting snow:</span> ${escapeHtml(c.drifting)}</div>` : ''}
    ${c.updated ? `<div class="text-slate-400">Updated ${when(c.updated)}</div>` : ''}
    ${SOURCE}
  </div>`;
}

export function loadPopupHtml(l: Ontario511Load): string {
  return `<div class="text-xs text-slate-200 space-y-1" style="min-width:200px;max-width:280px">
    <div class="font-semibold text-violet-300">Seasonal load limit</div>
    <div class="font-semibold text-white">${escapeHtml(roadName(l.road))}</div>
    <div>${escapeHtml(l.route)}</div>
    <div><span class="text-slate-400">Status:</span> ${escapeHtml(l.status)}${l.since ? ` (since ${escapeHtml(l.since)})` : ''}</div>
    ${SOURCE}
  </div>`;
}
