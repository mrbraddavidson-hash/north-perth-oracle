import React from 'react';
import { Calendar, ExternalLink, Gavel, Phone } from 'lucide-react';

const LIVESTOCK_SCHEDULE = [
  {
    day: 'Tuesday',
    sales: [
      { barn: 'Listowel Livestock Ltd.', time: '1:00 PM', what: 'Regular livestock auction sale', phone: '519-291-2200' },
      { barn: 'Brussels Livestock', time: 'Weekly', what: 'Fed cattle, bulls & slaughter cows', phone: '519-887-6461' },
    ],
  },
  {
    day: 'Thursday',
    sales: [
      { barn: 'Brussels Livestock', time: 'Weekly', what: 'Bob calves, veal, lambs, sheep & goats', phone: '519-887-6461' },
    ],
  },
  {
    day: 'Friday',
    sales: [
      { barn: 'Brussels Livestock', time: 'Weekly', what: 'Stocker calves & yearlings', phone: '519-887-6461' },
    ],
  },
];

const AUCTIONEERS = [
  {
    name: 'Jacob Auctions Ltd.',
    town: 'Mitchell',
    address: '185 Herbert St, Mitchell, ON N0K 1N0',
    phone: '519-348-9896',
    specialty: 'Farm equipment, ag & residential real estate, estates',
    url: 'https://www.jacobauctions.com/',
  },
  {
    name: 'Gerber Auctions Ltd.',
    town: 'Milbank (serves North Perth)',
    address: '2827 Hutchison Rd, RR 1, Milbank, ON N0K 1L0',
    phone: '519-699-4451',
    specialty: 'Farm machinery, land tenders & estate auctions',
    url: 'https://www.auctionsontario.ca/',
  },
  {
    name: 'Jantzi Auctions Ltd.',
    town: 'Wellesley',
    address: '1228 Settlement Rd, Wellesley, ON N0B 2T0',
    phone: '519-656-0503',
    specialty: 'Farm equipment, online webcast auctions & appraisals',
    url: 'https://www.jantziauctions.com/',
  },
  {
    name: "Shackleton's Real Estate & Auction",
    town: 'Stratford',
    address: '3715 Perth Rd 113, Stratford, ON N5A 6S3',
    phone: '519-271-2646',
    specialty: 'Agricultural real estate, commercial & farm auctions',
    url: 'https://www.shackletons.ca/',
  },
];

export const FarmAuctionsCard: React.FC = () => (
  <section className="np-card p-4 sm:p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
        <Gavel className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
        <span>Local Livestock Sales &amp; Farm Auctions</span>
      </h3>
      <span className="text-[11px]" style={{ color: 'var(--np-muted)' }}>
        Call ahead to confirm holiday schedules
      </span>
    </div>

    {/* Weekly Livestock Sale Strip */}
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
      {LIVESTOCK_SCHEDULE.map((slot) => (
        <div key={slot.day} className="np-well p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--np-accent-ink)' }}>
            <Calendar className="w-3.5 h-3.5" />
            <span>{slot.day}</span>
          </div>
          <div className="space-y-2">
            {slot.sales.map((s) => (
              <div key={`${slot.day}-${s.barn}`} className="text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{s.barn}</span>
                  <span className="text-[10px] font-semibold" style={{ color: 'var(--np-muted)' }}>{s.time}</span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{s.what}</div>
                <a
                  href={`tel:${s.phone.replace(/[^0-9]/g, '')}`}
                  className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline"
                  style={{ color: 'var(--np-accent-ink)' }}
                >
                  <Phone className="w-3 h-3" /> {s.phone}
                </a>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>

    {/* Farm & Equipment Auctioneers */}
    <div className="space-y-2">
      <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--np-muted)' }}>
        Farm, Equipment &amp; Land Auctioneers
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {AUCTIONEERS.map((a) => (
          <div key={a.name} className="np-well p-3 space-y-1 flex flex-col justify-between">
            <div className="space-y-0.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold leading-snug">{a.name}</span>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-shrink-0 hover:opacity-80"
                  style={{ color: 'var(--np-accent)' }}
                  title={`Open ${a.name}`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="text-[11px] font-semibold" style={{ color: 'var(--np-accent-ink)' }}>{a.town}</div>
              <div className="text-[11px]" style={{ color: 'var(--np-muted)' }}>{a.address}</div>
              <p className="text-xs leading-snug" style={{ color: 'var(--np-muted)' }}>{a.specialty}</p>
            </div>
            <div className="pt-1.5 border-t text-[11px]" style={{ borderColor: 'var(--np-border)' }}>
              <a
                href={`tel:${a.phone.replace(/[^0-9]/g, '')}`}
                className="inline-flex items-center gap-1 font-bold hover:underline"
                style={{ color: 'var(--np-accent-ink)' }}
              >
                <Phone className="w-3 h-3" /> {a.phone}
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  </section>
);
