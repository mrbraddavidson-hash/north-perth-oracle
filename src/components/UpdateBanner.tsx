import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

// Each build writes /version.json with its own id (see vite.config.ts). A page left open across a deploy
// keeps running the old code, so check now and then and offer a refresh when a newer build is live.
const CHECK_EVERY_MS = 10 * 60 * 1000;

export function UpdateBanner() {
  const [newer, setNewer] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (newer) return;
    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/version.json', { cache: 'no-store' });
        if (!res.ok) return; // not there in local dev
        const { build } = (await res.json()) as { build?: string };
        if (!stopped && build && build !== __BUILD_ID__) setNewer(true);
      } catch {
        // offline or a blip; try again later
      }
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [newer]);

  if (!newer || dismissed) return null;
  return (
    <div
      role="status"
      className="fixed top-14 md:top-16 left-3 right-3 mx-auto w-fit z-[2000] flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-lg bg-slate-900/95 border border-cyan-500/50 shadow-2xl text-xs sm:text-sm text-slate-100 backdrop-blur-md"
    >
      <span>A newer version of this page is ready.</span>
      <button
        onClick={() => window.location.reload()}
        className="flex items-center gap-1 px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Refresh
      </button>
      <button onClick={() => setDismissed(true)} aria-label="Not now" className="p-1 rounded text-slate-400 hover:text-white">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
