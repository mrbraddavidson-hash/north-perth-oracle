import { getCorsHeaders } from '../_lib/cors';

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export const onRequest: PagesFunction = async (context) => {
  const cors = getCorsHeaders(context.request);
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (context.request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET', ...cors } });
  }

  const url = new URL(context.request.url);
  const rawQuery = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (!rawQuery) {
    return new Response(JSON.stringify({ articles: [] }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(rawQuery)}&hl=en-CA&gl=CA&ceid=CA:en`;
    const res = await fetch(rssUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NorthPerthOracle/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
    });
    if (!res.ok) {
      return new Response(JSON.stringify({ articles: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=180', ...cors },
      });
    }

    const xml = await res.text();
    const items: { title: string; link: string; source: string; pubDate: string }[] = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(xml)) !== null && items.length < 5) {
      const block = m[1];
      const titleM = /<title>([\s\S]*?)<\/title>/.exec(block);
      const linkM = /<link>([\s\S]*?)<\/link>/.exec(block);
      const sourceM = /<source[^>]*>([\s\S]*?)<\/source>/.exec(block);
      const dateM = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(block);

      const title = titleM ? decodeXml(titleM[1]) : '';
      const link = linkM ? decodeXml(linkM[1]) : '';
      if (!title || !link) continue;

      items.push({
        title,
        link,
        source: sourceM ? decodeXml(sourceM[1]) : 'Google News',
        pubDate: dateM ? decodeXml(dateM[1]) : '',
      });
    }

    return new Response(JSON.stringify({ query: rawQuery, articles: items }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        ...cors,
      },
    });
  } catch {
    return new Response(JSON.stringify({ query: rawQuery, articles: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
};
