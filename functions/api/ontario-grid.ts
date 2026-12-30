import { getCorsHeaders } from '../_lib/cors';

const IESO_FUEL_URL =
  'https://www.ieso.ca/-/media/Files/IESO/Uploaded-Files/Pub/PUB_GenOutputbyFuelHourly.xml';

export const onRequest: PagesFunction = async (context) => {
  const cors = getCorsHeaders(context.request);

  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (context.request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET', ...cors } });
  }

  try {
    const res = await fetch(IESO_FUEL_URL, {
      headers: { Accept: 'application/xml, text/xml' },
    });
    if (!res.ok) {
      return new Response(JSON.stringify({ error: `IESO HTTP ${res.status}` }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }

    const xml = await res.text();
    const dayMatch = xml.match(/<Day>([^<]+)<\/Day>/);
    const day = dayMatch?.[1] ?? null;

    // Extract every <HourlyData> block and pick the last one with positive output
    const hourBlocks = [...xml.matchAll(/<HourlyData>([\s\S]*?)<\/HourlyData>/g)].map((m) => m[1]);
    let chosenHour: number | null = null;
    let fuelMap: Record<string, number> = {};

    for (let i = hourBlocks.length - 1; i >= 0; i--) {
      const block = hourBlocks[i];
      const hMatch = block.match(/<Hour>(\d+)<\/Hour>/);
      const fuels = [...block.matchAll(/<Fuel>([^<]+)<\/Fuel>\s*<Output>(-?\d+(?:\.\d+)?)<\/Output>/g)];
      const tmp: Record<string, number> = {};
      let sum = 0;
      for (const f of fuels) {
        const name = f[1].trim();
        const mw = Math.max(0, Number(f[2]));
        if (Number.isFinite(mw)) {
          tmp[name] = mw;
          sum += mw;
        }
      }
      if (sum > 1000) {
        chosenHour = hMatch ? Number(hMatch[1]) : i + 1;
        fuelMap = tmp;
        break;
      }
    }

    const totalMw = Math.round(Object.values(fuelMap).reduce((a, b) => a + b, 0));
    const mix = Object.entries(fuelMap)
      .filter(([, mw]) => mw > 0)
      .map(([fuel, mw]) => ({
        fuel,
        mw: Math.round(mw),
        pct: totalMw > 0 ? Math.round((mw / totalMw) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.mw - a.mw);

    return new Response(
      JSON.stringify({
        day,
        hour: chosenHour,
        totalMw,
        mix,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=900',
          ...cors,
        },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message ?? 'IESO proxy error' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
};
