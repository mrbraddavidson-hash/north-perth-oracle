// Live Agricultural, Soil Physics & Commodity Intelligence for North Perth & Perth County

export interface SprayCondition {
  deltaTCelsius: number;
  status: 'OPTIMAL' | 'MARGINAL_LOW' | 'CAUTION_HIGH' | 'UNSUITABLE_EVAPORATION' | 'DRIFT_RISK' | 'INVERSION_RISK';
  recommendation: string;
  windSpeedKmh: number;
  humidityPercent: number;
}

export interface SoilTelemetry {
  timestamp: string;
  soilTemp0cm: number;
  soilTemp6cm: number;
  soilTemp18cm: number;
  soilMoisture0to1cm: number; // percentage %
  soilMoisture1to3cm: number; // percentage %
  soilMoisture3to9cm: number; // percentage %
  soilMoisture9to27cm?: number; // percentage %
  soilMoisture27to81cm?: number; // percentage %
  vpdKpa: number;
  et0Mm: number | null;
}

export interface CommodityFuture {
  symbol: string;
  name: string;
  contract: string;
  unit: string;
  price: number;
  changePercent: number;
  changeValue: number;
  exchange: string;
  /** When this price traded (Yahoo regularMarketTime), ISO. Futures quotes are delayed about 10 minutes. */
  marketTime: string | null;
}

// 1. Calculate agronomic Delta-T and Spray Window based on temperature, humidity, and wind
export function calculateSprayWindow(tempC: number, rhPercent: number, windKmh: number): SprayCondition {
  const T = tempC;
  const RH = Math.max(1, Math.min(100, rhPercent));

  // Stull's equation approximation for Wet-Bulb Temperature
  const tw =
    T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) +
    Math.atan(T + RH) -
    Math.atan(RH - 1.676331) +
    0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) -
    4.686035;

  const deltaT = Math.max(0, Math.round((T - tw) * 10) / 10);

  if (windKmh > 22) {
    return {
      deltaTCelsius: deltaT,
      status: 'DRIFT_RISK',
      recommendation: `High wind drift risk (${windKmh} km/h). Postpone droplet application until wind subsides below 18 km/h.`,
      windSpeedKmh: windKmh,
      humidityPercent: rhPercent,
    };
  }

  if (windKmh < 4) {
    return {
      deltaTCelsius: deltaT,
      status: 'INVERSION_RISK',
      recommendation: 'Calm air indicates potential surface temperature inversion. Avoid fine droplet application.',
      windSpeedKmh: windKmh,
      humidityPercent: rhPercent,
    };
  }

  if (deltaT >= 2 && deltaT <= 8) {
    return {
      deltaTCelsius: deltaT,
      status: 'OPTIMAL',
      recommendation: `Optimal agronomic spray window (Delta-T: ${deltaT}°C). Droplet survival and target deposition are balanced.`,
      windSpeedKmh: windKmh,
      humidityPercent: rhPercent,
    };
  }

  if (deltaT > 8 && deltaT <= 10) {
    return {
      deltaTCelsius: deltaT,
      status: 'CAUTION_HIGH',
      recommendation: `Caution: High evaporation rate (Delta-T: ${deltaT}°C). Use coarse/very coarse nozzles and anti-drift adjuvants.`,
      windSpeedKmh: windKmh,
      humidityPercent: rhPercent,
    };
  }

  if (deltaT > 10) {
    return {
      deltaTCelsius: deltaT,
      status: 'UNSUITABLE_EVAPORATION',
      recommendation: `Unsuitable: Extreme droplet evaporation (Delta-T: ${deltaT}°C). Significant active ingredient loss expected.`,
      windSpeedKmh: windKmh,
      humidityPercent: rhPercent,
    };
  }

  return {
    deltaTCelsius: deltaT,
    status: 'MARGINAL_LOW',
    recommendation: `Marginal: Low Delta-T (${deltaT}°C). High relative humidity may cause droplet run-off or slow absorption.`,
    windSpeedKmh: windKmh,
    humidityPercent: rhPercent,
  };
}

// 2. Fetch live agrometeorological soil physics & evapotranspiration from Open-Meteo
export async function fetchLiveSoilTelemetry(): Promise<SoilTelemetry | null> {
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95&current=soil_temperature_0cm,soil_temperature_6cm,soil_temperature_18cm,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm,vapour_pressure_deficit&daily=et0_fao_evapotranspiration&forecast_days=1&timezone=America%2FToronto';
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const c = data.current;
    // Today's reference evapotranspiration total (mm/day)
    const et0: number | null = data.daily?.et0_fao_evapotranspiration?.[0] ?? null;

    return {
      timestamp: c.time,
      soilTemp0cm: Math.round(c.soil_temperature_0cm * 10) / 10,
      soilTemp6cm: Math.round(c.soil_temperature_6cm * 10) / 10,
      soilTemp18cm: Math.round(c.soil_temperature_18cm * 10) / 10,
      soilMoisture0to1cm: Math.round(c.soil_moisture_0_to_1cm * 1000) / 10, // % volumetric
      soilMoisture1to3cm: Math.round(c.soil_moisture_1_to_3cm * 1000) / 10,
      soilMoisture3to9cm: Math.round(c.soil_moisture_3_to_9cm * 1000) / 10,
      soilMoisture9to27cm:
        typeof c.soil_moisture_9_to_27cm === 'number'
          ? Math.round(c.soil_moisture_9_to_27cm * 1000) / 10
          : undefined,
      soilMoisture27to81cm:
        typeof c.soil_moisture_27_to_81cm === 'number'
          ? Math.round(c.soil_moisture_27_to_81cm * 1000) / 10
          : undefined,
      vpdKpa: Math.round(c.vapour_pressure_deficit * 100) / 100,
      et0Mm: et0 === null ? null : Math.round(et0 * 100) / 100,
    };
  } catch (err) {
    console.warn('Soil telemetry unavailable:', err);
    return null;
  }
}

// 3. Fetch live CBOT / CME Agricultural Commodity Futures
const COMMODITY_SYMBOLS = [
  { symbol: 'ZC=F', name: 'Corn (CBOT)', unit: '$/bu', divisor: 100 },
  { symbol: 'ZS=F', name: 'Soybeans (CBOT)', unit: '$/bu', divisor: 100 },
  { symbol: 'ZW=F', name: 'SRW Wheat (CBOT)', unit: '$/bu', divisor: 100 },
  { symbol: 'KE=F', name: 'HRW Wheat (KCBT)', unit: '$/bu', divisor: 100 },
  { symbol: 'ZO=F', name: 'Oats (CBOT)', unit: '$/bu', divisor: 100 },
  { symbol: 'ZM=F', name: 'Soybean Meal (CBOT)', unit: '$/ton', divisor: 1 },
  { symbol: 'ZL=F', name: 'Soybean Oil (CBOT)', unit: '¢/lb', divisor: 1 },
  { symbol: 'LE=F', name: 'Live Cattle (CME)', unit: '¢/lb', divisor: 1 },
  { symbol: 'GF=F', name: 'Feeder Cattle (CME)', unit: '¢/lb', divisor: 1 },
  { symbol: 'HE=F', name: 'Lean Hogs (CME)', unit: '¢/lb', divisor: 1 },
  { symbol: 'DC=F', name: 'Class III Milk (CME)', unit: '$/cwt', divisor: 1 },
];

export async function fetchLiveCommodities(): Promise<CommodityFuture[]> {
  try {
    const promises = COMMODITY_SYMBOLS.map(async (c) => {
      try {
        const url = `/api/commodities/v8/finance/chart/${encodeURIComponent(c.symbol)}?interval=1d&range=5d`;
        const res = await fetch(url);
        if (!res.ok) return null;
        const json = await res.json();
        const meta = json?.chart?.result?.[0]?.meta;
        if (!meta) return null;

        const rawPrice = meta.regularMarketPrice ?? 0;
        const normalizedPrice = Math.round((rawPrice / c.divisor) * 100) / 100;
        const changePct = meta.regularMarketChangePercent ?? 0;
        const changeVal = meta.fulldayChange ? Math.round((meta.fulldayChange / c.divisor) * 100) / 100 : 0;

        return {
          symbol: c.symbol,
          name: c.name,
          // "Corn Futures,Mar-2027" -> "Mar 2027" (the front-month contract Yahoo quotes)
          // Yahoo sometimes truncates the year ("…,Mar-2"); then show the month only rather than guess the year
          contract: (/,\s*([A-Za-z]{3})-(\d{4})?/.exec(meta.shortName || '') ?? []).slice(1).filter(Boolean).join(' '),
          unit: c.unit,
          price: normalizedPrice,
          changePercent: Math.round(changePct * 100) / 100,
          changeValue: changeVal,
          exchange: meta.exchangeName || 'CBOT',
          marketTime: typeof meta.regularMarketTime === 'number' ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
        };
      } catch {
        return null;
      }
    });

    const results = await Promise.allSettled(promises);
    return results
      .filter((r): r is PromiseFulfilledResult<CommodityFuture | null> => r.status === 'fulfilled' && r.value !== null)
      .map((r) => r.value as CommodityFuture);
  } catch (err) {
    console.warn('Live commodities feed error:', err);
    return [];
  }
}

// 4. Open-air fire ban status, from North Perth's own ban/lift notices (via /api/burn-status)
export interface BurnBanStatus {
  // BAN: the newest notice declares a ban. NO_BAN: the newest notice lifts one. NO_NOTICE: none found.
  status: 'BAN' | 'NO_BAN' | 'NO_NOTICE';
  notice: { title: string; link: string; date: string } | null;
  checkedAt: string;
}

export const NORTH_PERTH_BURN_PERMITS_URL =
  'https://www.northperth.ca/municipal-government/applications-licences-and-permits/burn-permits/';
export const NORTH_PERTH_FIRE_PHONE = '519-291-2950';

export async function fetchBurnBanStatus(): Promise<BurnBanStatus | null> {
  try {
    const res = await fetch('/api/burn-status');
    if (!res.ok) return null;
    const data = await res.json();
    return data?.status ? (data as BurnBanStatus) : null;
  } catch {
    return null;
  }
}

// 5. Ontario Crop Heat Units (CHU) & Growing Degree Days (GDD)
export interface ChuRecord {
  date: string;
  tmax: number;
  tmin: number;
  dailyChu: number;
  dailyGdd10: number;
  dailyGdd5: number;
}

export interface ChuSeasonSummary {
  plantingDate: string;
  accumulatedChu: number;
  accumulatedGdd10: number;
  accumulatedGdd5: number;
  targetBenchmarkChu: number; // 2850 CHU (Perth County standard)
  percentMaturity: number;
  cropPhase: string;
  phaseDescription: string;
  projectedMaturityDate: string | null;
  forecast7DayChu: number;
  dailyHistory: ChuRecord[];
}

export function calculateDailyChu(tmax: number, tmin: number): number {
  const ymax = tmax > 10.0 ? 3.33 * (tmax - 10.0) - 0.084 * Math.pow(tmax - 10.0, 2) : 0;
  const ymin = tmin > 4.4 ? 1.8 * (tmin - 4.4) : 0;
  return Math.max(0, Math.round(((ymax + ymin) / 2) * 10) / 10);
}

export function calculateDailyGdd(tmax: number, tmin: number, baseTemp: number): number {
  const avg = (tmax + tmin) / 2;
  return Math.max(0, Math.round((avg - baseTemp) * 10) / 10);
}

export async function fetchLiveChuData(plantingDateStr?: string): Promise<ChuSeasonSummary | null> {
  try {
    const today = new Date();
    const currentYear = today.getFullYear();
    // Default to May 1 of current year if plantingDateStr isn't set
    const pDate = plantingDateStr || `${currentYear}-05-01`;
    const todayStr = today.toISOString().split('T')[0];

    // 1. Fetch historical archive up to today
    const archiveUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=43.73&longitude=-80.95&start_date=${pDate}&end_date=${todayStr}&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FToronto`;
    const archiveRes = await fetch(archiveUrl);
    if (!archiveRes.ok) return null;
    const archiveData = await archiveRes.json();

    const times: string[] = archiveData.daily?.time ?? [];
    const tmaxs: number[] = archiveData.daily?.temperature_2m_max ?? [];
    const tmins: number[] = archiveData.daily?.temperature_2m_min ?? [];

    let totalChu = 0;
    let totalGdd10 = 0;
    let totalGdd5 = 0;
    const records: ChuRecord[] = [];

    for (let i = 0; i < times.length; i++) {
      const tmax = tmaxs[i] ?? 0;
      const tmin = tmins[i] ?? 0;
      const dChu = calculateDailyChu(tmax, tmin);
      const dGdd10 = calculateDailyGdd(tmax, tmin, 10);
      const dGdd5 = calculateDailyGdd(tmax, tmin, 5);

      totalChu += dChu;
      totalGdd10 += dGdd10;
      totalGdd5 += dGdd5;

      records.push({
        date: times[i],
        tmax,
        tmin,
        dailyChu: dChu,
        dailyGdd10: dGdd10,
        dailyGdd5: dGdd5,
      });
    }

    // 2. Fetch 7-day forecast to project CHU additions
    let forecastChu = 0;
    try {
      const fUrl = `https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95&daily=temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=America%2FToronto`;
      const fRes = await fetch(fUrl);
      if (fRes.ok) {
        const fData = await fRes.json();
        const fTmax: number[] = fData.daily?.temperature_2m_max ?? [];
        const fTmin: number[] = fData.daily?.temperature_2m_min ?? [];
        for (let j = 0; j < fTmax.length; j++) {
          forecastChu += calculateDailyChu(fTmax[j] ?? 0, fTmin[j] ?? 0);
        }
      }
    } catch {
      forecastChu = 0;
    }

    const roundedChu = Math.round(totalChu);
    const benchmark = 2850; // Standard Perth County full-season corn target
    const percentMaturity = Math.min(100, Math.round((roundedChu / benchmark) * 100));

    let cropPhase = 'VEGETATIVE';
    let phaseDescription = 'Emergence to early leaf staging.';
    if (roundedChu >= 2850) {
      cropPhase = 'R6 / BLACK LAYER (MATURE)';
      phaseDescription = 'Grain is physiologically mature. Drydown in field underway (<20% moisture target).';
    } else if (roundedChu >= 2500) {
      cropPhase = 'R5 DENT STAGE';
      phaseDescription = 'Kernels dented; starch line advancing towards kernel base. Rapid drydown approaching.';
    } else if (roundedChu >= 2100) {
      cropPhase = 'R4 DOUGH STAGE';
      phaseDescription = 'Kernels thickening with milky starch turning pasty dough.';
    } else if (roundedChu >= 1600) {
      cropPhase = 'R2-R3 BLISTER / MILK';
      phaseDescription = 'Kernel fill and ear elongation in progress.';
    } else if (roundedChu >= 1300) {
      cropPhase = 'VT / R1 SILKING & TASSEL';
      phaseDescription = 'Critical pollination window. Peak moisture demand.';
    } else if (roundedChu >= 800) {
      cropPhase = 'V8-V12 RAPID VEGETATIVE';
      phaseDescription = 'Rapid stalk elongation and ear shoot determination.';
    }

    return {
      plantingDate: pDate,
      accumulatedChu: roundedChu,
      accumulatedGdd10: Math.round(totalGdd10),
      accumulatedGdd5: Math.round(totalGdd5),
      targetBenchmarkChu: benchmark,
      percentMaturity,
      cropPhase,
      phaseDescription,
      projectedMaturityDate: roundedChu >= benchmark ? 'REACHED' : `${benchmark - roundedChu} CHU to go`,
      forecast7DayChu: Math.round(forecastChu),
      dailyHistory: records.slice(-14), // Last 14 days for sparkline/display
    };
  } catch (err) {
    console.warn('CHU calculation error:', err);
    return null;
  }
}

// 6. Live USD/CAD exchange rate (Yahoo Finance via /api/commodities); null when unavailable
export interface FxRate {
  rate: number;
  /** When the rate was quoted, ISO */
  marketTime: string | null;
}

export async function fetchLiveUsdCadRate(): Promise<FxRate | null> {
  try {
    const url = `/api/commodities/v8/finance/chart/CAD=X?interval=1d&range=1d`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const rate = meta?.regularMarketPrice;
    if (typeof rate !== 'number' || rate <= 0) return null;
    const t = meta.regularMarketTime;
    return { rate: Math.round(rate * 10000) / 10000, marketTime: typeof t === 'number' ? new Date(t * 1000).toISOString() : null };
  } catch {
    return null;
  }
}

// Elevator basis is entered by the user from their own elevator's posted bids (it differs by elevator, crop and
// delivery month, and no public feed provides it). Saved per crop in this browser.
export type GrainCrop = 'corn' | 'soy' | 'wheat';
const BASIS_KEY = (crop: GrainCrop) => `np-basis-${crop}`;

export function loadSavedBasis(crop: GrainCrop): number | null {
  try {
    const v = localStorage.getItem(BASIS_KEY(crop));
    const n = v === null || v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function saveBasis(crop: GrainCrop, basis: number | null) {
  try {
    if (basis === null) localStorage.removeItem(BASIS_KEY(crop));
    else localStorage.setItem(BASIS_KEY(crop), String(basis));
  } catch {
    // storage unavailable: the value just isn't remembered
  }
}

export function calculateCashGrain(
  cbotPriceUsd: number,
  basisCad: number,
  usdCadRate: number,
  bushelsPerTonne: number
) {
  // Ontario Cash ($/bu CAD) = (CBOT_USD * USDCAD) + Basis_CAD
  const cashCadPerBu = Math.max(0, Math.round(((cbotPriceUsd * usdCadRate) + basisCad) * 100) / 100);
  const cashCadPerTonne = Math.round(cashCadPerBu * bushelsPerTonne * 100) / 100;
  return {
    cashCadPerBu,
    cashCadPerTonne,
  };
}

// 7. Dairy & Livestock Heat Stress Index (THI - National Research Council standard)
export interface LivestockStressTelemetry {
  thi: number;
  level: 'COMFORT' | 'MILD_STRESS' | 'MODERATE_STRESS' | 'SEVERE_STRESS';
  label: string;
  milkYieldImpact: string;
  barnVentilationAdvice: string;
}

export function calculateDairyHeatStress(tempC: number, rhPercent: number): LivestockStressTelemetry {
  const T = tempC;
  const RH = Math.max(1, Math.min(100, rhPercent));
  // Standard THI formula for dairy cattle
  const thi = Math.round(
    ((1.8 * T + 32) - (0.55 - 0.0055 * RH) * (1.8 * T - 26)) * 10
  ) / 10;

  if (thi < 68) {
    return {
      thi,
      level: 'COMFORT',
      label: 'Thermal Comfort Zone',
      milkYieldImpact: 'Normal dry matter intake (DMI) and peak milk yield.',
      barnVentilationAdvice: 'Standard ambient ventilation. Minimal fan/misting requirement.',
    };
  } else if (thi < 72) {
    return {
      thi,
      level: 'MILD_STRESS',
      label: 'Mild Heat Stress',
      milkYieldImpact: 'Expected -1.0 to -2.0 kg/day milk loss per cow; slight DMI reduction.',
      barnVentilationAdvice: 'Activate barn circulation fans (air speed > 2 m/s over free stalls).',
    };
  } else if (thi < 79) {
    return {
      thi,
      level: 'MODERATE_STRESS',
      label: 'Moderate Heat Stress',
      milkYieldImpact: 'Expected -2.5 to -4.0 kg/day milk drop; increased respiratory rate (>75 bpm).',
      barnVentilationAdvice: 'Run maximum ventilation + soaking/misting cycles at feed bunk every 5-10 min.',
    };
  } else {
    return {
      thi,
      level: 'SEVERE_STRESS',
      label: 'Severe Heat Stress / Danger',
      milkYieldImpact: 'Severe drop >5.0 kg/day; reproductive depression; acute risk of heat exhaustion.',
      barnVentilationAdvice: 'Continuous soaking, emergency tunnel ventilation, electrolyte hydration in water troughs.',
    };
  }
}

// 8. North Perth & Regional Agricultural Infrastructure Points of Interest
export interface AgriHubLocation {
  id: string;
  name: string;
  category: 'ELEVATOR' | 'FEED_MILL' | 'LIVESTOCK_AUCTION' | 'AG_FERTILIZER';
  town: string;
  address: string; // from public business listings; call ahead to confirm
  phone?: string;
  hours?: string;
  lat: number;
  lng: number;
  approximatePin: boolean; // true when the pin is placed on the road, not the exact property
  description: string;
}

// Businesses confirmed from public listings. Hours and services change seasonally: call ahead to confirm.
export const NORTH_PERTH_AGRI_HUBS: AgriHubLocation[] = [
  {
    id: 'listowel-livestock',
    name: 'Listowel Livestock Ltd.',
    category: 'LIVESTOCK_AUCTION',
    town: 'Listowel',
    address: '5883 Line 87, RR 3, Listowel, ON N4W 3G8',
    phone: '519-291-2200',
    hours: 'Regular sales Tuesdays at 1:00 PM',
    lat: 43.7303,
    lng: -80.8817,
    approximatePin: true,
    description: 'Livestock auction barn (also associated locally with Listowel Farm Supply).',
  },
  {
    id: 'hensall-line88',
    name: "Hensall Co-op (Boyd's Elevators)",
    category: 'ELEVATOR',
    town: 'Gowanstown / Kurtzville',
    address: '6663 Perth Line 88, Gowanstown, ON N0G 1Y0',
    phone: '519-291-2220',
    hours: 'Mon–Fri 8:00 AM – 5:00 PM',
    lat: 43.7612,
    lng: -80.8889,
    approximatePin: true,
    description: 'Hensall District Co-operative grain elevator, crop services, agronomy, and inputs.',
  },
  {
    id: 'snobelen-listowel',
    name: 'Snobelen Farms / Berlett Farms',
    category: 'ELEVATOR',
    town: 'Listowel',
    address: '5711 Line 87, Listowel, ON N4W 3G8',
    phone: '519-291-7609',
    hours: 'Call ahead for seasonal receiving hours',
    lat: 43.7308,
    lng: -80.8925,
    approximatePin: true,
    description: 'North Perth grain elevator and receiving location.',
  },
  {
    id: 'new-life-mills-listowel',
    name: 'New Life Mills (Listowel Mill)',
    category: 'FEED_MILL',
    town: 'Listowel',
    address: '6065 Line 84, RR 2, Listowel, ON N4W 0L3',
    phone: '1-888-844-3880',
    hours: 'Mon–Fri (call to confirm gate hours)',
    lat: 43.7408,
    lng: -81.0269,
    approximatePin: true,
    description: 'Livestock feed mill serving Perth County dairy, beef, swine, and poultry farms.',
  },
  {
    id: 'nieuwland-feed',
    name: 'Nieuwland Feed & Supply Ltd.',
    category: 'FEED_MILL',
    town: 'Listowel',
    address: '5595 Line 81, Listowel, ON N4W 1Y2',
    phone: '519-291-5795',
    hours: 'Mon–Fri business hours',
    lat: 43.6945,
    lng: -80.9355,
    approximatePin: true,
    description: 'Feed mill and animal nutrition supplier in North Perth.',
  },
  {
    id: 'fs-partners-monkton',
    name: 'FS Partners / Great Lakes Grain',
    category: 'AG_FERTILIZER',
    town: 'Monkton',
    address: '190 Mill St, Monkton, ON N0K 1P0',
    phone: '519-348-9043',
    hours: 'Mon–Fri (extended harvest hours)',
    lat: 43.5905,
    lng: -81.0806,
    approximatePin: false,
    description: 'Grain elevator, GROWMARK agronomy retailer, fertilizer, and crop inputs.',
  },
  {
    id: 'wallenstein-monkton',
    name: 'Wallenstein Feed & Supply (Monkton)',
    category: 'FEED_MILL',
    town: 'Monkton',
    address: '132 Maddison St W, Monkton, ON N0K 1P0',
    phone: '519-347-4222',
    hours: 'Mon–Fri 7:30 AM – 5:00 PM',
    lat: 43.5882,
    lng: -81.0885,
    approximatePin: true,
    description: 'Monkton premix and livestock feed facility in North Perth.',
  },
  {
    id: 'wallenstein-feed',
    name: 'Wallenstein Feed & Supply (HQ)',
    category: 'FEED_MILL',
    town: 'Wallenstein',
    address: '7307 Wellington Rd 86, Wallenstein, ON',
    phone: '519-669-5143',
    hours: 'Mon–Fri business hours',
    lat: 43.5999,
    lng: -80.6349,
    approximatePin: true,
    description: 'Head office and livestock feed manufacturer (regional hub).',
  },
  {
    id: 'snobelen-lucknow',
    name: 'Snobelen Farms (HQ)',
    category: 'ELEVATOR',
    town: 'Lucknow',
    address: '323 Havelock St, Lucknow, ON N0G 2H0',
    phone: '519-528-2092',
    hours: 'Mon–Fri (call for harvest scaling hours)',
    lat: 43.9556,
    lng: -81.5155,
    approximatePin: false,
    description: 'Grain buyer and seed company head office (Toll-free 1-800-582-5669).',
  },
];

// 9. AAFC Canadian Drought Monitor: end date of the latest monthly map (what the map layer shows by default)
export async function fetchDroughtMapDate(): Promise<Date | null> {
  try {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: 'dateEnd',
      orderByFields: 'dateEnd DESC',
      resultRecordCount: '1',
      returnGeometry: 'false',
      f: 'json',
    });
    const res = await fetch(
      `https://agriculture.canada.ca/imagery-images/rest/services/canadian_drought_monitor/ImageServer/query?${params}`
    );
    if (!res.ok) return null;
    const ms = (await res.json())?.features?.[0]?.attributes?.dateEnd;
    return typeof ms === 'number' ? new Date(ms) : null;
  } catch {
    return null;
  }
}

// 10. Rainfall totals for Listowel from Open-Meteo: model estimates for past days (not a rain gauge) and forecast
export interface RainfallSummary {
  past7Mm: number;
  past30Mm: number;
  next7Mm: number; // today and the next 6 days
  next7SnowCm: number;
  days: { date: string; mm: number }[]; // today and the next 6 days
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

export async function fetchRainfall(): Promise<RainfallSummary | null> {
  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95&daily=precipitation_sum,snowfall_sum&past_days=30&forecast_days=7&timezone=America%2FToronto',
    );
    if (!res.ok) return null;
    const d = (await res.json())?.daily;
    const time: string[] = d?.time ?? [];
    const rain: (number | null)[] = d?.precipitation_sum ?? [];
    const snow: (number | null)[] = d?.snowfall_sum ?? [];
    const today = time.length - 7; // past_days=30 then today + 6 forecast days
    if (today < 30) return null;
    return {
      past7Mm: round1(sum(rain.slice(today - 7, today))),
      past30Mm: round1(sum(rain.slice(today - 30, today))),
      next7Mm: round1(sum(rain.slice(today))),
      next7SnowCm: round1(sum(snow.slice(today))),
      days: time.slice(today).map((date, i) => ({ date, mm: round1(rain[today + i] ?? 0) })),
    };
  } catch {
    return null;
  }
}

// 11. Spray planner: daylight hours in the next 48 h where the Delta-T check (calculateSprayWindow) is OPTIMAL
// and rain is unlikely (≤30 %) for that hour and the two after it, grouped into windows.
export interface SprayWindow {
  start: string; // local ISO hour, e.g. 2026-12-02T10:00
  end: string; // last good hour
  hours: number;
  deltaTMin: number;
  deltaTMax: number;
}

export interface SprayPlan {
  windows: SprayWindow[];
  // Why daylight hours were ruled out, for when there are no windows
  blockedBy: { wind: number; calm: number; rain: number; deltaT: number };
}

export async function fetchSprayPlan(): Promise<SprayPlan | null> {
  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=43.73&longitude=-80.95&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation_probability,is_day&forecast_hours=50&timezone=America%2FToronto',
    );
    if (!res.ok) return null;
    const h = (await res.json())?.hourly;
    const time: string[] = h?.time ?? [];
    if (time.length < 3) return null;
    const pop = (i: number) => h.precipitation_probability?.[i] ?? 0;
    const blockedBy = { wind: 0, calm: 0, rain: 0, deltaT: 0 };
    const good: { i: number; dt: number }[] = [];

    for (let i = 0; i < Math.min(48, time.length - 2); i++) {
      if (!h.is_day?.[i]) continue;
      const c = calculateSprayWindow(h.temperature_2m[i], h.relative_humidity_2m[i], h.wind_speed_10m[i]);
      if (Math.max(pop(i), pop(i + 1), pop(i + 2)) > 30) blockedBy.rain++;
      else if (c.status === 'DRIFT_RISK') blockedBy.wind++;
      else if (c.status === 'INVERSION_RISK') blockedBy.calm++;
      else if (c.status !== 'OPTIMAL') blockedBy.deltaT++;
      else good.push({ i, dt: c.deltaTCelsius });
    }

    const windows: SprayWindow[] = [];
    for (const g of good) {
      const last = windows[windows.length - 1];
      const prevIdx = last ? time.indexOf(last.end) : -2;
      if (last && g.i === prevIdx + 1) {
        last.end = time[g.i];
        last.hours++;
        last.deltaTMin = Math.min(last.deltaTMin, g.dt);
        last.deltaTMax = Math.max(last.deltaTMax, g.dt);
      } else {
        windows.push({ start: time[g.i], end: time[g.i], hours: 1, deltaTMin: g.dt, deltaTMax: g.dt });
      }
    }
    return { windows, blockedBy };
  } catch {
    return null;
  }
}

// 12. Winter cold stress for cattle, from the current temperature and wind. Wind chill uses Environment Canada's
// formula. Thresholds follow common extension guidance on lower critical temperatures (newborn calves ~10 °C,
// calves over ~3 weeks ~0 °C, cows with a dry winter coat well below freezing); they are general guidance, not
// veterinary advice.
export function windChillC(tempC: number, windKmh: number): number {
  if (tempC > 10 || windKmh < 5) return tempC;
  const v = Math.pow(windKmh, 0.16);
  return Math.round(13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v);
}

export interface ColdStress {
  windChill: number;
  level: 'NONE' | 'NEWBORN' | 'YOUNG_STOCK' | 'ALL_STOCK' | 'SEVERE';
  label: string;
  advice: string;
}

export function calculateColdStress(tempC: number, windKmh: number): ColdStress {
  const wc = windChillC(tempC, windKmh);
  if (wc > 10)
    return { windChill: wc, level: 'NONE', label: 'No cold stress', advice: 'Above the comfort range of newborn calves.' };
  if (wc > 0)
    return {
      windChill: wc,
      level: 'NEWBORN',
      label: 'Newborn calves feel the cold',
      advice: 'Keep newborns dry with deep straw bedding and out of drafts; calf jackets help in the first weeks.',
    };
  if (wc > -15)
    return {
      windChill: wc,
      level: 'YOUNG_STOCK',
      label: 'Calves under cold stress',
      advice: 'Calves need extra energy: feed more milk or replacer, keep bedding deep and dry, and block drafts at calf height.',
    };
  if (wc > -28)
    return {
      windChill: wc,
      level: 'ALL_STOCK',
      label: 'Cold stress for all stock',
      advice: 'Outdoor cattle need more feed energy and windbreaks; check that water is open, and dry off newborns quickly.',
    };
  return {
    windChill: wc,
    level: 'SEVERE',
    label: 'Severe cold: frostbite risk',
    advice: 'Frostbite risk for newborns (ears, tails, teats). Shelter calving, keep water open, and feed extra energy to all stock.',
  };
}

// 13. Latest Field Crop News posts (Ontario field crop team), via /api/crop-news
export interface CropNewsPost {
  title: string;
  link: string;
  date: string;
  summary: string;
}

export async function fetchCropNews(): Promise<CropNewsPost[] | null> {
  try {
    const res = await fetch('/api/crop-news');
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.posts) ? (data.posts as CropNewsPost[]) : null;
  } catch {
    return null;
  }
}
