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
export function getElmaLandfillStatus(now: Date = new Date()): { open: boolean; label: string; nextNote: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const mins = hour * 60 + minute;

  const openStart = 8 * 60 + 30; // 8:30 AM
  if (/^(Tue|Wed|Thu|Fri)/i.test(weekday)) {
    const closeEnd = 13 * 60; // 1:00 PM
    if (mins >= openStart && mins < closeEnd) {
      return { open: true, label: 'Open Now', nextNote: 'Open today until 1:00 PM' };
    }
    return { open: false, label: 'Closed', nextNote: 'Tue–Fri 8:30 AM – 1:00 PM' };
  }
  if (/^Sat/i.test(weekday)) {
    const closeEnd = 14 * 60; // 2:00 PM
    if (mins >= openStart && mins < closeEnd) {
      return { open: true, label: 'Open Now', nextNote: 'Open today until 2:00 PM' };
    }
    return { open: false, label: 'Closed', nextNote: 'Sat 8:30 AM – 2:00 PM' };
  }
  return { open: false, label: 'Closed Today', nextNote: 'Closed Sun & Mon (opens Tue 8:30 AM)' };
}
