import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Newspaper,
  RefreshCw,
  Search,
  ExternalLink,
  Trophy,
  Landmark,
  Sprout,
  Waves,
  Construction,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

type NewsCategory = 'all' | 'local' | 'sports' | 'municipal' | 'crop' | 'mvca';

interface NewsItem {
  id: string;
  category: Exclude<NewsCategory, 'all'>;
  source: string;
  title: string;
  link: string;
  date: string | null;
  summary: string;
  badge?: string;
}

const CAT_LABELS: Record<NewsCategory, string> = {
  all: 'All Stories',
  local: 'Local News',
  sports: 'Cyclones & Sports',
  municipal: 'Municipal Notices',
  crop: 'Farm & Crops',
  mvca: 'MVCA Watershed',
};

function fmtDate(iso: string | null): string {
  if (!iso) return 'Recent';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const diffMin = Math.round((Date.now() - t) / 60_000);
  if (diffMin >= 0 && diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr >= 0 && diffHr < 24) return `${diffHr}h ago`;
  return new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

function normTitle(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export const NewsPortalView: React.FC<{
  onOpenRoadsModal?: () => void;
}> = ({ onOpenRoadsModal }) => {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<NewsCategory>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const rawOut: NewsItem[] = [];
    const failed: string[] = [];

    const safeJson = async (url: string, label: string) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch {
        failed.push(label);
        return null;
      }
    };

    const [local, sports, municipal, crop, mvca] = await Promise.all([
      safeJson('/api/local-news', 'Local news'),
      safeJson('/api/local-sports', 'Sports'),
      safeJson('/api/municipal-notices', 'Municipal notices'),
      safeJson('/api/crop-news', 'Crop news'),
      safeJson('/api/mvca-notice', 'MVCA'),
    ]);

    if (Array.isArray(local?.items)) {
      local.items.forEach((i: any, idx: number) =>
        rawOut.push({
          id: `local-${idx}-${i.link}`,
          category: 'local',
          source: i.source || 'Local News',
          title: i.title || 'Untitled',
          link: i.link || '#',
          date: i.date || null,
          summary: i.summary || '',
        })
      );
    }
    if (Array.isArray(sports?.items)) {
      sports.items.forEach((i: any, idx: number) =>
        rawOut.push({
          id: `sports-${idx}-${i.link}`,
          category: 'sports',
          source: i.isCyclones ? 'Listowel Cyclones' : 'Local Sports',
          title: i.title || 'Untitled',
          link: i.link || '#',
          date: i.date || null,
          summary: i.summary || '',
          badge: i.isCyclones ? 'CYCLONES' : undefined,
        })
      );
    }
    const munList = Array.isArray(municipal?.items)
      ? municipal.items
      : Array.isArray(municipal?.notices)
        ? municipal.notices
        : [];
    munList.forEach((i: any, idx: number) =>
      rawOut.push({
        id: `mun-${idx}-${i.link || i.url || i.title}`,
        category: 'municipal',
        source: i.source || 'North Perth',
        title: i.title || i.headline || 'Municipal Notice',
        link: i.link || i.url || 'https://www.northperth.ca/news/',
        date: i.date || i.publishedAt || null,
        summary: i.summary || i.description || '',
      })
    );
    const cropList = Array.isArray(crop?.posts) ? crop.posts : Array.isArray(crop?.items) ? crop.items : [];
    cropList.forEach((i: any, idx: number) =>
      rawOut.push({
        id: `crop-${idx}-${i.link}`,
        category: 'crop',
        source: i.source || 'Ag News',
        title: i.title || 'Untitled',
        link: i.link || '#',
        date: i.date || i.pubDate || null,
        summary: i.summary || i.description || '',
      })
    );
    const mvcaList = Array.isArray(mvca?.items) ? mvca.items : mvca?.notice ? [mvca.notice] : [];
    mvcaList.forEach((i: any, idx: number) => {
      if (!i?.title && !i?.headline && !i?.summary) return;
      rawOut.push({
        id: `mvca-${idx}`,
        category: 'mvca',
        source: 'Maitland Valley CA',
        title: i.title || i.headline || 'Watershed Advisory',
        link: i.link || i.url || 'https://www.mvca.on.ca/',
        date: i.date || i.issued || null,
        summary: i.summary || i.message || '',
      });
    });

    rawOut.sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));

    // Strictly deduplicate across all 5 feeds by normalized title & link
    const seenTitles = new Set<string>();
    const seenLinks = new Set<string>();
    const deduped: NewsItem[] = [];
    for (const item of rawOut) {
      const nt = normTitle(item.title);
      const nl = (item.link || '').trim().toLowerCase();
      if ((nt && seenTitles.has(nt)) || (nl && nl !== '#' && seenLinks.has(nl))) continue;
      if (nt) seenTitles.add(nt);
      if (nl && nl !== '#') seenLinks.add(nl);
      deduped.push(item);
    }

    setItems(deduped);
    setErrors(failed);
    setUpdatedAt(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (category !== 'all' && i.category !== category) return false;
      if (!q) return true;
      return `${i.title} ${i.summary} ${i.source}`.toLowerCase().includes(q);
    });
  }, [items, category, query]);

  const counts = useMemo(() => {
    const c: Record<NewsCategory, number> = { all: items.length, local: 0, sports: 0, municipal: 0, crop: 0, mvca: 0 };
    items.forEach((i) => {
      c[i.category]++;
    });
    return c;
  }, [items]);

  const [lead, ...rest] = filtered;
  const visibleRest = expanded || query.trim() || category !== 'all' ? rest : rest.slice(0, 6);

  return (
    <section className="np-card p-5 sm:p-6 space-y-5">
      {/* Masthead */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--np-accent)' }}>
            <Newspaper className="w-4 h-4" />
            <span>Unified News, Sports, Municipal &amp; Ag Feed</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">North Perth News &amp; Notices</h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--np-muted)' }}>
            Listowel Banner • Blackburn • Wellington Advertiser • CBC KW • North Perth • Cyclones • Farmtario • Field Crop News • MVCA
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          {updatedAt && (
            <span className="text-xs font-mono" style={{ color: 'var(--np-muted)' }}>
              {updatedAt.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}
            </span>
          )}
          {onOpenRoadsModal && (
            <button
              type="button"
              onClick={onOpenRoadsModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: 'var(--np-amber-soft)',
                borderColor: 'var(--np-amber-border)',
                color: 'var(--np-amber-ink)',
              }}
            >
              <Construction className="w-3.5 h-3.5" />
              <span>Road Closures</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search & Category Pills */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--np-muted)' }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search news, Cyclones, notices, crops…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm focus:outline-none"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'local', 'sports', 'municipal', 'crop', 'mvca'] as NewsCategory[]).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors"
                style={
                  active
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }
                }
              >
                {cat === 'sports' && <Trophy className="w-3 h-3" />}
                {cat === 'municipal' && <Landmark className="w-3 h-3" />}
                {cat === 'crop' && <Sprout className="w-3 h-3" />}
                {cat === 'mvca' && <Waves className="w-3 h-3" />}
                <span>{CAT_LABELS[cat]}</span>
                <span className="opacity-75 font-mono text-[11px]">{counts[cat]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errors.length > 0 && (
        <p className="text-xs" style={{ color: 'var(--np-amber-ink)' }}>
          Unavailable right now: {errors.join(', ')}
        </p>
      )}

      {/* Loading state */}
      {loading && items.length === 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-32 rounded-xl border animate-pulse"
              style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)' }}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <div className="np-well p-6 text-center text-sm" style={{ color: 'var(--np-muted)' }}>
          No stories match your filter right now. Try switching back to <strong>All Stories</strong>.
        </div>
      )}

      {/* Featured Lead Story */}
      {lead && (
        <a
          href={lead.link}
          target="_blank"
          rel="noopener noreferrer"
          className="block p-5 rounded-2xl border transition-all hover:-translate-y-0.5 hover:shadow-md"
          style={{
            background: 'linear-gradient(135deg, var(--np-surface) 0%, var(--np-accent-soft) 100%)',
            borderColor: 'var(--np-accent-border)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span
              className="px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--np-surface)',
                borderColor: 'var(--np-accent-border)',
                color: 'var(--np-accent-ink)',
              }}
            >
              {lead.source}
            </span>
            {lead.badge && (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-extrabold"
                style={{ backgroundColor: 'var(--np-amber-soft)', color: 'var(--np-amber-ink)' }}
              >
                {lead.badge}
              </span>
            )}
            <span className="text-xs font-mono" style={{ color: 'var(--np-muted)' }}>
              {fmtDate(lead.date)}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold leading-snug">{lead.title}</h3>
          {lead.summary && (
            <p className="mt-2 text-sm leading-relaxed max-w-3xl" style={{ color: 'var(--np-muted)' }}>
              {lead.summary}
            </p>
          )}
          <div className="mt-3 inline-flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--np-accent)' }}>
            <span>Read full story</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </div>
        </a>
      )}

      {/* Article Grid */}
      {visibleRest.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleRest.map((item) => (
            <a
              key={item.id}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="np-well p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 hover:shadow-sm"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide truncate" style={{ color: 'var(--np-accent-ink)' }}>
                    {item.source}
                  </span>
                  <span className="text-[11px] font-mono flex-shrink-0" style={{ color: 'var(--np-muted)' }}>
                    {fmtDate(item.date)}
                  </span>
                </div>
                <h4 className="text-sm font-bold leading-snug line-clamp-3">{item.title}</h4>
                {item.summary && (
                  <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--np-muted)' }}>
                    {item.summary}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t flex items-center justify-between text-[11px] font-semibold" style={{ borderColor: 'var(--np-border)', color: 'var(--np-accent)' }}>
                <span>Open article</span>
                <ExternalLink className="w-3 h-3" />
              </div>
            </a>
          ))}
        </div>
      )}

      {/* Expand / Collapse toggle when viewing All Stories without search */}
      {!query.trim() && category === 'all' && rest.length > 6 && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
              color: 'var(--np-ink)',
            }}
          >
            <span>{expanded ? 'Show fewer stories' : `Show all ${filtered.length} stories`}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}
    </section>
  );
};
