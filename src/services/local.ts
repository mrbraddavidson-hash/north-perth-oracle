// Live hyper-local feeds for North Perth & Perth County:
// - Brussels Livestock weekly market report (/api/livestock-report)
// - Perth County & Listowel local news (/api/local-news)
// - Wholesale Diesel, Gas & Natural Gas benchmarks (/api/commodities)
// - Elma Landfill real-time open/closed status

export interface LivestockMarketReport {
  source: string;
  url: string;
  weekEnding: string | null;
  receipts: string | null;
  days: string[];
  checkedAt?: string;
}

export interface LocalNewsItem {
  source: string;
  title: string;
  link: string;
  date: string;
  summary: string;
}

export interface LocalNewsResponse {
  items: LocalNewsItem[];
  checkedAt?: string;
}

export interface OntarioRetailFuelItem {
  key: 'regular' | 'diesel' | 'propane';
  label: string;
  date: string;
  londonCentsPerL: number;
  southernAvgCentsPerL: number;
  weekChangeCents: number | null;
}

export interface OntarioRetailFuelReport {
  source: string;
  surveyDate: string;
  fuels: OntarioRetailFuelItem[];
  checkedAt?: string;
}

export async function fetchOntarioRetailFuel(): Promise<OntarioRetailFuelReport | null> {
  try {
    const res = await fetch('/api/ontario-fuel');
    if (!res.ok) return null;
    const data = await res.json();
    return data && Array.isArray(data.fuels) ? data : null;
  } catch {
    return null;
  }
}

export interface FuelBenchmark {
  symbol: string;
  label: string;
  sublabel: string;
  usdPrice: number;
  usdUnit: string;
  cadPerLitre: number | null; // null for Natural Gas (quoted per MMBtu)
  changePercent: number;
}

export async function fetchBrusselsLivestockReport(): Promise<LivestockMarketReport | null> {
  try {
    const res = await fetch('/api/livestock-report');
    if (!res.ok) return null;
    const data = await res.json();
    return data && Array.isArray(data.days) ? data : null;
  } catch {
    return null;
  }
}

export async function fetchLocalNews(): Promise<LocalNewsResponse | null> {
  try {
    const res = await fetch('/api/local-news');
    if (!res.ok) return null;
    const data = await res.json();
    return data && Array.isArray(data.items) ? data : null;
  } catch {
    return null;
  }
}

export interface LocalSportsItem {
  title: string;
  link: string;
  date: string;
  isCyclones: boolean;
  summary: string;
}

export interface LocalSportsResponse {
  items: LocalSportsItem[];
  checkedAt?: string;
}

export async function fetchLocalSports(): Promise<LocalSportsResponse | null> {
  try {
    const res = await fetch('/api/local-sports');
    if (!res.ok) return null;
    const data = await res.json();
    return data && Array.isArray(data.items) ? data : null;
  } catch {
    return null;
  }
}

export interface PortalLink {
  title: string;
  url: string;
  kind: 'pdf' | 'page';
}

export interface NorthPerthPortalData {
  source: string;
  farmLeases: { pageUrl: string; items: PortalLink[] };
  equipmentSales: { pageUrl: string; auctionUrl: string };
  taxSales: { pageUrl: string; items: PortalLink[] };
  careers: { pageUrl: string; portalUrl: string; pdfs: PortalLink[] };
  construction: { pageUrl: string; items: PortalLink[] };
  newsletters: { pageUrl: string; items: PortalLink[] };
  council: { calendarUrl: string; youtubeUrl: string };
  checkedAt?: string;
}

export async function fetchNorthPerthPortal(): Promise<NorthPerthPortalData | null> {
  try {
    const res = await fetch('/api/northperth-portal');
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.farmLeases && data.construction ? data : null;
  } catch {
    return null;
  }
}

export type NorthPerthGarbageZoneId = 'listowel-n' | 'listowel-s' | 'elma' | 'wallace';

export interface GarbageZone {
  id: NorthPerthGarbageZoneId;
  label: string;
  areas: string;
  dayOfWeek: number; // 1 = Monday, 3 = Wednesday
  dayName: string;
}

export const NORTH_PERTH_GARBAGE_ZONES: GarbageZone[] = [
  {
    id: 'listowel-n',
    label: 'Listowel NE / NW',
    areas: 'North of Main St (Hwy 86)',
    dayOfWeek: 1,
    dayName: 'Monday',
  },
  {
    id: 'listowel-s',
    label: 'Listowel SE / SW',
    areas: 'South of Main St (Hwy 86)',
    dayOfWeek: 3,
    dayName: 'Wednesday',
  },
  {
    id: 'elma',
    label: 'Atwood / Monkton / Elma',
    areas: 'Atwood, Monkton, Trowbridge, Britton, Donegal, Newry',
    dayOfWeek: 1,
    dayName: 'Monday',
  },
  {
    id: 'wallace',
    label: 'Gowanstown / Kurtzville / Wallace',
    areas: 'Gowanstown, Kurtzville, Molesworth, Wallace rural',
    dayOfWeek: 1,
    dayName: 'Monday',
  },
];

export function getNextGarbagePickup(zone: GarbageZone, now: Date = new Date()): {
  dateLabel: string;
  countdown: string;
  isTodayBefore7: boolean;
} {
  const torontoNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Toronto' }));
  const currDay = torontoNow.getDay();
  const currHour = torontoNow.getHours();

  let delta = (zone.dayOfWeek - currDay + 7) % 7;
  const isTodayBefore7 = delta === 0 && currHour < 7;
  if (delta === 0 && currHour >= 7) {
    delta = 7;
  }

  const next = new Date(torontoNow);
  next.setDate(torontoNow.getDate() + delta);

  const dateLabel = next.toLocaleDateString('en-CA', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const countdown =
    delta === 0
      ? 'Today — bins out by 7:00 AM'
      : delta === 1
      ? 'Tomorrow — set bins out tonight'
      : `In ${delta} days`;

  return { dateLabel, countdown, isTodayBefore7 };
}

const US_GALLON_TO_LITRES = 3.78541;

const FUEL_SPECS = [
  { symbol: 'HO=F', label: 'ULSD Diesel (Wholesale)', sublabel: 'NY Harbor benchmark', perGallon: true },
  { symbol: 'RB=F', label: 'Gasoline (Wholesale)', sublabel: 'RBOB benchmark', perGallon: true },
  { symbol: 'NG=F', label: 'Natural Gas (Fertilizer)', sublabel: 'Henry Hub • N/urea driver', perGallon: false },
];

export async function fetchFuelBenchmarks(usdCadRate: number | null): Promise<FuelBenchmark[]> {
  const results = await Promise.allSettled(
    FUEL_SPECS.map(async (spec): Promise<FuelBenchmark | null> => {
      const res = await fetch(
        `/api/commodities/v8/finance/chart/${encodeURIComponent(spec.symbol)}?interval=1d&range=5d`
      );
      if (!res.ok) return null;
      const json = await res.json();
      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number') return null;

      const usdPrice = meta.regularMarketPrice;
      const prev = meta.chartPreviousClose ?? meta.previousClose ?? usdPrice;
      const changePercent = prev > 0 ? ((usdPrice - prev) / prev) * 100 : 0;
      const cadPerLitre =
        spec.perGallon && usdCadRate !== null
          ? Math.round(((usdPrice * usdCadRate) / US_GALLON_TO_LITRES) * 1000) / 1000
          : null;

      return {
        symbol: spec.symbol,
        label: spec.label,
        sublabel: spec.sublabel,
        usdPrice: Math.round(usdPrice * 100) / 100,
        usdUnit: spec.perGallon ? 'USD/gal' : 'USD/MMBtu',
        cadPerLitre,
        changePercent: Math.round(changePercent * 100) / 100,
      };
    })
  );

  return results
    .filter((r): r is PromiseFulfilledResult<FuelBenchmark | null> => r.status === 'fulfilled' && r.value !== null)
    .map((r) => r.value as FuelBenchmark);
}

// Verified North Perth Elma Landfill hours (7080 Road 166, Atwood, ON):
// Tue–Fri 8:30 AM – 1:00 PM (closed Tue after a holiday Mon), Sat 8:30 AM – 2:00 PM, Sun & Mon closed.
function formatCountdown(minsAway: number): string {
  const m = Math.max(1, Math.round(minsAway));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function getElmaLandfillStatus(now: Date = new Date()): { open: boolean; label: string; nextNote: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now);

  const weekday = (parts.find((p) => p.type === 'weekday')?.value ?? '').slice(0, 3);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const mins = hour * 60 + minute;

  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = dayMap[weekday] ?? now.getDay();
  const openStart = 8 * 60 + 30; // 8:30 AM

  const closeForDay = (d: number): number | null => {
    if (d >= 2 && d <= 5) return 13 * 60; // Tue–Fri 1:00 PM
    if (d === 6) return 14 * 60; // Sat 2:00 PM
    return null; // Sun & Mon closed
  };

  const todayClose = closeForDay(dow);
  if (todayClose !== null && mins >= openStart && mins < todayClose) {
    const left = todayClose - mins;
    const closeLabel = dow === 6 ? '2:00 PM' : '1:00 PM';
    return {
      open: true,
      label: `Open · closes in ${formatCountdown(left)}`,
      nextNote: `Open today until ${closeLabel}`,
    };
  }

  // Find next opening time (Tue–Sat at 8:30 AM)
  let minsUntilOpen = 0;
  for (let offset = 0; offset <= 7; offset++) {
    const checkDay = (dow + offset) % 7;
    if (closeForDay(checkDay) === null) continue;
    if (offset === 0 && mins < openStart) {
      minsUntilOpen = openStart - mins;
      break;
    }
    if (offset > 0) {
      minsUntilOpen = offset * 1440 + (openStart - mins);
      break;
    }
  }

  const nextNote =
    dow >= 2 && dow <= 5
      ? 'Tue–Fri 8:30 AM – 1:00 PM'
      : dow === 6
      ? 'Sat 8:30 AM – 2:00 PM'
      : 'Closed Sun & Mon (opens Tue 8:30 AM)';

  return {
    open: false,
    label: `Opens in ${formatCountdown(minsUntilOpen)}`,
    nextNote,
  };
}
