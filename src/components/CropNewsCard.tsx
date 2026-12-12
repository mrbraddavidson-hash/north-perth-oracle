import React from 'react';
import { Newspaper, ExternalLink } from 'lucide-react';
import { fetchCropNews } from '../services/agri';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';

const REFRESH_MS = 60 * 60 * 1000;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' });

// Latest posts from Field Crop News, the Ontario field crop specialists' site.
export const CropNewsCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchCropNews, REFRESH_MS);

  return (
    <div className="p-3 rounded bg-slate-900/90 border border-slate-700 shadow-sm space-y-2">
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Newspaper className="w-3.5 h-3.5 text-lime-400" />
          Ontario field crop news
        </span>
        <a
          href="https://fieldcropnews.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-[9px] text-slate-400 hover:text-lime-300"
          title="Field Crop News"
        >
          SITE <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {!data ? (
        <p className="text-[10px] text-slate-400">{failed ? 'Field Crop News unavailable right now.' : 'Loading Field Crop News…'}</p>
      ) : (
        <div className="space-y-1">
          {data.map((p) => (
            <a
              key={p.link}
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block px-2 py-1.5 rounded border border-slate-800 bg-black/30 hover:border-lime-500/50 text-[10px]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-white font-bold leading-snug">{p.title}</span>
                <span className="shrink-0 text-[9px] text-slate-500">{formatDate(p.date)}</span>
              </div>
            </a>
          ))}
        </div>
      )}
      <UpdatedStamp at={updatedAt} />
    </div>
  );
};
