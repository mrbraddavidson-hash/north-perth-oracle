// Real-time sports scoreboard proxy (NHL, NFL, NBA, MLB) via ESPN public scoreboard JSON.
// Prioritizes LIVE games and Canadian / Great Lakes teams (TOR, OTT, MTL, BUF, DET, etc.).
// Cached per isolate for 45 seconds so scores stay fresh without hammering upstream.

import { getCorsHeaders } from '../_lib/cors';

interface ScoreGame {
  id: string;
  league: 'NHL' | 'NFL' | 'NBA' | 'MLB';
  state: 'in' | 'post' | 'pre';
  statusText: string;
  awayTeam: string;
  awayScore: string;
  homeTeam: string;
  homeScore: string;
  isLocal: boolean;
}

const FEEDS: { league: ScoreGame['league']; url: string }[] = [
  { league: 'NHL', url: 'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard' },
  { league: 'NFL', url: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard' },
  { league: 'NBA', url: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard' },
  { league: 'MLB', url: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard' },
];

const LOCAL_TEAMS: Record<ScoreGame['league'], Set<string>> = {
  NHL: new Set(['TOR', 'OTT', 'MTL', 'WPG', 'CGY', 'EDM', 'VAN', 'BUF', 'DET']),
  NFL: new Set(['BUF', 'DET', 'GB', 'PIT']),
  NBA: new Set(['TOR', 'DET', 'CLE']),
  MLB: new Set(['TOR', 'DET', 'CLE']),
};

let cache: { at: number; body: string } | null = null;
const CACHE_TTL_MS = 45_000;

export const onRequestGet: PagesFunction = async ({ request }) => {
  const cors = getCorsHeaders(request);
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return new Response(cache.body, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=30',
        ...cors,
      },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const results = await Promise.allSettled(
      FEEDS.map(async (f) => {
        const res = await fetch(f.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'NorthPerthOracle/1.0' },
        });
        if (!res.ok) return [] as ScoreGame[];
        const data = (await res.json()) as any;
        const events = Array.isArray(data?.events) ? data.events : [];
        const localSet = LOCAL_TEAMS[f.league];

        return events
          .map((e: any): ScoreGame | null => {
            const comp = e?.competitions?.[0];
            const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
            const home = competitors.find((c: any) => c?.homeAway === 'home');
            const away = competitors.find((c: any) => c?.homeAway === 'away');
            if (!home || !away) return null;

            const rawState = e?.status?.type?.state;
            const state: ScoreGame['state'] =
              rawState === 'in' ? 'in' : rawState === 'post' ? 'post' : 'pre';
            const statusText = String(e?.status?.type?.shortDetail || '').trim();

            // Skip undated TBD placeholder games (e.g. off-season MLB schedule)
            if (state === 'pre' && (!statusText || statusText === 'TBD')) return null;

            const awayTeam = String(away?.team?.abbreviation || away?.team?.shortDisplayName || '');
            const homeTeam = String(home?.team?.abbreviation || home?.team?.shortDisplayName || '');
            if (!awayTeam || !homeTeam) return null;

            return {
              id: `${f.league}-${e.id}`,
              league: f.league,
              state,
              statusText: statusText || (state === 'in' ? 'LIVE' : state === 'post' ? 'Final' : ''),
              awayTeam,
              awayScore: String(away?.score ?? ''),
              homeTeam,
              homeScore: String(home?.score ?? ''),
              isLocal: localSet.has(awayTeam) || localSet.has(homeTeam),
            };
          })
          .filter((g: ScoreGame | null): g is ScoreGame => Boolean(g));
      })
    );

    const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));

    // Sort: LIVE first, then local/Canadian teams, then Final, then Upcoming
    const stateRank = (s: ScoreGame['state']) => (s === 'in' ? 0 : s === 'post' ? 1 : 2);
    all.sort((a, b) => {
      const sr = stateRank(a.state) - stateRank(b.state);
      if (sr !== 0) return sr;
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      return 0;
    });

    const games = all.slice(0, 32);
    const body = JSON.stringify({ updatedAt: new Date(now).toISOString(), games });
    cache = { at: now, body };

    return new Response(body, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=30',
        ...cors,
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err), games: [] }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
    });
  } finally {
    clearTimeout(timer);
  }
};
