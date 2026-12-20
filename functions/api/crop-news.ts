// Latest posts from Field Crop News, Farmtario, Midwestern Newspapers Agriculture, and Google News Ontario Ag.
// Cached per isolate for 30 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const SOURCES = [
  { name: 'Field Crop News', url: 'https://fieldcropnews.com/feed/', limit: 6 },
  { name: 'Farmtario', url: 'https://farmtario.com/feed/', limit: 6 },
  { name: 'Midwestern Ag', url: 'https://midwesternnewspapers.com/category/agriculture/feed/', limit: 5 },
  {
    name: 'Ontario Ag News',
    url: 'https://news.google.com/rss/search?q=Ontario+agriculture+grain+livestock&hl=en-CA&gl=CA&ceid=CA:en',
    limit: 6,
  },
];

export const onRequestGet: PagesFunction = cachedHandler(30 * 60_000, 900, async (signal) => {
  const results = await Promise.allSettled(
    SOURCES.map(async (src) => {
      const items = await fetchFeed(src.url, signal);
      return items.slice(0, src.limit).map((p) => ({
        source: src.name,
        title: p.title.replace(/\s+-\s+[^-]+$/, '').trim(),
        link: p.link,
        date: p.date.toISOString(),
        summary: p.description
          .replace(/\s*(The post .*appeared first on.*|\[…\]|Continue reading.*)$/i, '')
          .slice(0, 220),
      }));
    })
  );

  const seen = new Set<string>();
  const posts = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((item) => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 18);

  return { posts };
});
