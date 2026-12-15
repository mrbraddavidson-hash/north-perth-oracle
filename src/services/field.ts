// Field conditions for Listowel from Open-Meteo (model data, not a field measurement): the past 14 days and the
// next 7 by day, plus snow depth and soil temperature now. Used by the manure spreading check, the winter wheat
// and field card, and the hay and harvest drying days. All three read one shared request.

export interface FieldDay {
  date: string; // YYYY-MM-DD
  tMax: number;
  tMin: number;
  precipMm: number;
  rainMm: number;
  snowCm: number;
  precipProb: number | null; // highest hourly chance that day, %
  et0Mm: number | null; // reference evapotranspiration (drying power), mm/day
  rhMean: number | null; // %
  windMax: number | null; // km/h
}

export interface FieldConditions {
  past: FieldDay[]; // oldest first, ending yesterday
  next: FieldDay[]; // today first
  now: {
    time: string;
    snowDepthCm: number | null;
    soilTemp0: number | null; // °C at the surface
    soilTemp6: number | null; // °C at 6 cm
  };
  fetchedAt: string;
}

const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95' +
  '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum,precipitation_probability_max,et0_fao_evapotranspiration,relative_humidity_2m_mean,wind_speed_10m_max' +
  '&hourly=snow_depth,soil_temperature_0cm,soil_temperature_6cm' +
  '&past_days=14&forecast_days=7&timezone=America%2FToronto';

const TTL_MS = 15 * 60 * 1000;
let cache: { at: number; promise: Promise<FieldConditions | null> } | null = null;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

async function load(): Promise<FieldConditions | null> {
  try {
    const res = await fetch(URL);
    if (!res.ok) return null;
    const data = await res.json();
    const d = data?.daily;
    const h = data?.hourly;
    const time: string[] = d?.time ?? [];
    if (time.length < 15) return null;
    const days: FieldDay[] = time.map((date, i) => ({
      date,
      tMax: num(d.temperature_2m_max?.[i]) ?? 0,
      tMin: num(d.temperature_2m_min?.[i]) ?? 0,
      precipMm: num(d.precipitation_sum?.[i]) ?? 0,
      rainMm: num(d.rain_sum?.[i]) ?? 0,
      snowCm: num(d.snowfall_sum?.[i]) ?? 0,
      precipProb: num(d.precipitation_probability_max?.[i]),
      et0Mm: num(d.et0_fao_evapotranspiration?.[i]),
      rhMean: num(d.relative_humidity_2m_mean?.[i]),
      windMax: num(d.wind_speed_10m_max?.[i]),
    }));
    const today = time.length - 7; // past_days=14, then today and 6 more
    // The hourly value for the current hour (local time, as Open-Meteo returns it)
    const hTime: string[] = h?.time ?? [];
    const nowLocal = new Date().toLocaleString('sv-SE', { timeZone: 'America/Toronto' }).slice(0, 13).replace(' ', 'T');
    let hi = hTime.findIndex((t) => t.startsWith(nowLocal));
    if (hi < 0) hi = Math.max(0, hTime.length - 7 * 24);
    const snowM = num(h?.snow_depth?.[hi]);
    return {
      past: days.slice(0, today),
      next: days.slice(today),
      now: {
        time: hTime[hi] ?? '',
        snowDepthCm: snowM === null ? null : r1(snowM * 100),
        soilTemp0: num(h?.soil_temperature_0cm?.[hi]),
        soilTemp6: num(h?.soil_temperature_6cm?.[hi]),
      },
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function fetchFieldConditions(): Promise<FieldConditions | null> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const promise = load();
    cache = { at: Date.now(), promise };
    promise.then((v) => {
      if (v === null) cache = null; // try again next time
    });
  }
  return cache.promise;
}

export type Rating = 'good' | 'fair' | 'poor';

// ---------------------------------------------------------------------------------------------------------------
// Manure spreading check. Definitions follow Ontario's Nutrient Management regulation (O. Reg. 267/03): "frozen"
// is a 5 cm frozen layer in the top 15 cm of soil and "snow-covered" is an average of 5 cm of snow; its winter
// rules apply December 1 to March 31 and any other time the soil is frozen or snow-covered. Frozen ground here is
// a model estimate (soil temperature at 6 cm), not a field check.
// ---------------------------------------------------------------------------------------------------------------
export const WINTER_MANURE_URL = 'https://www.ontario.ca/page/winter-application-manure-and-other-agricultural-source-materials';

export interface ManureCheck {
  rating: Rating;
  headline: string;
  reasons: { tone: Rating; text: string }[];
  winterPeriod: boolean; // December 1 to March 31
  next48Mm: number;
}

export function assessManure(f: FieldConditions, today = new Date()): ManureCheck {
  const reasons: ManureCheck['reasons'] = [];
  const month = today.getMonth() + 1;
  const winterPeriod = month === 12 || month <= 3;
  const snow = f.now.snowDepthCm ?? 0;
  const soil6 = f.now.soilTemp6;
  const soil0 = f.now.soilTemp0;
  const next48 = f.next.slice(0, 2);
  const next48Mm = r1(next48.reduce((a, d) => a + d.precipMm, 0));
  const past3Mm = r1(f.past.slice(-3).reduce((a, d) => a + d.precipMm, 0));
  const warmAhead = Math.max(...next48.map((d) => d.tMax));

  if (snow >= 5) reasons.push({ tone: 'poor', text: `About ${Math.round(snow)} cm of snow on the ground: snow-covered under Ontario's rules.` });
  else if (snow >= 1) reasons.push({ tone: 'fair', text: `A little snow on the ground (about ${Math.round(snow)} cm).` });

  if (soil6 !== null && soil6 <= 0) reasons.push({ tone: 'poor', text: 'The ground is likely frozen (model estimate).' });
  else if (soil0 !== null && soil0 <= 0) reasons.push({ tone: 'fair', text: 'Frost at the surface; the ground below is likely not frozen.' });

  if (next48Mm >= 25) reasons.push({ tone: 'poor', text: `Heavy rain or snow on the way: about ${next48Mm} mm in the next 48 hours. High runoff risk.` });
  else if (next48Mm >= 10) reasons.push({ tone: 'fair', text: `About ${next48Mm} mm of rain or snow in the next 48 hours. Some runoff risk.` });

  if (snow >= 1 && warmAhead >= 3) reasons.push({ tone: 'poor', text: `Thaw coming (up to ${Math.round(warmAhead)}°): melting snow carries nutrients off fields.` });

  if (past3Mm >= 20) reasons.push({ tone: 'fair', text: `${past3Mm} mm in the past 3 days: soils may be saturated.` });

  const rating: Rating = reasons.some((r) => r.tone === 'poor') ? 'poor' : reasons.some((r) => r.tone === 'fair') ? 'fair' : 'good';
  const headline =
    rating === 'poor'
      ? 'Not a good time to spread manure'
      : rating === 'fair'
        ? 'Spread with care'
        : winterPeriod
          ? 'Ground open, no big rain coming'
          : 'Conditions look suitable';
  if (reasons.length === 0) reasons.push({ tone: 'good', text: `No snow, ground not frozen, and ${next48Mm} mm expected in the next 48 hours.` });
  return { rating, headline, reasons, winterPeriod, next48Mm };
}

// ---------------------------------------------------------------------------------------------------------------
// Winter wheat and field check. Rules of thumb from extension guidance, not a crop model: hardened winter wheat
// usually survives air temperatures down to about -18 °C without snow; 5 cm or more of snow insulates the crown;
// repeated freezing and thawing of bare, wet soil can heave plants out of the ground.
// ---------------------------------------------------------------------------------------------------------------
export interface WheatCheck {
  inSeason: boolean; // November to April
  rating: Rating; // good = low risk
  winterkill: { rating: Rating; text: string };
  heaving: { rating: Rating; text: string };
  coldestAhead: number;
  freezeThawPast14: number;
  freezeThawNext7: number;
}

// A real freeze and thaw, not just a light frost: down to -2° or colder and up to +2° or warmer the same day
const isFreezeThaw = (d: FieldDay) => d.tMax >= 2 && d.tMin <= -2;

export function assessWheat(f: FieldConditions, today = new Date()): WheatCheck {
  const month = today.getMonth() + 1;
  const inSeason = month >= 11 || month <= 4;
  const snow = f.now.snowDepthCm ?? 0;
  const coldestAhead = Math.round(Math.min(...f.next.map((d) => d.tMin)));
  const freezeThawPast14 = f.past.filter(isFreezeThaw).length;
  const freezeThawNext7 = f.next.filter(isFreezeThaw).length;
  const snowNote = snow >= 5 ? `${Math.round(snow)} cm of snow is protecting the crop` : snow >= 1 ? `only ${Math.round(snow)} cm of snow` : 'no snow cover';

  let winterkill: WheatCheck['winterkill'];
  if (coldestAhead <= -18 && snow < 5) winterkill = { rating: 'poor', text: `Down to ${coldestAhead}° this week with ${snowNote}: winterkill risk.` };
  else if (coldestAhead <= -12 && snow < 2) winterkill = { rating: 'fair', text: `Down to ${coldestAhead}° this week with ${snowNote}: watch late-planted or thin stands.` };
  else winterkill = { rating: 'good', text: `Coldest this week ${coldestAhead}°, ${snowNote}: low winterkill risk.` };

  let heaving: WheatCheck['heaving'];
  const cycles = freezeThawPast14 + freezeThawNext7;
  if (snow < 5 && freezeThawPast14 >= 6) heaving = { rating: 'poor', text: `${freezeThawPast14} freeze-thaw days in the past 2 weeks on bare ground: heaving likely. Check stands.` };
  else if (snow < 5 && cycles >= 3) heaving = { rating: 'fair', text: `${freezeThawPast14} freeze-thaw days in the past 2 weeks and ${freezeThawNext7} ahead: some heaving risk.` };
  else heaving = { rating: 'good', text: `${freezeThawPast14} freeze-thaw days in the past 2 weeks${snow >= 5 ? ', with snow cover' : ''}: low heaving risk.` };

  const rank: Rating[] = ['good', 'fair', 'poor'];
  const rating = rank[Math.max(rank.indexOf(winterkill.rating), rank.indexOf(heaving.rating))];
  return { inSeason, rating, winterkill, heaving, coldestAhead, freezeThawPast14, freezeThawNext7 };
}

// ---------------------------------------------------------------------------------------------------------------
// Hay and harvest drying days: each of the next 7 days rated for drying cut hay or field work, from the chance of
// rain, rain amount, humidity and drying power (reference evapotranspiration). A simple rule of thumb.
// ---------------------------------------------------------------------------------------------------------------
export interface DryingDay {
  date: string;
  rating: Rating;
  why: string;
}

export interface DryingOutlook {
  days: DryingDay[];
  bestStretch: { start: string; end: string; length: number } | null; // 3 or more good/fair days in a row
  inSeason: boolean; // May to October
}

export function dryingOutlook(f: FieldConditions, today = new Date()): DryingOutlook {
  const month = today.getMonth() + 1;
  const inSeason = month >= 5 && month <= 10;
  const days: DryingDay[] = f.next.map((d) => {
    const pop = d.precipProb ?? 0;
    const et0 = d.et0Mm ?? 0;
    const rh = d.rhMean ?? 100;
    if (d.tMax < 5) return { date: d.date, rating: 'poor', why: 'Too cold to dry' };
    if (pop >= 50 || d.precipMm >= 2) return { date: d.date, rating: 'poor', why: `Rain likely (${Math.round(pop)}%, ${r1(d.precipMm)} mm)` };
    if (pop <= 20 && d.precipMm < 0.5 && rh <= 70 && et0 >= 3) return { date: d.date, rating: 'good', why: `Dry, ${Math.round(rh)}% humidity, good drying` };
    const bits = [pop > 20 ? `${Math.round(pop)}% chance of rain` : '', rh > 70 ? `humid (${Math.round(rh)}%)` : '', et0 < 3 ? 'slow drying' : ''].filter(Boolean);
    const why = bits.join(', ');
    return { date: d.date, rating: 'fair', why: why ? why[0].toUpperCase() + why.slice(1) : 'Some drying' };
  });

  let bestStretch: DryingOutlook['bestStretch'] = null;
  let runStart = -1;
  for (let i = 0; i <= days.length; i++) {
    const ok = i < days.length && days[i].rating !== 'poor';
    if (ok && runStart < 0) runStart = i;
    if (!ok && runStart >= 0) {
      const length = i - runStart;
      if (length >= 3 && (!bestStretch || length > bestStretch.length)) bestStretch = { start: days[runStart].date, end: days[i - 1].date, length };
      runStart = -1;
    }
  }
  return { days, bestStretch, inSeason };
}

export const dayName = (date: string, i: number) =>
  i === 0 ? 'Today' : new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' }).replace('.', '');
