import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Newspaper, RefreshCw, Search, ExternalLink, Trophy, Landmark, Sprout, Waves } from 'lucide-react';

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

const CAT_META: Record<NewsCategory, { label: string; color: string }> = {
  all: { label: 'All stories', color: 'border-cyan-500/60 bg-cyan-500 text-black' },
  local: { label: 'Local News', color: 'border-sky-500/50 bg-sky-950/70 text-sky-200' },
  sports: { label: 'Cyclones & Sports', color: 'border-amber-500/50 bg-amber-950/70 text-amber-200' },
  municipal: { label: 'Municipal', color: 'border-emerald-500/50 bg-emerald-950/70 text-emerald-200' },
  crop: { label: 'Farm & Crops', color: 'border-lime-500/50 bg-lime-950/70 text-lime-200' },
  mvca: { label: 'MVCA Watershed', color: 'border-teal-500/50 bg-teal-950/70 text-teal-200' },
};

const SOURCE_BADGE: Record<Exclude<NewsCategory, 'all'>, string> = {
  local: 'bg-sky-950/90 border-sky-500/40 text-sky-300',
  sports: 'bg-amber-950/90 border-amber-500/40 text-amber-300',
  municipal: 'bg-emerald-950/90 border-emerald-500/40 text-emerald-300',
  crop: 'bg-lime-950/90 border-lime-500/40 text-lime-300',
  mvca: 'bg-teal-950/90 border-teal-500/40 text-teal-300',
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

export const NewsPortalView: React.FC = () => {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<NewsCategory>('all');
  const [query, setQuery] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const out: NewsItem[] = [];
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
        out.push({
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
        out.push({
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
    const munList = Array.isArray(municipal?.items) ? municipal.items : Array.isArray(municipal?.notices) ? municipal.notices : [];
    munList.forEach((i: any, idx: number) =>
      out.push({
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
      out.push({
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
      out.push({
        id: `mvca-${idx}`,
        category: 'mvca',
        source: 'Maitland Valley CA',
        title: i.title || i.headline || 'Watershed Advisory',
        link: i.link || i.url || 'https://www.mvca.on.ca/',
        date: i.date || i.issued || null,
        summary: i.summary || i.message || '',
      });
    });

    out.sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
    setItems(out);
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
    items.forEach((i) => { c[i.category]++; });
    return c;
  }, [items]);

  const [lead, ...rest] = filtered;

  return (
    <div className="w-full h-full overflow-y-auto bg-slate-950 text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Masthead */}
        <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900/95 to-cyan-950/40 p-5 sm:p-7 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-cyan-400 text-xs font-mono tracking-widest uppercase">
                <Newspaper className="w-4 h-4" />
                <span>North Perth Oracle · Listowel · Perth County</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">News Portal</h2>
              <p className="text-sm text-slate-400">
                Live headlines from Listowel Banner, Blackburn News, Wellington Advertiser, CBC KW, North Perth, Perth County, Cyclones sports, Farmtario, Field Crop News &amp; MVCA.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {updatedAt && (
                <span className="text-xs text-slate-400 font-mono">
                  Updated {updatedAt.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}
                </span>
              )}
              <button
                type="button"
                onClick={loadAll}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/50 bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Search & Category Pills */}
          <div className="mt-5 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Listowel news, sports, notices..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-700 bg-slate-950/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'local', 'sports', 'municipal', 'crop', 'mvca'] as NewsCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                    category === cat
                      ? CAT_META[cat].color
                      : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {cat === 'sports' && <Trophy className="w-3 h-3" />}
                  {cat === 'municipal' && <Landmark className="w-3 h-3" />}
                  {cat === 'crop' && <Sprout className="w-3 h-3" />}
                  {cat === 'mvca' && <Waves className="w-3 h-3" />}
                  <span>{CAT_META[cat].label}</span>
                  <span className="opacity-70 font-mono text-[11px]">{counts[cat]}</span>
                </button>
              ))}
            </div>
          </div>

          {errors.length > 0 && (
            <p className="mt-3 text-xs text-amber-300/80">
              Unavailable right now: {errors.join(', ')}
            </p>
          )}
        </div>

        {/* Loading state */}
        {loading && items.length === 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-40 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty state */}
        {!loading && filtered.length === 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400 text-sm">
            No stories match your filter right now. Try switching back to <strong>All stories</strong> or clicking <strong>Refresh</strong>.
          </div>
        )}

        {/* Featured Lead Story */}
        {lead && (
          <a
            href={lead.link}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-2xl border border-slate-700/80 bg-gradient-to-br from-slate-900 to-slate-900/70 hover:border-cyan-500/70 p-6 transition-all shadow-xl group"
          >
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider ${SOURCE_BADGE[lead.category]}`}>
                {lead.source}
              </span>
              {lead.badge && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-extrabold">{lead.badge}</span>
              )}
              <span className="text-xs text-slate-400 font-mono">{fmtDate(lead.date)}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-white group-hover:text-cyan-300 transition-colors leading-snug">
              {lead.title}
            </h3>
            {lead.summary && (
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-3xl">{lead.summary}</p>
            )}
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400">
              Read full story <ExternalLink className="w-3.5 h-3.5" />
            </div>
          </a>
        )}

        {/* Article Grid */}
        {rest.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {rest.map((item) => (
              <a
                key={item.id}
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/75 hover:bg-slate-900 hover:border-cyan-500/50 p-4 transition-all group"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide truncate ${SOURCE_BADGE[item.category]}`}>
                    {item.source}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono flex-shrink-0">{fmtDate(item.date)}</span>
                </div>
                <h4 className="text-sm sm:text-[15px] font-bold text-slate-100 group-hover:text-cyan-300 transition-colors leading-snug line-clamp-3">
                  {item.title}
                </h4>
                {item.summary && (
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed line-clamp-3 flex-1">{item.summary}</p>
                )}
                <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-semibold text-cyan-400/90">
                  <span>Open article</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
