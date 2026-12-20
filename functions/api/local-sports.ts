// Live Listowel Cyclones & North Perth local sports headlines from Midwestern Newspapers and Google News RSS.
// Cached per isolate for 30 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const SOURCES = [
  { name: 'Midwestern Sports', url: 'https://midwesternnewspapers.com/category/sports/feed/', limit: 12 },
  {
    name: 'Cyclones News',
    url: 'https://news.google.com/rss/search?q=%22Listowel+Cyclones%22+OR+GOJHL+Listowel&hl=en-CA&gl=CA&ceid=CA:en',
    limit: 8,
  },
];

export const onRequestGet: PagesFunction = cachedHandler(30 * 60_000, 600, async (signal) => {
  const results = await Promise.allSettled(
    SOURCES.map(async (src) => {
      const raw = await fetchFeed(src.url, signal);
      return raw.slice(0, src.limit).map((i) => ({
        source: src.name,
        title: i.title.replace(/\s+-\s+[^-]+$/, '').trim(),
        link: i.link,
        date: i.date.toISOString(),
        isCyclones: /cyclones|listowel/i.test(`${i.title} ${i.description}`),
        summary: i.description.replace(/\s*(Continue reading|The post .*)$/i, '').slice(0, 180),
      }));
    })
  );

  const seen = new Set<string>();
  const mapped = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((item) => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  // Put Cyclones/Listowel stories first while preserving recency within each group
  const items = [
    ...mapped.filter((m) => m.isCyclones),
    ...mapped.filter((m) => !m.isCyclones),
  ].slice(0, 14);

  return { items };
});
