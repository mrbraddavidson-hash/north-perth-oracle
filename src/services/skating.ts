// Official Municipality of North Perth 2026/27 Public Skating Schedule
// Source: https://www.northperth.ca/media/eljfgovl/master.png
// Time: 12:00–1:20 PM on specified dates. Cash only ($5 individual, $16 family of 2 guardians + up to 5 children, under 3 free).
// Free whenever a skate is sponsored.

export type ArenaKey = 'wallace' | 'listowel' | 'monkton';

export interface ArenaInfo {
  key: ArenaKey;
  shortName: string;
  name: string;
  address: string;
}

export const NORTH_PERTH_ARENAS: ArenaInfo[] = [
  { key: 'listowel', shortName: 'Listowel', name: 'Steve Kerr Memorial Complex (SKMC)', address: '965 Binning St W, Listowel' },
  { key: 'wallace', shortName: 'Wallace', name: 'Wallace Community Centre (WCC)', address: '6670 Perth Line 88, Kurtzville' },
  { key: 'monkton', shortName: 'Monkton', name: 'Elma Logan Recreation Complex (ELRC)', address: '200 Nelson St, Monkton' },
];

// null = regular paid skate ($5 / $16 family), 'NO_SKATING' = no public skating, string = FREE sponsored skate
export type SkateSlot = 'NO_SKATING' | string | null;

export interface SkateDateRow {
  date: string; // YYYY-MM-DD
  wallace: SkateSlot;
  listowel: SkateSlot;
  monkton: SkateSlot;
}

export const PUBLIC_SKATING_SCHEDULE_2026_27: SkateDateRow[] = [
  { date: '2026-10-04', wallace: null, listowel: null, monkton: null },
  { date: '2026-10-11', wallace: null, listowel: null, monkton: null },
  { date: '2026-10-18', wallace: null, listowel: null, monkton: null },
  { date: '2026-10-25', wallace: null, listowel: null, monkton: null },
  { date: '2026-11-01', wallace: null, listowel: null, monkton: null },
  { date: '2026-11-08', wallace: null, listowel: null, monkton: null },
  { date: '2026-11-15', wallace: null, listowel: null, monkton: null },
  { date: '2026-11-22', wallace: 'Matthew Gottfried', listowel: 'Caressant Care', monkton: null },
  { date: '2026-11-29', wallace: null, listowel: 'NO_SKATING', monkton: null },
  { date: '2026-12-06', wallace: null, listowel: 'Gray Ridge Eggs', monkton: 'Atwood Firefighters Association' },
  { date: '2026-12-13', wallace: 'Spinrite Yarn', listowel: 'Listowel Baptist', monkton: 'Monkton Lions' },
  { date: '2026-12-20', wallace: 'Skate Wallace', listowel: 'Ward & Uptigrove CPA', monkton: 'Williams Drainage Inc.' },
  { date: '2026-12-21', wallace: 'NO_SKATING', listowel: 'Josslin Insurance', monkton: 'Monkton Lions' },
  { date: '2026-12-22', wallace: 'Listowel Ag Society', listowel: 'Spinrite Yarn', monkton: 'NO_SKATING' },
  { date: '2026-12-23', wallace: 'NO_SKATING', listowel: 'Spinrite Yarn', monkton: 'Listowel Community Church' },
  { date: '2026-12-27', wallace: 'The Legion', listowel: 'The Legion', monkton: 'The Legion' },
  { date: '2026-12-28', wallace: 'NO_SKATING', listowel: 'Bostech Mechanical Ltd.', monkton: 'Atwood Lions' },
  { date: '2026-12-29', wallace: 'Spinrite Yarn', listowel: 'Bostech Mechanical Ltd.', monkton: 'NO_SKATING' },
  { date: '2026-12-30', wallace: 'NO_SKATING', listowel: 'The Legion', monkton: 'Atwood Lions' },
  { date: '2027-01-03', wallace: 'A Friendly Community Member', listowel: 'New Lift Hydraulics', monkton: 'Williams Drainage Inc.' },
  { date: '2027-01-10', wallace: 'Williams Drainage Inc.', listowel: 'NO_SKATING', monkton: null },
  { date: '2027-01-17', wallace: 'Heartland Veterinary Care', listowel: 'Heartland Veterinary Care', monkton: 'Perth County 4-H' },
  { date: '2027-01-24', wallace: null, listowel: 'Williams Drainage Inc.', monkton: 'NO_SKATING' },
  { date: '2027-01-31', wallace: null, listowel: 'Gateman Family', monkton: 'Orr Insurance Becky Beuerman' },
  { date: '2027-02-07', wallace: 'Williams Drainage Inc.', listowel: 'NO_SKATING', monkton: 'Ron Boyd Trucking' },
  { date: '2027-02-14', wallace: null, listowel: 'Williams Drainage Inc.', monkton: 'Ron Boyd Trucking' },
  { date: '2027-02-15', wallace: null, listowel: 'Kelby Smith REALTOR® ReNew Real Estate Team', monkton: 'Streamline Engineering Inc.' },
  { date: '2027-02-21', wallace: null, listowel: 'Listowel Lions', monkton: 'Williams Drainage Inc.' },
  { date: '2027-02-28', wallace: 'Town Cleaning', listowel: 'Town Cleaning', monkton: 'Ron Boyd Trucking' },
  { date: '2027-03-07', wallace: null, listowel: null, monkton: null },
  { date: '2027-03-14', wallace: null, listowel: 'NO_SKATING', monkton: null },
  { date: '2027-03-15', wallace: 'NO_SKATING', listowel: 'Josslin Insurance', monkton: 'NO_SKATING' },
  { date: '2027-03-16', wallace: 'NO_SKATING', listowel: 'Atwood and Listowel Lions', monkton: 'NO_SKATING' },
  { date: '2027-03-17', wallace: 'NO_SKATING', listowel: 'Gray Ridge Eggs', monkton: 'NO_SKATING' },
  { date: '2027-03-21', wallace: null, listowel: 'Atwood and Listowel Lions', monkton: 'Orr Insurance Becky Beuerman' },
  { date: '2027-03-28', wallace: 'NO_SKATING', listowel: null, monkton: 'NO_SKATING' },
];

export const SKATING_PROGRAM_URL = 'https://app.univerusrec.com/northperthpub/';
export const SKATING_SPONSOR_EMAIL = 'Programs@northperth.ca';

export function todayTorontoIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(now);
}

/** Public skating runs 12:00–1:20 PM America/Toronto. Returns true once today's session has ended. */
export function isTodaySkateOver(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute >= 13 * 60 + 20;
}

/** Returns today's schedule row only if today's 12:00–1:20 PM skate has not yet ended. */
export function getActiveTodaySkate(now: Date = new Date()): SkateDateRow | null {
  if (isTodaySkateOver(now)) return null;
  const iso = todayTorontoIso(now);
  return PUBLIC_SKATING_SCHEDULE_2026_27.find((r) => r.date === iso) ?? null;
}

/** Returns upcoming skate rows, excluding today once 1:20 PM Toronto time has passed. */
export function getUpcomingSkates(now: Date = new Date()): SkateDateRow[] {
  const iso = todayTorontoIso(now);
  const over = isTodaySkateOver(now);
  return PUBLIC_SKATING_SCHEDULE_2026_27.filter((r) => (over ? r.date > iso : r.date >= iso));
}
