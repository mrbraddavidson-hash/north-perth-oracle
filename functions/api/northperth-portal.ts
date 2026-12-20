import { cachedHandler, decodeEntities } from '../_lib/rss';

const NP_ORIGIN = 'https://www.northperth.ca';

const PAGES = {
  farmLease: `${NP_ORIGIN}/municipal-government/bids-and-tenders/farm-lease/`,
  equipmentSales: `${NP_ORIGIN}/municipal-government/budget-and-finance/municipal-equipment-sales/`,
  taxSales: `${NP_ORIGIN}/municipal-government/budget-and-finance/tax-sales/`,
  careers: `${NP_ORIGIN}/municipal-government/careers-and-volunteering/career-opportunities/`,
  construction: `${NP_ORIGIN}/home-property-roads/roads-and-bridges/road-closures-and-construction-projects/`,
  newsletter: `${NP_ORIGIN}/recreation-culture-community/community-connection-newsletter/`,
  councilCalendar: `${NP_ORIGIN}/municipal-government/mayor-and-council/council-and-committee-calendar/`,
} as const;

const COUNCIL_YOUTUBE = 'https://www.youtube.com/channel/UC78K8yYnoGQ7owDuMURzXlw';
const DEFAULT_GOVDEALS =
  'https://www.govdeals.ca/index.cfm?fa=Main.AdvSearchResultsNew&searchPg=Classic&inv_num=&category=00&kWord=&kWordSelect=2&sortBy=ad&agency=8395&state=&country=&locID=&timing=bySimple&locationType=state&timeType=&timingWithin=1';
const DEFAULT_ADP_CAREERS =
  'https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=0939b7ee-dace-4f4a-8077-8b915b316ffc&ccId=19000101_000001&lang=en_CA';

interface ExtractedLink {
  title: string;
  url: string;
  kind: 'pdf' | 'page';
}

function cleanText(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveUrl(href: string): string | null {
  const trimmed = decodeEntities(href).trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:') || trimmed.startsWith('javascript:')) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${NP_ORIGIN}${trimmed}`;
  return `${NP_ORIGIN}/${trimmed}`;
}

function extractMainLinks(html: string): ExtractedLink[] {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const body = mainMatch ? mainMatch[1] : html;
  const seen = new Set<string>();
  const links: ExtractedLink[] = [];

  for (const match of body.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = resolveUrl(match[1]);
    if (!url || seen.has(url)) continue;
    const title = cleanText(match[2]);
    if (!title || title.length < 2) continue;
    seen.add(url);
    links.push({
      title,
      url,
      kind: /\.pdf(\?|$)/i.test(url) ? 'pdf' : 'page',
    });
  }
  return links;
}

async function fetchHtml(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'NorthPerthDashboard/1.0 (+https://north-perth-pythia.pages.dev)',
    },
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

export const onRequestGet = cachedHandler(60 * 60_000, 900, async (signal) => {
  const [farmRes, equipRes, taxRes, careersRes, constructionRes, newsRes] = await Promise.allSettled([
    fetchHtml(PAGES.farmLease, signal),
    fetchHtml(PAGES.equipmentSales, signal),
    fetchHtml(PAGES.taxSales, signal),
    fetchHtml(PAGES.careers, signal),
    fetchHtml(PAGES.construction, signal),
    fetchHtml(PAGES.newsletter, signal),
  ]);

  const farmLinks = farmRes.status === 'fulfilled' ? extractMainLinks(farmRes.value) : [];
  const farmLeases = farmLinks.filter((l) => l.kind === 'pdf');

  const equipLinks = equipRes.status === 'fulfilled' ? extractMainLinks(equipRes.value) : [];
  const govDealsLink = equipLinks.find((l) => /govdeals\.(ca|com).*agency=/i.test(l.url));

  const taxLinks = taxRes.status === 'fulfilled' ? extractMainLinks(taxRes.value) : [];
  const taxSales = taxLinks.filter((l) => l.kind === 'pdf' && /\/media\//i.test(l.url));

  const careerLinks = careersRes.status === 'fulfilled' ? extractMainLinks(careersRes.value) : [];
  const adpLink = careerLinks.find((l) => /workforcenow\.adp\.com/i.test(l.url));
  const careerPdfs = careerLinks.filter((l) => l.kind === 'pdf' && /\/media\//i.test(l.url));

  const constructionLinks = constructionRes.status === 'fulfilled' ? extractMainLinks(constructionRes.value) : [];
  const constructionProjects = constructionLinks
    .filter(
      (l) =>
        (l.kind === 'pdf' && /\/media\//i.test(l.url)) ||
        /yoursaynorthperth\.ca\/projects\//i.test(l.url)
    )
    .map((l) => {
      if (/^https?:\/\/yoursaynorthperth\.ca\/projects\//i.test(l.title)) {
        const slug = l.url.split('/projects/')[1]?.replace(/\/$/, '') ?? '';
        const pretty = slug
          .replace(/[-_]+/g, ' ')
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        return { ...l, title: pretty ? `${pretty} Project (Your Say North Perth)` : 'Your Say North Perth Project' };
      }
      return l;
    })
    .slice(0, 8);

  const newsletterLinks = newsRes.status === 'fulfilled' ? extractMainLinks(newsRes.value) : [];
  const latestNewsletters = newsletterLinks
    .filter(
      (l) =>
        l.kind === 'pdf' &&
        /\/media\//i.test(l.url) &&
        !/policy/i.test(l.url) &&
        !/policy/i.test(l.title)
    )
    .slice(0, 4);

  return {
    source: 'Municipality of North Perth (northperth.ca)',
    farmLeases: {
      pageUrl: PAGES.farmLease,
      items: farmLeases,
    },
    equipmentSales: {
      pageUrl: PAGES.equipmentSales,
      auctionUrl: govDealsLink?.url ?? DEFAULT_GOVDEALS,
    },
    taxSales: {
      pageUrl: PAGES.taxSales,
      items: taxSales,
    },
    careers: {
      pageUrl: PAGES.careers,
      portalUrl: adpLink?.url ?? DEFAULT_ADP_CAREERS,
      pdfs: careerPdfs,
    },
    construction: {
      pageUrl: PAGES.construction,
      items: constructionProjects,
    },
    newsletters: {
      pageUrl: PAGES.newsletter,
      items: latestNewsletters,
    },
    council: {
      calendarUrl: PAGES.councilCalendar,
      youtubeUrl: COUNCIL_YOUTUBE,
    },
  };
});
