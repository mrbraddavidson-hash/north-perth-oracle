// Extracted from Municipality of North Perth Community Connection Newsletter (January/February 2027, V27I1)
// Source PDF: https://www.northperth.ca/media/vyspwyyx/januaryfebruary-2027-community-connection-newsletter-1.pdf

export const NEWSLETTER_PDF_URL =
  'https://www.northperth.ca/media/vyspwyyx/januaryfebruary-2027-community-connection-newsletter-1.pdf';

export interface LocalEventItem {
  date: string; // YYYY-MM-DD (for sorting/upcoming filter)
  endDate?: string; // Optional inclusive end date (YYYY-MM-DD) for multi-day events
  dateLabel: string;
  title: string;
  time: string;
  location: string;
  details: string;
  url?: string;
}

/** Returns only events that have not yet passed as of todayIso (YYYY-MM-DD). */
export function getUpcomingEvents(todayIso: string): LocalEventItem[] {
  return NEWSLETTER_EVENTS.filter((e) => (e.endDate ?? e.date) >= todayIso).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}

export const NEWSLETTER_EVENTS: LocalEventItem[] = [
  {
    date: '2027-01-02',
    dateLabel: 'Sat, Jan 2',
    title: 'North Perth Farm Toy Show & Sale',
    time: '10:00 AM – 3:00 PM',
    location: 'Listowel Ag Hall (180 Tremaine Ave S)',
    details: 'Farm toy show, sale & Make-A-Wish live charity auction. $5 admission (12 & under free).',
  },
  {
    date: '2027-01-09',
    dateLabel: 'Sat, Jan 9',
    title: 'Kinsmen BINGO — PJ Party',
    time: '7:00 – 10:00 PM',
    location: 'Listowel Kin Station (555 Binning St W)',
    details: 'Hosted by the Listowel Kinsmen.',
    url: 'https://www.listowelkinsmen.org',
  },
  {
    date: '2027-01-15',
    dateLabel: 'Fri, Jan 15',
    title: 'Trivia & Taps',
    time: '7:00 PM (doors 6:30)',
    location: 'Listowel Kin Station (555 Binning St W)',
    details: 'Teams up to 6 ($50/team). All ages, bar & popcorn available.',
    url: 'https://www.listowelkinsmen.org',
  },
  {
    date: '2027-01-15',
    endDate: '2027-02-28',
    dateLabel: 'Jan 15 – Feb 28',
    title: 'Taste of Listowel Trail',
    time: 'All season',
    location: 'Participating Listowel businesses',
    details: '2nd annual local food & drink trail hosted by North Perth Chamber.',
    url: 'https://npchamber.com/upcoming-events-calendar/taste-of-listowel-trail',
  },
  {
    date: '2027-02-10',
    dateLabel: 'Wed, Feb 10',
    title: 'Valentine BINGO (18+)',
    time: 'Doors 5:30 PM • Bingo 6:30 PM',
    location: 'Listowel Ag Hall (180 Tremaine Ave S)',
    details: '18+ event hosted by Listowel Agricultural Society.',
  },
  {
    date: '2027-02-13',
    dateLabel: 'Sat, Feb 13',
    title: 'Kinsmen BINGO — Valentine’s Theme',
    time: '7:00 – 10:00 PM',
    location: 'Listowel Kin Station (555 Binning St W)',
    details: 'Hosted by the Listowel Kinsmen.',
    url: 'https://www.listowelkinsmen.org',
  },
  {
    date: '2027-02-24',
    dateLabel: 'Wed, Feb 24',
    title: '16+ Doubles Pickleball Tournament',
    time: '6:00 – 9:00 PM',
    location: 'North Perth Westfield School',
    details: '$30/team. Register by Feb 17 via North Perth Rec portal.',
    url: 'https://app.univerusrec.com/northperthpub/',
  },
  {
    date: '2027-02-27',
    dateLabel: 'Sat, Feb 27',
    title: 'Seedy Saturday (Free Seeds!)',
    time: '11:00 AM – 2:00 PM',
    location: 'Listowel Library Branch',
    details: 'Free seeds, garden tips & kids activities. All ages welcome.',
  },
  {
    date: '2027-02-27',
    dateLabel: 'Sat, Feb 27',
    title: 'Coldest Night of the Year — North Perth',
    time: 'Community walk',
    location: 'North Perth',
    details: 'Fundraiser walk supporting local housing & homelessness initiatives.',
    url: 'https://en.cnoy.org/location/northperth',
  },
  {
    date: '2027-03-13',
    dateLabel: 'Sat, Mar 13',
    title: 'Paddyfest Volleyball Tournament',
    time: 'Save the date',
    location: 'North Perth',
    details: 'Annual Paddyfest tournament.',
    url: 'https://www.paddyfest.ca',
  },
  {
    date: '2027-03-16',
    dateLabel: 'Tue, Mar 16',
    title: 'Paddyfest Mini Stick Tournament',
    time: '10:00 AM – 3:00 PM',
    location: 'North Perth Westfield School',
    details: '$45 • Grades 2/3, 4/5, 6/7. Register by Mar 4.',
    url: 'https://app.univerusrec.com/northperthpub/',
  },
  {
    date: '2027-06-12',
    dateLabel: 'Sat, Jun 12',
    title: '25th Annual Teddy Bear Play Day',
    time: 'Save the date',
    location: 'North Perth',
    details: 'Celebrating 25 years of Teddy Bear Play Day.',
  },
];

export const DROP_IN_PROGRAMS = [
  { name: '18+ Badminton', schedule: 'Tue 8–10 PM', location: 'LDSS Large Gym', cost: 'FREE' },
  { name: '18+ Women’s Volleyball', schedule: 'Tue 7–9 PM', location: 'St. Mary’s Gym', cost: 'FREE' },
  { name: '18+ Pickleball', schedule: 'Wed 7–9 PM', location: 'Westfield Gym', cost: 'FREE' },
  { name: '20+ Indoor Soccer', schedule: 'Thu 7–9 PM', location: 'Westfield Gym', cost: 'FREE' },
  { name: '14+ Youth Badminton', schedule: 'Fri 6–7 PM', location: 'LDSS Large Gym', cost: 'FREE' },
  { name: '18+ Cricket', schedule: 'Fri 7:30–9 PM', location: 'LDSS Large Gym', cost: 'FREE' },
  { name: '18+ Art Group', schedule: 'Wed 10 AM–1 PM', location: 'Steve Kerr Blueline Rm', cost: '$4 cash' },
  { name: '18+ Fitness Bootcamp', schedule: 'Mon 6:30–7:30 PM', location: 'Steve Kerr', cost: '$10' },
  { name: 'Youth Unlimited YFC (Gr 6–12)', schedule: 'Tue 7–8:30 (Jr) • Thu 7–9 (Sr)', location: '280 Wallace Ave S', cost: 'Drop-in' },
];

export const COURSES_AND_CAMPS = [
  { name: 'Red Cross Babysitting (Ages 11–15)', detail: 'Dec 23, 2026 • 9 AM–3 PM • Atwood EMCC • $69' },
  { name: 'Standard First Aid (Full / Recert)', detail: 'Jan 13 or 16 (Full) • Jan 15 (Recert) • 8:30 AM–4:30 PM • Atwood EMCC' },
  { name: 'Home Alone Safety (Ages 9–11)', detail: 'Feb 3, 2027 • 9 AM–2 PM • Atwood EMCC • $64' },
  { name: '2027 School Day Camps', detail: 'PA Days: Feb 3, Apr 23, Jun 4 • March Break: Mar 15–19 (pre-register online)' },
];

export const SENIORS_THURSDAY_MUSIC = [
  'Jan 7: Irish Cowboys',
  'Jan 14: The Classics',
  'Jan 21: The Country Versatiles',
  'Jan 28: The Weber 3',
  'Feb 4: Mostly Sideways',
  'Feb 11: Ruth & Friends (Valentine’s)',
  'Feb 18: Dusty Boots',
  'Feb 25: Richard Dugal',
];

export const NEWSLETTER_TOWN_NOTES = [
  {
    title: 'Holiday Recycling Update',
    body: 'Wrapping paper, gift bags (remove handles/ribbons) and greeting cards (remove batteries) are now accepted in Ontario residential recycling. Ribbons, bows and foil go in the garbage.',
  },
  {
    title: 'Snow on Roadways (By-Law 47-PW-2000)',
    body: 'Highway Traffic Act Sec. 181 prohibits depositing snow or ice onto a roadway without written permission. Fines apply.',
  },
  {
    title: 'Downtown Listowel Parking Study',
    body: 'North Perth has surveys open for residents, workers and shoppers to help guide downtown Listowel parking improvements.',
  },
];
