// Merged local news, events & advisories from North Perth, Perth County, and Midwestern Newspapers (Listowel Banner).
// Cached per isolate for 15 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const SOURCES = [
  { name: 'North Perth', url: 'https://www.northperth.ca/news/rss' },
  { name: 'Perth County', url: 'https://www.perthcounty.ca/news/rss' },
  { name: 'Listowel Banner', url: 'https://midwesternnewspapers.com/feed/' },
];

export const onRequestGet: PagesFunction = cachedHandler(15 * 60_000, 300, async (signal) => {
  const results = await Promise.allSettled(
    SOURCES.map(async (src) => {
      const items = await fetchFeed(src.url, signal);
      return items.slice(0, 5).map((i) => ({
        source: src.name,
        title: i.title,
        link: i.link,
        date: i.date.toISOString(),
        summary: i.description.replace(/\s*(Continue reading|The post .*)$/i, '').slice(0, 200),
      }));
    })
  );

  const items = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 9);

  if (items.length === 0) throw new Error('No local news feeds available');
  return { items };
});
