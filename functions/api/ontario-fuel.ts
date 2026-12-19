// Weekly retail pump prices (cents/litre, taxes included) from the Government of Ontario Open Data survey.
// Columns: 0=Date, 5=London, 15=Ontario Avg, 16=Southern Ontario Avg, 18=Fuel Type.
// Cached per isolate for 6 hours (Ontario updates the CSV weekly).

import { cachedHandler } from '../_lib/rss';

const CSV_URL = 'https://ontario.ca/v1/files/fuel-prices/fueltypesall.csv';

const TARGET_FUELS = [
  { key: 'regular', match: 'Regular Unleaded Gasoline', label: 'Regular Gas' },
  { key: 'diesel', match: 'Diesel', label: 'Diesel' },
  { key: 'propane', match: 'Auto Propane', label: 'Auto Propane' },
] as const;

interface FuelRow {
  date: string;
  london: number;
  southernAvg: number;
  ontarioAvg: number;
}

export const onRequestGet: PagesFunction = cachedHandler(6 * 60 * 60_000, 3600, async (signal) => {
  const res = await fetch(CSV_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (North Perth Farm)' },
    signal,
  });
  if (!res.ok) throw new Error(`Ontario fuel CSV HTTP ${res.status}`);
  const csv = await res.text();

  const latest = new Map<string, FuelRow[]>();
  for (const t of TARGET_FUELS) latest.set(t.match, []);

  for (const rawLine of csv.split(/\r?\n/)) {
    if (!rawLine || rawLine[0] < '0' || rawLine[0] > '9') continue;
    const cols = rawLine.split(',');
    const fuelType = cols[18]?.trim();
    if (!fuelType || !latest.has(fuelType)) continue;
    const date = cols[0]?.trim();
    const london = Number(cols[5]);
    const ontarioAvg = Number(cols[15]);
    const southernAvg = Number(cols[16]);
    if (!date || !Number.isFinite(london) || london <= 0) continue;

    const arr = latest.get(fuelType)!;
    arr.push({ date, london, southernAvg, ontarioAvg });
    if (arr.length > 2) arr.shift();
  }

  const fuels = TARGET_FUELS.map((t) => {
    const pair = latest.get(t.match) ?? [];
    const curr = pair[pair.length - 1] ?? null;
    const prev = pair.length >= 2 ? pair[pair.length - 2] : null;
    if (!curr) return null;
    return {
      key: t.key,
      label: t.label,
      date: curr.date,
      londonCentsPerL: Math.round(curr.london * 10) / 10,
      southernAvgCentsPerL: Math.round(curr.southernAvg * 10) / 10,
      weekChangeCents: prev ? Math.round((curr.london - prev.london) * 10) / 10 : null,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  if (fuels.length === 0) throw new Error('No fuel rows parsed');

  return {
    source: 'Government of Ontario Motor Fuel Survey',
    surveyDate: fuels[0].date,
    fuels,
  };
});
