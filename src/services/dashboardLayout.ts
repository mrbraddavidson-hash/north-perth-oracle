// Persistent block layout across all 4 tabs (Today, Local, Radar, Prices).
// Lets users reorder blocks, move any block to any of the 4 pages, toggle half/full width, or hide/restore blocks.

export type FarmerTab = 'today' | 'local' | 'radar' | 'prices' | 'telemetry';

export type BlockId =
  | 'weather-hero'
  | 'spraying'
  | 'livestock'
  | 'soil-rain'
  | 'daylight'
  | 'outages'
  | 'buses'
  | 'fire-ban'
  | 'air-quality'
  | 'garbage'
  | 'landfill'
  | 'river'
  | 'municipal'
  | 'quick-call'
  | 'cameras'
  | 'news'
  | 'sports'
  | 'skating'
  | 'newsletter'
  | 'opportunities'
  | 'community'
  | 'radar-map'
  | 'fuel'
  | 'livestock-report'
  | 'grain-calc'
  | 'crop-news';

export interface BlockMeta {
  id: BlockId;
  title: string;
  defaultTab: FarmerTab;
  defaultSpan: 'full' | 'half';
}

export const BLOCK_CATALOG: BlockMeta[] = [
  // Today
  { id: 'weather-hero', title: 'Weather, 3-Day & Status', defaultTab: 'today', defaultSpan: 'full' },
  // Local
  { id: 'outages', title: 'Power Outages', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'buses', title: 'School Buses (HPSTS)', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'fire-ban', title: 'Open-Air Fire Ban', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'skating', title: 'Public Skating Schedule', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'newsletter', title: 'Events, Drop-In & Seniors (Jan/Feb)', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'opportunities', title: 'Town & Farm Opportunities (Live)', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'garbage', title: 'Garbage & Recycling', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'landfill', title: 'Elma Landfill', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'municipal', title: 'Roads & Town Notices', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'quick-call', title: 'Quick-Call Numbers', defaultTab: 'local', defaultSpan: 'full' },
  { id: 'news', title: 'North Perth & County News', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'sports', title: 'Listowel Cyclones & Sports', defaultTab: 'local', defaultSpan: 'half' },
  { id: 'community', title: 'Arenas, Events & Local Links', defaultTab: 'local', defaultSpan: 'full' },
  // Telemetry (all live sensors, gauges, spraying, soil, daylight, AQHI & cameras)
  { id: 'spraying', title: 'Spraying Conditions', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'livestock', title: 'Livestock & Barn', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'soil-rain', title: 'Soil & Rain', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'daylight', title: 'Daylight & Burn Cutoff', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'air-quality', title: 'Air Quality (AQHI)', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'river', title: 'Maitland River Levels', defaultTab: 'telemetry', defaultSpan: 'half' },
  { id: 'cameras', title: 'Local Highway Cameras', defaultTab: 'telemetry', defaultSpan: 'full' },
  // Radar
  { id: 'radar-map', title: 'Live Exeter Weather Radar', defaultTab: 'radar', defaultSpan: 'full' },
  // Prices
  { id: 'fuel', title: 'Ontario Pump Prices', defaultTab: 'prices', defaultSpan: 'full' },
  { id: 'livestock-report', title: 'Brussels Livestock Report', defaultTab: 'prices', defaultSpan: 'full' },
  { id: 'grain-calc', title: 'Ontario Cash Grain Calculator', defaultTab: 'prices', defaultSpan: 'full' },
  { id: 'crop-news', title: 'Ontario Field Crop News', defaultTab: 'prices', defaultSpan: 'full' },
];

export const BLOCK_BY_ID: Record<BlockId, BlockMeta> = Object.fromEntries(
  BLOCK_CATALOG.map((b) => [b.id, b])
) as Record<BlockId, BlockMeta>;

export interface DashboardLayout {
  tabs: Record<FarmerTab, BlockId[]>;
  spans: Record<BlockId, 'full' | 'half'>;
  hidden: BlockId[];
}

const STORAGE_KEY = 'np_dashboard_layout_v2';

export function getDefaultLayout(): DashboardLayout {
  const tabs: Record<FarmerTab, BlockId[]> = {
    today: [],
    local: [],
    radar: [],
    prices: [],
    telemetry: [],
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

    const tabs: Record<FarmerTab, BlockId[]> = { today: [], local: [], radar: [], prices: [], telemetry: [] };
    for (const t of ['today', 'local', 'radar', 'prices', 'telemetry'] as FarmerTab[]) {
      const list = Array.isArray(parsed.tabs[t]) ? parsed.tabs[t] : [];
      for (const id of list) {
        if (validIds.has(id) && !seen.has(id)) {
          tabs[t].push(id);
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

    // Append any newly added blocks to their default tab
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
  const fromList = layout.tabs[fromTab].filter((id) => id !== blockId);
  const toList = [...layout.tabs[toTab].filter((id) => id !== blockId), blockId];
  return {
    ...layout,
    tabs: { ...layout.tabs, [fromTab]: fromList, [toTab]: toList },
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
