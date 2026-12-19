// Live weekly market report summary from Brussels Livestock (Hwy 86, right west of Listowel).
// Cached per isolate for 60 minutes; serves stale copy if upstream is briefly unavailable.

import { cachedHandler, decodeEntities } from '../_lib/rss';

const REPORT_URL = 'https://www.brusselslivestock.ca/market-report/';

export const onRequestGet: PagesFunction = cachedHandler(60 * 60_000, 900, async (signal) => {
  const res = await fetch(REPORT_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (North Perth Farm)' },
    signal,
  });
  if (!res.ok) throw new Error(`Brussels Livestock HTTP ${res.status}`);
  const html = await res.text();

  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(([, inner]) => decodeEntities(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()))
    .filter((t) => t.length > 10 && t.length < 400);

  const weekEnding = paragraphs.find((p) => /week ending/i.test(p)) ?? null;
  const receipts = paragraphs.find((p) => /total receipts/i.test(p)) ?? null;
  const days = paragraphs
    .filter((p) => /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\s*[–—-]/i.test(p))
    .slice(0, 5);

  return {
    source: 'Brussels Livestock',
    url: REPORT_URL,
    weekEnding,
    receipts,
    days,
  };
});
