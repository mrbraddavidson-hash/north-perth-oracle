import React, { useEffect, useState } from 'react';
import {
  Sun,
  Sunrise,
  Sunset,
  Flame,
  Beef,
  Fuel,
  Newspaper,
  Radio,
  Trash2,
  Hospital,
  Phone,
  ExternalLink,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import {
  getListowelDaylight,
  formatLocalClock,
  formatDuration,
} from '../services/sun';
import {
  fetchBrusselsLivestockReport,
  fetchLocalNews,
  fetchFuelBenchmarks,
  fetchOntarioRetailFuel,
  getElmaLandfillStatus,
  FuelBenchmark,
} from '../services/local';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';

// 1. Daylight & Chore Clock (Listowel)
export const DaylightCard: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const info = getListowelDaylight(now);

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Sun className="w-5 h-5 text-amber-400" />
          <span>Daylight & Chore Clock</span>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-semibold">
          {info.isDaylight
            ? `${formatDuration(info.remainingMinutes)} daylight left`
            : 'After sunset'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-center">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="inline-flex items-center gap-1 text-xs text-slate-400">
            <Sunrise className="w-3.5 h-3.5 text-amber-300" /> Sunrise
          </div>
          <div className="text-base sm:text-lg font-bold text-white mt-1">
            {formatLocalClock(info.sunrise)}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="inline-flex items-center gap-1 text-xs text-slate-400">
            <Sunset className="w-3.5 h-3.5 text-orange-400" /> Sunset
          </div>
          <div className="text-base sm:text-lg font-bold text-white mt-1">
            {formatLocalClock(info.sunset)}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="inline-flex items-center gap-1 text-xs text-slate-400">
            <Flame className="w-3.5 h-3.5 text-rose-400" /> Burn Cutoff
          </div>
          <div className="text-base sm:text-lg font-bold text-amber-300 mt-1">
            {formatLocalClock(info.burnCutoff)}
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Total daylight today: {formatDuration(info.dayLengthMinutes)}. North Perth rural burn permits end 2 hours before sunset.
      </p>
    </section>
  );
};

// 2. Brussels Livestock & Ontario Cattle/Hog Market Reports
export const BrusselsLivestockCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchBrusselsLivestockReport, 60 * 60 * 1000);

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Beef className="w-5 h-5 text-amber-400" />
          <span>Brussels Livestock — Weekly Report</span>
        </div>
        <a
          href="https://www.brusselslivestock.ca/market-report/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
        >
          Full Price Table <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {!data ? (
        <p className="text-sm text-slate-400">
          {failed ? 'Brussels Livestock report unavailable right now.' : 'Loading latest Brussels sale report…'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {(data.weekEnding || data.receipts) && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-sm">
              {data.weekEnding && <div className="font-bold text-amber-300">{data.weekEnding}</div>}
              {data.receipts && <div className="text-slate-300 text-xs mt-0.5">{data.receipts}</div>}
            </div>
          )}

          {data.days.length > 0 && (
            <ul className="space-y-2">
              {data.days.map((line, i) => (
                <li
                  key={i}
                  className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-slate-200 leading-relaxed"
                >
                  {line}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <a
              href="https://www.ontariobeef.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white"
            >
              Beef Farmers of Ontario <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://www.ontariopork.on.ca/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white"
            >
              Ontario Pork <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <UpdatedStamp at={updatedAt ?? data.checkedAt} />
        </div>
      )}
    </section>
  );
};

// 3. Ontario Retail Pump Prices + Wholesale Farm Fuel Benchmarks
export const FuelBenchmarksCard: React.FC<{ usdCadRate: number | null }> = ({ usdCadRate }) => {
  const { data: retail, updatedAt: retailUpdated } = usePolled(fetchOntarioRetailFuel, 6 * 60 * 60 * 1000);
  const [fuels, setFuels] = useState<FuelBenchmark[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchFuelBenchmarks(usdCadRate).then((list) => {
      if (!alive) return;
      setFuels(list);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [usdCadRate]);

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Fuel className="w-5 h-5 text-sky-400" />
          <span>Ontario Pump Prices & Farm Fuel</span>
        </div>
        <a
          href="https://www.gasbuddy.com/gasprices/ontario/listowel"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300"
        >
          Listowel GasBuddy <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Official Ontario Weekly Retail Pump Prices (taxes included) */}
      {retail && retail.fuels.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-slate-300">
              Retail Pump Average (London / Southern ON • taxes included)
            </span>
            <span>Survey {retail.surveyDate}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {retail.fuels.map((item) => {
              const chg = item.weekChangeCents;
              const up = chg !== null && chg > 0;
              const down = chg !== null && chg < 0;
              return (
                <div
                  key={item.key}
                  className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-1"
                >
                  <div className="text-sm font-bold text-white">{item.label}</div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-bold text-emerald-300">
                      {item.londonCentsPerL.toFixed(1)}¢
                      <span className="text-xs font-normal text-slate-400">/L</span>
                    </span>
                    {chg !== null && (
                      <span
                        className={`text-xs font-semibold ${
                          up ? 'text-rose-400' : down ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {chg > 0 ? '+' : ''}
                        {chg.toFixed(1)}¢ wk
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Southern ON avg: {item.southernAvgCentsPerL.toFixed(1)}¢/L
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Wholesale Futures (before local tax/rack) */}
      {loading ? (
        <p className="text-sm text-slate-400">Loading wholesale fuel benchmarks…</p>
      ) : fuels.length > 0 ? (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-400">
            Live Wholesale Futures (before local tax & rack)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {fuels.map((f) => {
              const up = f.changePercent >= 0;
              return (
                <div
                  key={f.symbol}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1"
                >
                  <div className="text-sm font-bold text-white">{f.label}</div>
                  <div className="text-xs text-slate-400">{f.sublabel}</div>
                  <div className="flex items-baseline justify-between pt-1">
                    <div className="text-base font-bold text-sky-300">
                      {f.cadPerLitre !== null
                        ? `$${f.cadPerLitre.toFixed(2)} CAD/L`
                        : `$${f.usdPrice.toFixed(2)}`}
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                        up ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {up ? '+' : ''}
                      {f.changePercent.toFixed(2)}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    ${f.usdPrice.toFixed(2)} {f.usdUnit}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <UpdatedStamp at={retailUpdated ?? retail?.checkedAt} />
    </section>
  );
};

// 4. Local News & Perth County Advisories
export const LocalNewsCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchLocalNews, 15 * 60 * 1000);

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center gap-2 text-base font-bold text-white">
        <Newspaper className="w-5 h-5 text-emerald-400" />
        <span>Perth County & Listowel News</span>
      </div>

      {!data ? (
        <p className="text-sm text-slate-400">
          {failed ? 'Local news feeds unavailable right now.' : 'Loading Perth County & Listowel headlines…'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {data.items.slice(0, 6).map((item, idx) => (
            <a
              key={idx}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block p-3.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
                <span className="font-semibold text-emerald-400">{item.source}</span>
                <span>
                  {new Date(item.date).toLocaleDateString('en-CA', {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'America/Toronto',
                  })}
                </span>
              </div>
              <div className="text-sm font-bold text-white leading-snug">{item.title}</div>
              {item.summary && (
                <p className="text-xs text-slate-400 mt-1 line-clamp-2">{item.summary}</p>
              )}
            </a>
          ))}
          <UpdatedStamp at={updatedAt ?? data.checkedAt} />
        </div>
      )}
    </section>
  );
};

// 5. North Perth Landfill & Town Services
export const TownServicesCard: React.FC = () => {
  const elma = getElmaLandfillStatus();

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center gap-2 text-base font-bold text-white">
        <Trash2 className="w-5 h-5 text-emerald-400" />
        <span>Landfill & Local Services</span>
      </div>

      <div className="space-y-3">
        {/* Elma Landfill */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">Elma Landfill (Atwood)</span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md border ${
                elma.open
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {elma.label}
            </span>
          </div>
          <div className="text-xs text-slate-300">7080 Road 166 • {elma.nextNote}</div>
          <div className="text-[11px] text-slate-400">
            Tue–Fri 8:30 AM–1:00 PM (closed Tue after holiday Mon) • Sat 8:30 AM–2:00 PM • Wallace Landfill is permanently closed.
          </div>
          <a
            href="https://www.northperth.ca/en/living-here/landfill-and-recycling.aspx"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 font-medium pt-0.5"
          >
            North Perth Landfill & Holiday Schedule <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Listowel Memorial Hospital & Town Office */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Hospital className="w-4 h-4 text-rose-400" />
              <span>Listowel Memorial Hospital</span>
            </div>
            <div className="text-xs text-slate-400">255 Elizabeth St E, Listowel</div>
            <a
              href="tel:5192913120"
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-semibold"
            >
              <Phone className="w-3 h-3" /> 519-291-3120
            </a>
          </div>

          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="text-sm font-bold text-white">North Perth Town Office</div>
            <div className="text-xs text-slate-400">330 Wallace Ave N, Listowel</div>
            <a
              href="tel:5192912950"
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-semibold"
            >
              <Phone className="w-3 h-3" /> 519-291-2950
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};

// 6. Local Fire Radio Scanner
export const FireScannerCard: React.FC = () => {
  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center gap-2 text-base font-bold text-white">
        <Radio className="w-5 h-5 text-amber-400" />
        <span>Local Fire Radio & Scanner</span>
      </div>

      <p className="text-xs text-slate-400">
        Perth & Huron County have no active online Broadcastify streams right now. Nearest live fire stream:
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <a
          href="https://www.broadcastify.com/listen/feed/45215"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500/60 transition-colors"
        >
          <div>
            <div className="text-sm font-bold text-white">Bruce County Fire & Services</div>
            <div className="text-xs text-emerald-400">Live Stream (Walkerton / Teeswater)</div>
          </div>
          <ExternalLink className="w-4 h-4 text-amber-400 flex-shrink-0" />
        </a>

        <a
          href="https://www.broadcastify.com/listen/stid/109"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-600 transition-colors"
        >
          <div>
            <div className="text-sm font-bold text-white">All Ontario Live Feeds</div>
            <div className="text-xs text-slate-400">Broadcastify Ontario Directory</div>
          </div>
          <ExternalLink className="w-4 h-4 text-slate-400 flex-shrink-0" />
        </a>
      </div>

      <div className="text-xs text-slate-400 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
        <strong className="text-slate-200">For a Handheld VHF Scanner:</strong> North Perth / Perth County Mutual Aid Fire Dispatch{' '}
        <span className="text-amber-300 font-semibold">154.680 MHz</span> (PL 107.2) • Fireground{' '}
        <span className="text-amber-300 font-semibold">158.430 MHz</span>. OPP & EMS are encrypted across Ontario.
      </div>
    </section>
  );
};
