import React, { useState } from 'react';
import {
  Zap,
  Bus,
  Flame,
  Trash2,
  Construction,
  Trophy,
  Calendar,
  Phone,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Recycle,
} from 'lucide-react';
import { fetchHydroOutages, fetchSchoolBusStatus } from '../services/api';
import { fetchBurnBanStatus } from '../services/agri';
import {
  fetchLocalSports,
  getElmaLandfillStatus,
  getNextGarbagePickup,
  NORTH_PERTH_GARBAGE_ZONES,
  NorthPerthGarbageZoneId,
} from '../services/local';
import { usePolled } from '../hooks/usePolled';
import { UpdatedStamp } from './UpdatedStamp';

const GARBAGE_ZONE_STORAGE_KEY = 'np_garbage_zone';

// 1. Live Local Status Strip for the Home ("Today") Screen
export const HomeLocalStatusStrip: React.FC<{
  onJumpToLocal: () => void;
  onOpenRoadsModal: () => void;
}> = ({ onJumpToLocal, onOpenRoadsModal }) => {
  const { data: outages } = usePolled(fetchHydroOutages, 5 * 60 * 1000);
  const { data: buses } = usePolled(fetchSchoolBusStatus, 5 * 60 * 1000);
  const { data: burn } = usePolled(fetchBurnBanStatus, 30 * 60 * 1000);
  const elma = getElmaLandfillStatus();

  const outageCount = outages?.outages.length ?? 0;
  const busAlertCount = buses?.alerts.filter((a) => a.nearListowel).length ?? 0;
  const hasFireBan = burn?.status === 'BAN';

  return (
    <div className="flex flex-wrap gap-2">
      {/* Power Outages */}
      <button
        onClick={onJumpToLocal}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
          outageCount > 0
            ? 'bg-amber-950/70 border-amber-500/60 text-amber-200'
            : 'bg-slate-900 border-slate-800 text-emerald-300 hover:border-slate-700'
        }`}
      >
        <Zap className="w-3.5 h-3.5" />
        <span>
          {!outages ? 'Power…' : outageCount === 0 ? 'Power OK' : `${outageCount} Power Outage${outageCount > 1 ? 's' : ''}`}
        </span>
      </button>

      {/* School Buses */}
      <button
        onClick={onJumpToLocal}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
          busAlertCount > 0
            ? 'bg-rose-950/70 border-rose-500/60 text-rose-200'
            : 'bg-slate-900 border-slate-800 text-emerald-300 hover:border-slate-700'
        }`}
      >
        <Bus className="w-3.5 h-3.5" />
        <span>
          {!buses ? 'Buses…' : busAlertCount === 0 ? 'Buses Normal' : `${busAlertCount} Local Bus Alert${busAlertCount > 1 ? 's' : ''}`}
        </span>
      </button>

      {/* Fire Ban */}
      <button
        onClick={onJumpToLocal}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
          hasFireBan
            ? 'bg-rose-950/80 border-rose-500 text-rose-200'
            : 'bg-slate-900 border-slate-800 text-emerald-300 hover:border-slate-700'
        }`}
      >
        <Flame className="w-3.5 h-3.5" />
        <span>{!burn ? 'Fire Ban…' : hasFireBan ? 'FIRE BAN ACTIVE' : 'No Fire Ban'}</span>
      </button>

      {/* Elma Landfill */}
      <button
        onClick={onJumpToLocal}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
          elma.open
            ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
        }`}
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Elma Landfill: {elma.label}</span>
      </button>

      {/* Road Closures */}
      <button
        onClick={onOpenRoadsModal}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-slate-900 border-amber-500/40 text-amber-200 hover:bg-amber-950/40 text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
      >
        <Construction className="w-3.5 h-3.5" />
        <span>Road Closures</span>
      </button>
    </div>
  );
};

// 2. North Perth Garbage & Recycling Reminder
export const GarbageReminderCard: React.FC = () => {
  const [zoneId, setZoneId] = useState<NorthPerthGarbageZoneId>(() => {
    try {
      const saved = localStorage.getItem(GARBAGE_ZONE_STORAGE_KEY) as NorthPerthGarbageZoneId | null;
      if (saved && NORTH_PERTH_GARBAGE_ZONES.some((z) => z.id === saved)) return saved;
    } catch {}
    return 'listowel-n';
  });

  const zone = NORTH_PERTH_GARBAGE_ZONES.find((z) => z.id === zoneId) ?? NORTH_PERTH_GARBAGE_ZONES[0];
  const next = getNextGarbagePickup(zone);

  const selectZone = (id: NorthPerthGarbageZoneId) => {
    setZoneId(id);
    try {
      localStorage.setItem(GARBAGE_ZONE_STORAGE_KEY, id);
    } catch {}
  };

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Recycle className="w-5 h-5 text-emerald-400" />
          <span>Garbage & Recycling Day</span>
        </div>
        <a
          href="https://www.northperth.ca/en/living-here/garbage-and-recycling.aspx"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
        >
          BRA Calendar <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {NORTH_PERTH_GARBAGE_ZONES.map((z) => (
          <button
            key={z.id}
            onClick={() => selectZone(z.id)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left cursor-pointer transition-colors ${
              z.id === zone.id
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {z.label}
          </button>
        ))}
      </div>

      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-white">Next Pickup: {next.dateLabel}</span>
          <span className="text-xs font-semibold text-emerald-300">{next.countdown}</span>
        </div>
        <div className="text-xs text-slate-400">
          {zone.areas} • Place Black (garbage) & Blue (recycling) wheelie bins out by <strong>7:00 AM</strong>.
        </div>
        <div className="text-[11px] text-slate-500 pt-1">
          Overflow recycling depots: Steve Kerr Memorial Complex, Listowel Public Works Yard, Elma Landfill, Elma Logan Rec Complex. Holiday weeks (Christmas / New Year&apos;s) may shift — check BRA calendar.
        </div>
      </div>
    </section>
  );
};

// 3. Listowel Cyclones & Local Sports
export const LocalSportsCard: React.FC = () => {
  const { data, failed, updatedAt } = usePolled(fetchLocalSports, 30 * 60 * 1000);

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Trophy className="w-5 h-5 text-amber-400" />
          <span>Listowel Cyclones & Local Sports</span>
        </div>
        <a
          href="https://cyclones.gohl.ca/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
        >
          Cyclones Schedule <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {!data ? (
        <p className="text-sm text-slate-400">
          {failed ? 'Local sports feed unavailable right now.' : 'Loading latest Listowel Cyclones & local sports…'}
        </p>
      ) : (
        <div className="space-y-2">
          {data.items.slice(0, 5).map((item, i) => (
            <a
              key={i}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500/50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-0.5">
                <span className={item.isCyclones ? 'font-bold text-amber-300' : 'text-slate-400'}>
                  {item.isCyclones ? 'Listowel Cyclones / Local' : 'Midwestern Sports'}
                </span>
                <span className="text-slate-400">
                  {new Date(item.date).toLocaleDateString('en-CA', {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'America/Toronto',
                  })}
                </span>
              </div>
              <div className="text-sm font-semibold text-white leading-snug">{item.title}</div>
            </a>
          ))}
          <UpdatedStamp at={updatedAt ?? data.checkedAt} />
        </div>
      )}
    </section>
  );
};

// 4. Community Events, Arenas & Rec Centres
export const CommunityRecCard: React.FC = () => {
  const links = [
    {
      name: 'Steve Kerr Memorial Complex (Listowel)',
      sub: 'Public skating, shinny & ice schedules • 965 Binning St W',
      url: 'https://www.northperth.ca/en/explore-and-play/arenas-and-skating.aspx',
    },
    {
      name: 'Elma Logan Recreation Complex (Monkton)',
      sub: 'Arena, hall & community programs • 200 Nelson St',
      url: 'https://www.northperth.ca/en/explore-and-play/arenas-and-skating.aspx',
    },
    {
      name: 'North Perth Events Calendar',
      sub: 'Council meetings, markets & community events',
      url: 'https://www.northperth.ca/en/explore-and-play/events-and-festivals.aspx',
    },
    {
      name: 'North Perth Public Library',
      sub: 'Listowel, Atwood & Monkton branches',
      url: 'https://www.northperth.ca/en/explore-and-play/library.aspx',
    },
  ];

  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center gap-2 text-base font-bold text-white">
        <Calendar className="w-5 h-5 text-sky-400" />
        <span>Arenas, Events & Community</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {links.map((l) => (
          <a
            key={l.name}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-500/50 transition-colors"
          >
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">{l.name}</div>
              <div className="text-xs text-slate-400">{l.sub}</div>
            </div>
            <ExternalLink className="w-4 h-4 text-sky-400 flex-shrink-0" />
          </a>
        ))}
      </div>
    </section>
  );
};

// 5. Verified North Perth Quick-Call Directory (Tap-to-Call)
const QUICK_CONTACTS = [
  { label: 'North Perth After-Hours Emergency', sub: 'Urgent roads, water & sewer', phone: '519-291-2940', urgent: true },
  { label: 'Hydro One Power Outages', sub: '24/7 outage reporting', phone: '1-800-434-1235', urgent: true },
  { label: 'Enbridge Gas Emergency', sub: 'Smell gas / line strike', phone: '1-866-763-5427', urgent: true },
  { label: 'Listowel Memorial Hospital', sub: '255 Elizabeth St E', phone: '519-291-3120', urgent: false },
  { label: 'OPP Non-Emergency', sub: 'Perth County Detachment', phone: '1-888-310-1122', urgent: false },
  { label: 'North Perth Town Office', sub: '330 Wallace Ave N', phone: '519-291-2950', urgent: false },
  { label: 'Bluewater Recycling (BRA)', sub: 'Missed bin / pickup issues', phone: '1-800-265-9799', urgent: false },
];

export const QuickCallCard: React.FC = () => {
  return (
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Phone className="w-5 h-5 text-emerald-400" />
          <span>North Perth Quick-Call Numbers</span>
        </div>
        <span className="text-xs text-rose-300 font-semibold">Emergency: 911</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {QUICK_CONTACTS.map((c) => (
          <a
            key={c.phone}
            href={`tel:${c.phone.replace(/[^0-9]/g, '')}`}
            className={`p-3 rounded-xl border flex flex-col justify-between transition-colors ${
              c.urgent
                ? 'bg-rose-950/25 border-rose-500/40 hover:border-rose-400'
                : 'bg-slate-950 border-slate-800 hover:border-emerald-500/50'
            }`}
          >
            <div>
              <div className="text-sm font-bold text-white leading-snug">{c.label}</div>
              <div className="text-xs text-slate-400">{c.sub}</div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300 mt-2">
              <Phone className="w-3.5 h-3.5" />
              <span>{c.phone}</span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
};
