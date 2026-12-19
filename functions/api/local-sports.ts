// Live Listowel Cyclones & North Perth local sports headlines from Midwestern Newspapers RSS.
// Cached per isolate for 30 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const FEED_URL = 'https://midwesternnewspapers.com/category/sports/feed/';

export const onRequestGet: PagesFunction = cachedHandler(30 * 60_000, 600, async (signal) => {
  const raw = await fetchFeed(FEED_URL, signal);
  const mapped = raw.slice(0, 12).map((i) => ({
    title: i.title,
    link: i.link,
    date: i.date.toISOString(),
    isCyclones: /cyclones|listowel/i.test(`${i.title} ${i.description}`),
    summary: i.description.replace(/\s*(Continue reading|The post .*)$/i, '').slice(0, 180),
  }));

  // Put Cyclones/Listowel stories first while preserving recency within each group
  const items = [
    ...mapped.filter((m) => m.isCyclones),
    ...mapped.filter((m) => !m.isCyclones),
  ].slice(0, 6);

  return { items };
});
