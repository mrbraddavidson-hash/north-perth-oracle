import { getCorsHeaders } from '../_lib/cors';

interface Env {
  CARDOG_API_KEY?: string;
}

const LISTOWEL_LAT = 43.7319;
const LISTOWEL_LNG = -80.9461;
const RADIUS_KM = 15;
const ALLOWED_FUELS = new Set(['regular', 'midgrade', 'premium', 'diesel', 'propane']);

const NORTH_PERTH_TOWNS = [
  'listowel',
  'atwood',
  'monkton',
  'gowanstown',
  'kurtzville',
  'trowbridge',
  'donegal',
  'molesworth',
  'newry',
  'britton',
  'henfryn',
  'north perth',
];

function isNorthPerthAddress(address: string): boolean {
  const lower = address.toLowerCase();
  return NORTH_PERTH_TOWNS.some((t) => lower.includes(t));
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (context.request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET', ...cors } });
  }

  if (!context.env.CARDOG_API_KEY) {
    return new Response(
      JSON.stringify({ configured: false, asOf: null, fuel: 'regular', stations: [] }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=120',
          ...cors,
        },
      }
    );
  }

  const url = new URL(context.request.url);
  const fuelParam = (url.searchParams.get('fuel') ?? 'regular').toLowerCase();
  const fuel = ALLOWED_FUELS.has(fuelParam) ? fuelParam : 'regular';

  const target = new URL('https://api.cardog.app/v2/fuel/stations');
  target.searchParams.set('lat', String(LISTOWEL_LAT));
  target.searchParams.set('lng', String(LISTOWEL_LNG));
  target.searchParams.set('radius_km', String(RADIUS_KM));
  target.searchParams.set('fuel', fuel);
  target.searchParams.set('sort', 'price');

  try {
    const upstream = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': context.env.CARDOG_API_KEY,
        'Cardog-Version': '2026-10-26',
        Accept: 'application/json',
      },
    });

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({
          configured: true,
          error: `Cardog HTTP ${upstream.status}`,
          asOf: null,
          fuel,
          stations: [],
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            ...cors,
          },
        }
      );
    }

    const raw = (await upstream.json()) as {
      asOf?: string;
      stations?: Array<{
        id?: string;
        ref?: string;
        name?: string;
        brand?: string;
        address?: string | { street?: string; city?: string; formatted?: string };
        distanceKm?: number;
        prices?: Array<{
          fuel?: string;
          payment?: string;
          centsPerLitre?: number;
          postedAt?: string;
        }>;
      }>;
    };

    const stations = (raw.stations ?? [])
      .map((s) => {
        const addr =
          typeof s.address === 'string'
            ? s.address
            : s.address?.formatted || [s.address?.street, s.address?.city].filter(Boolean).join(', ');
        if (!addr || !isNorthPerthAddress(addr)) return null;
        const matchPrices = (s.prices ?? []).filter(
          (p) => (p.fuel ?? '').toLowerCase() === fuel && typeof p.centsPerLitre === 'number'
        );
        const bestPrice = matchPrices.sort((a, b) => (a.centsPerLitre ?? 999) - (b.centsPerLitre ?? 999))[0];
        if (!bestPrice) return null;
        return {
          id: String(s.id ?? s.ref ?? s.name ?? Math.random()),
          name: String(s.name || s.brand || 'Gas Station'),
          brand: String(s.brand || ''),
          address: addr,
          distanceKm: typeof s.distanceKm === 'number' ? Math.round(s.distanceKm * 10) / 10 : null,
          centsPerLitre: bestPrice.centsPerLitre as number,
          payment: bestPrice.payment ?? null,
          postedAt: bestPrice.postedAt ?? null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.centsPerLitre - b.centsPerLitre)
      .slice(0, 10);

    return new Response(
      JSON.stringify({
        configured: true,
        asOf: raw.asOf ?? null,
        fuel,
        stations,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          // Cache 30 minutes to keep free-tier credit usage tiny
          'Cache-Control': 'public, max-age=1800',
          ...cors,
        },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        configured: true,
        error: err?.message ?? 'Proxy error',
        asOf: null,
        fuel,
        stations: [],
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=120',
          ...cors,
        },
      }
    );
  }
};
