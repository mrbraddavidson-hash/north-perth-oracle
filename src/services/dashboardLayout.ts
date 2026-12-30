// Persistent block layout for the North Perth Oracle dashboard.
// Six focused, zero-duplication block tabs + Maps:
//   Today | Farm | News | Markets | Oracle | Local  (+ Maps)
// Users can reorder blocks, move blocks between tabs, toggle half/full width, or hide/restore blocks.

export type FarmerTab = 'today' | 'farm' | 'news' | 'markets' | 'oracle' | 'local';

export const TAB_ORDER: FarmerTab[] = ['today', 'farm', 'news', 'markets', 'oracle', 'local'];

export const TAB_LABELS: Record<FarmerTab, string> = {
  today: 'Today',
  farm: 'Farm',
  news: 'News',
  markets: 'Markets',
  oracle: 'Oracle',
  local: 'Local',
};

export type BlockId =
  | 'weather-hero'
  | 'local-gauges'
  | 'news-portal'
  | 'prices-markets'
  | 'fuel'
  | 'grain-calc'
  | 'livestock-report'
  | 'farm-auctions'
  | 'markets-overview'
  | 'pythia'
  | 'telemetry-console'
  | 'spraying'
  | 'livestock'
  | 'farm-ops'
  | 'soil-rain'
  | 'farm-season'
  | 'farm-calcs'
  | 'agri-hubs'
  | 'outages'
  | 'buses'
  | 'fire-ban'
  | 'garbage'
  | 'landfill'
  | 'cameras'
  | 'skating'
  | 'newsletter'
  | 'opportunities'
  | 'community'
  | 'quick-call';

export interface BlockMeta {
  id: BlockId;
  title: string;
  defaultTab: FarmerTab;
  defaultSpan: 'full' | 'half';
}

export const BLOCK_CATALOG: BlockMeta[] = [
  // Today — Morning check: power, buses, garbage & landfill first, then weather & telemetry
  { id: 'outages', title: 'Power Outages (Hydro One)', defaultTab: 'today', defaultSpan: 'half' },
  { id: 'buses', title: 'School Buses (HPSTS)', defaultTab: 'today', defaultSpan: 'half' },
  { id: 'garbage', title: 'Garbage & Recycling Schedule', defaultTab: 'today', defaultSpan: 'half' },
  { id: 'landfill', title: 'Elma Landfill Status & Hours', defaultTab: 'today', defaultSpan: 'half' },
  { id: 'fuel', title: 'North Perth & Southern ON Pump Prices', defaultTab: 'today', defaultSpan: 'full' },
  { id: 'weather-hero', title: 'Weather, Air Quality, 24-Hour & 7-Day Forecast', defaultTab: 'today', defaultSpan: 'full' },
  { id: 'local-gauges', title: 'Local Risk, Radar, Lake Huron & Ontario Grid Gauges', defaultTab: 'today', defaultSpan: 'full' },
  { id: 'telemetry-console', title: 'Live Telemetry Instruments & Gauges', defaultTab: 'today', defaultSpan: 'full' },
  { id: 'fire-ban', title: 'Open-Air Fire Ban', defaultTab: 'today', defaultSpan: 'full' },

  // Farm — Futures first, live ops & conditions, auction & directory, calculators at the bottom
  { id: 'prices-markets', title: 'CBOT / CME Futures & FX', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'farm-ops', title: 'Fieldwork Planner, Bin Aeration & Frost Check', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'spraying', title: 'Spraying Conditions & Delta-T', defaultTab: 'farm', defaultSpan: 'half' },
  { id: 'livestock', title: 'Barn Wind Chill & Dairy Stress', defaultTab: 'farm', defaultSpan: 'half' },
  { id: 'soil-rain', title: 'Soil Profile, Rainfall & Season CHU', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'farm-season', title: 'Crop Season Timeline & Nutrient Guide', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'livestock-report', title: 'Brussels Livestock Weekly Report', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'farm-auctions', title: 'Local Livestock Sales & Farm Auctions', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'agri-hubs', title: 'Local Elevators, Feed Mills & Auction', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'grain-calc', title: 'Ontario Cash Grain Calculator', defaultTab: 'farm', defaultSpan: 'full' },
  { id: 'farm-calcs', title: 'Grain Drying Shrink & Seed Cost Calculators', defaultTab: 'farm', defaultSpan: 'full' },

  // News — Unified stories, sports, municipal & ag notices
  { id: 'news-portal', title: 'News, Sports, Municipal & Ag Notices', defaultTab: 'news', defaultSpan: 'full' },

  // Markets — Indices, Gold, Energy, Wholesale Futures & Top Stocks
  { id: 'markets-overview', title: 'Indices, Gold, Energy & Top Stocks', defaultTab: 'markets', defaultSpan: 'full' },

  // Oracle — Global Market Signals & World Forecasts (Project Pythia)
  { id: 'pythia', title: 'Global Market Signals', defaultTab: 'oracle', defaultSpan: 'full' },

  // Local — Highway cams, recreation, events, opportunities & directory
  { id: 'cameras', title: 'Local Highway Cameras', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'skating', title: 'Public Skating Schedule (2026/27)', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'newsletter', title: 'Events, Drop-In & Seniors', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'opportunities', title: 'Town & Farm Opportunities', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'community', title: 'Arenas & Events', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'quick-call', title: 'Quick-Call Numbers', defaultTab: 'local', defaultSpan: 'full' },
];

export const BLOCK_BY_ID: Record<BlockId, BlockMeta> = Object.fromEntries(
  BLOCK_CATALOG.map((b) => [b.id, b])
) as Record<BlockId, BlockMeta>;

export interface DashboardLayout {
  tabs: Record<FarmerTab, BlockId[]>;
  spans: Record<BlockId, 'full' | 'half'>;
  hidden: BlockId[];
}

const STORAGE_KEY = 'np_dashboard_layout_v24';

export function getDefaultLayout(): DashboardLayout {
  const tabs: Record<FarmerTab, BlockId[]> = {
    today: [],
    farm: [],
    news: [],
    markets: [],
    oracle: [],
    local: [],
  };
  const spans = {} as Record<BlockId, 'full' | 'half'>;
  for (const b of BLOCK_CATALOG) {
    tabs[b.defaultTab].push(b.id);
    spans[b.id] = b.defaultSpan;
  }
  return { tabs, spans, hidden: [] };
}

export function loadLayout(): DashboardLayout {
  const def = getDefaultLayout();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<DashboardLayout>;
    if (!parsed || !parsed.tabs) return def;

    const validIds = new Set<BlockId>(BLOCK_CATALOG.map((b) => b.id));
    const seen = new Set<BlockId>();

    const tabs: Record<FarmerTab, BlockId[]> = {
      today: [],
      farm: [],
      news: [],
      markets: [],
      oracle: [],
      local: [],
    };

    for (const tab of TAB_ORDER) {
      const savedList = Array.isArray(parsed.tabs[tab]) ? parsed.tabs[tab] : [];
      for (const id of savedList) {
        if (validIds.has(id) && !seen.has(id)) {
          tabs[tab].push(id);
          seen.add(id);
        }
      }
    }

    const hidden: BlockId[] = [];
    if (Array.isArray(parsed.hidden)) {
      for (const id of parsed.hidden) {
        if (validIds.has(id) && !seen.has(id)) {
          hidden.push(id);
          seen.add(id);
        }
      }
    }

    // Place any newly added blocks into their defaultTab
    for (const b of BLOCK_CATALOG) {
      if (!seen.has(b.id)) {
        tabs[b.defaultTab].push(b.id);
        seen.add(b.id);
      }
    }

    const spans: Record<BlockId, 'full' | 'half'> = { ...def.spans };
    if (parsed.spans) {
      for (const b of BLOCK_CATALOG) {
        const s = parsed.spans[b.id];
        if (s === 'full' || s === 'half') spans[b.id] = s;
      }
    }

    return { tabs, spans, hidden };
  } catch {
    return def;
  }
}

export function saveLayout(layout: DashboardLayout): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {}
}

export function moveBlockWithinTab(
  layout: DashboardLayout,
  tab: FarmerTab,
  fromId: BlockId,
  toIndex: number
): DashboardLayout {
  const list = [...layout.tabs[tab]];
  const fromIndex = list.indexOf(fromId);
  if (fromIndex === -1) return layout;
  const clamped = Math.max(0, Math.min(list.length - 1, toIndex));
  if (fromIndex === clamped) return layout;
  list.splice(fromIndex, 1);
  list.splice(clamped, 0, fromId);
  return { ...layout, tabs: { ...layout.tabs, [tab]: list } };
}

export function moveBlockToTab(
  layout: DashboardLayout,
  blockId: BlockId,
  fromTab: FarmerTab,
  toTab: FarmerTab
): DashboardLayout {
  if (fromTab === toTab) return layout;
  return {
    ...layout,
    tabs: {
      ...layout.tabs,
      [fromTab]: layout.tabs[fromTab].filter((id) => id !== blockId),
      [toTab]: [...layout.tabs[toTab], blockId],
    },
  };
}

export function toggleBlockSpan(layout: DashboardLayout, blockId: BlockId): DashboardLayout {
  const next = layout.spans[blockId] === 'full' ? 'half' : 'full';
  return { ...layout, spans: { ...layout.spans, [blockId]: next } };
}

export function hideBlock(layout: DashboardLayout, tab: FarmerTab, blockId: BlockId): DashboardLayout {
  return {
    ...layout,
    tabs: { ...layout.tabs, [tab]: layout.tabs[tab].filter((id) => id !== blockId) },
    hidden: [...layout.hidden.filter((id) => id !== blockId), blockId],
  };
}

export function restoreBlock(layout: DashboardLayout, blockId: BlockId, targetTab: FarmerTab): DashboardLayout {
  return {
    ...layout,
    tabs: { ...layout.tabs, [targetTab]: [...layout.tabs[targetTab], blockId] },
    hidden: layout.hidden.filter((id) => id !== blockId),
  };
}
