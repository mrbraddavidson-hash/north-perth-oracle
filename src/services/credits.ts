// Data credits shown in the map's credit line while the matching layer is on.
// adsb.fi's terms ask for a credit with a link; adsb.lol data is ODbL and needs one too.
const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

export const AIRCRAFT_CREDIT = `Aircraft: ${link('https://adsb.lol', 'adsb.lol')}, ${link('https://adsb.fi', 'adsb.fi')}, ${link('https://opensky-network.org', 'OpenSky Network')}`;
export const ONTARIO511_CREDIT = `Highways © ${link('https://511on.ca', 'Ontario 511')}`;
export const RIVER_CREDIT = `River levels © ${link('https://wateroffice.ec.gc.ca', 'Environment and Climate Change Canada')}`;
