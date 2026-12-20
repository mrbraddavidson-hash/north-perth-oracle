// Merged local news, events & advisories from North Perth, Perth County, Midwestern Newspapers (Listowel Banner),
// Blackburn News Midwestern ON, Wellington Advertiser, CBC KW, and Google News (Listowel / Perth County).
// Cached per isolate for 15 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const SOURCES = [
  { name: 'North Perth', url: 'https://www.northperth.ca/news/rss', limit: 6 },
  { name: 'Perth County', url: 'https://www.perthcounty.ca/news/rss', limit: 6 },
  { name: 'Listowel Banner', url: 'https://midwesternnewspapers.com/feed/', limit: 6 },
  { name: 'Blackburn Midwestern ON', url: 'https://blackburnnews.com/midwestern-ontario/feed/', limit: 6 },
  { name: 'Wellington Advertiser', url: 'https://www.wellingtonadvertiser.com/feed/', limit: 5 },
  { name: 'CBC Kitchener-Waterloo', url: 'https://www.cbc.ca/webfeed/rss/rss-canada-kitchenerwaterloo', limit: 5 },
  {
    name: 'Listowel News',
    url: 'https://news.google.com/rss/search?q=Listowel+Ontario+OR+%22North+Perth%22&hl=en-CA&gl=CA&ceid=CA:en',
    limit: 6,
  },
  {
    name: 'Perth County News',
    url: 'https://news.google.com/rss/search?q=%22Perth+County%22+Ontario&hl=en-CA&gl=CA&ceid=CA:en',
    limit: 5,
  },
];

export const onRequestGet: PagesFunction = cachedHandler(15 * 60_000, 300, async (signal) => {
  const results = await Promise.allSettled(
    SOURCES.map(async (src) => {
      const items = await fetchFeed(src.url, signal);
      return items.slice(0, src.limit).map((i) => ({
        source: src.name,
        title: i.title.replace(/\s+-\s+[^-]+$/, '').trim(),
        link: i.link,
        date: i.date.toISOString(),
        summary: i.description.replace(/\s*(Continue reading|The post .*)$/i, '').slice(0, 220),
      }));
    })
  );

  const seen = new Set<string>();
  const items = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((item) => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 30);

  if (items.length === 0) throw new Error('No local news feeds available');
  return { items };
});
