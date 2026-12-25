// Persistent block layout for the unified North Perth Oracle dashboard (everything except Maps, zero duplication).
// Lets users reorder blocks, toggle half/full width, or hide/restore blocks.

export type FarmerTab = 'today';

export type BlockId =
  | 'weather-hero'
  | 'news-portal'
  | 'prices-markets'
  | 'fuel'
  | 'grain-calc'
  | 'livestock-report'
  | 'telemetry-console'
  | 'spraying'
  | 'livestock'
  | 'air-quality'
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

export type DashboardSection = 'weather' | 'news' | 'prices' | 'telemetry' | 'local';

export interface BlockMeta {
  id: BlockId;
  title: string;
  section: DashboardSection;
  defaultSpan: 'full' | 'half';
}

export const BLOCK_CATALOG: BlockMeta[] = [
  // Weather
  { id: 'weather-hero', title: 'Weather & 3-Day Forecast', section: 'weather', defaultSpan: 'full' },
  // Unified News (replaces separate News tab + duplicate LocalNews, LocalSports, MunicipalNotices & CropNews cards)
  { id: 'news-portal', title: 'News, Sports, Municipal & Ag Notices', section: 'news', defaultSpan: 'full' },
  // Markets & Prices (zero overlap between Futures, Retail Fuel, Cash Grain Calculator & Livestock Report)
  { id: 'prices-markets', title: 'CBOT / CME Futures & FX', section: 'prices', defaultSpan: 'full' },
  { id: 'fuel', title: 'Ontario Pump Prices & Wholesale Energy', section: 'prices', defaultSpan: 'half' },
  { id: 'grain-calc', title: 'Ontario Cash Grain Calculator', section: 'prices', defaultSpan: 'half' },
  { id: 'livestock-report', title: 'Brussels Livestock Weekly Report', section: 'prices', defaultSpan: 'full' },
  // Telemetry & Agronomy (merges Atmosphere, Soil, Rain/CHU, Solar/Daylight/Moon, Space/ISS & River/MVCA gauges)
  { id: 'telemetry-console', title: 'Live Telemetry Instruments & Gauges', section: 'telemetry', defaultSpan: 'full' },
  { id: 'spraying', title: 'Spraying Conditions & Delta-T', section: 'telemetry', defaultSpan: 'half' },
  { id: 'livestock', title: 'Barn Wind Chill & Dairy Stress', section: 'telemetry', defaultSpan: 'half' },
  { id: 'air-quality', title: 'Air Quality (AQHI)', section: 'telemetry', defaultSpan: 'half' },
  // Local & Municipal Services
  { id: 'outages', title: 'Power Outages (Hydro One)', section: 'local', defaultSpan: 'half' },
  { id: 'buses', title: 'School Buses (HPSTS)', section: 'local', defaultSpan: 'half' },
  { id: 'fire-ban', title: 'Open-Air Fire Ban', section: 'local', defaultSpan: 'half' },
  { id: 'garbage', title: 'Garbage & Recycling Schedule', section: 'local', defaultSpan: 'half' },
  { id: 'landfill', title: 'Elma Landfill Status & Hours', section: 'local', defaultSpan: 'half' },
  { id: 'cameras', title: 'Local Highway Cameras', section: 'local', defaultSpan: 'full' },
  { id: 'skating', title: 'Public Skating Schedule (2026/27)', section: 'local', defaultSpan: 'full' },
  { id: 'newsletter', title: 'Events, Drop-In & Seniors', section: 'local', defaultSpan: 'full' },
  { id: 'opportunities', title: 'Town & Farm Opportunities', section: 'local', defaultSpan: 'full' },
  { id: 'community', title: 'Arenas, VHF Scanner & Agri Hubs', section: 'local', defaultSpan: 'full' },
  { id: 'quick-call', title: 'Quick-Call Numbers', section: 'local', defaultSpan: 'full' },
];

export const BLOCK_BY_ID: Record<BlockId, BlockMeta> = Object.fromEntries(
  BLOCK_CATALOG.map((b) => [b.id, b])
) as Record<BlockId, BlockMeta>;

export interface DashboardLayout {
  tabs: Record<FarmerTab, BlockId[]>;
  spans: Record<BlockId, 'full' | 'half'>;
  hidden: BlockId[];
}

const STORAGE_KEY = 'np_dashboard_layout_v3';

export function getDefaultLayout(): DashboardLayout {
  const today: BlockId[] = [];
  const spans = {} as Record<BlockId, 'full' | 'half'>;
  for (const b of BLOCK_CATALOG) {
    today.push(b.id);
    spans[b.id] = b.defaultSpan;
  }
  return { tabs: { today }, spans, hidden: [] };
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

    const today: BlockId[] = [];
    const savedList = Array.isArray(parsed.tabs.today) ? parsed.tabs.today : [];
    for (const id of savedList) {
      if (validIds.has(id) && !seen.has(id)) {
        today.push(id);
        seen.add(id);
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

    for (const b of BLOCK_CATALOG) {
      if (!seen.has(b.id)) {
        today.push(b.id);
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

    return { tabs: { today }, spans, hidden };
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
