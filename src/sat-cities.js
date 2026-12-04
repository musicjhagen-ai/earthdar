// The places that have their own visible-pass page: /satellite-passes/<slug> (src/sat-pages.js). The biggest cities of the world plus the US and European
// metros people search from. Most come from src/cities.js (the radar city list: same slug, coordinates, height and time zone), the rest are written out here
// (SAT_EXTRA: coordinates to 0.0001 degrees, height above sea level in meters, IANA time zone, rough population).
import { CITIES } from "./cities.js";

// [slug, group]. A group is the heading on the hub page.
const FROM_LIST = [
  ["United States", "new-york-city los-angeles chicago houston phoenix philadelphia san-antonio san-diego dallas austin san-jose san-francisco seattle denver washington nashville boston portland las-vegas detroit minneapolis atlanta miami tampa orlando charlotte kansas-city new-orleans honolulu baltimore"],
  ["Canada", "toronto montreal vancouver calgary edmonton ottawa"],
  ["United Kingdom and Ireland", "london birmingham manchester glasgow edinburgh liverpool leeds cardiff belfast dublin"],
  ["Europe", "paris berlin madrid barcelona rome milan amsterdam vienna zuerich munich lisbon prague budapest copenhagen stockholm oslo"],
  ["Asia", "tokyo osaka delhi mumbai bengaluru hyderabad chennai kolkata singapore kuala-lumpur manila"],
  ["Australia and New Zealand", "sydney melbourne brisbane perth adelaide canberra"],
  ["Latin America", "mexico-city sao-paulo rio-de-janeiro"],
];
// the same, written out: [slug, name, region, country, lat, lon, height m, time zone, population, group]
const SAT_EXTRA = [
  ["salt-lake-city", "Salt Lake City", "Utah", "United States", 40.7608, -111.891, 1288, "America/Denver", 200000, "United States"],
  ["st-louis", "St. Louis", "Missouri", "United States", 38.627, -90.1994, 142, "America/Chicago", 300000, "United States"],
  ["pittsburgh", "Pittsburgh", "Pennsylvania", "United States", 40.4406, -79.9959, 230, "America/New_York", 300000, "United States"],
  ["anchorage", "Anchorage", "Alaska", "United States", 61.2181, -149.9003, 31, "America/Anchorage", 290000, "United States"],
  ["auckland", "Auckland", "Auckland", "New Zealand", -36.8509, 174.7645, 20, "Pacific/Auckland", 1470000, "Australia and New Zealand"],
  ["wellington", "Wellington", "Wellington", "New Zealand", -41.2866, 174.7756, 20, "Pacific/Auckland", 215000, "Australia and New Zealand"],
  ["moscow", "Moscow", "Moscow", "Russia", 55.7558, 37.6173, 150, "Europe/Moscow", 12600000, "Europe"],
  ["istanbul", "Istanbul", "Istanbul", "Turkey", 41.0082, 28.9784, 40, "Europe/Istanbul", 15500000, "Europe"],
  ["seoul", "Seoul", "Seoul", "South Korea", 37.5665, 126.978, 38, "Asia/Seoul", 9700000, "Asia"],
  ["beijing", "Beijing", "Beijing", "China", 39.9042, 116.4074, 44, "Asia/Shanghai", 21500000, "Asia"],
  ["shanghai", "Shanghai", "Shanghai", "China", 31.2304, 121.4737, 4, "Asia/Shanghai", 24900000, "Asia"],
  ["hong-kong", "Hong Kong", "Hong Kong", "China", 22.3193, 114.1694, 10, "Asia/Hong_Kong", 7400000, "Asia"],
  ["bangkok", "Bangkok", "Bangkok", "Thailand", 13.7563, 100.5018, 2, "Asia/Bangkok", 10500000, "Asia"],
  ["jakarta", "Jakarta", "Jakarta", "Indonesia", -6.2088, 106.8456, 8, "Asia/Jakarta", 10600000, "Asia"],
  ["karachi", "Karachi", "Sindh", "Pakistan", 24.8607, 67.0011, 10, "Asia/Karachi", 16100000, "Asia"],
  ["dhaka", "Dhaka", "Dhaka", "Bangladesh", 23.8103, 90.4125, 8, "Asia/Dhaka", 10300000, "Asia"],
  ["dubai", "Dubai", "Dubai", "United Arab Emirates", 25.2048, 55.2708, 5, "Asia/Dubai", 3500000, "Asia"],
  ["buenos-aires", "Buenos Aires", "Buenos Aires", "Argentina", -34.6037, -58.3816, 25, "America/Argentina/Buenos_Aires", 15000000, "Latin America"],
  ["bogota", "Bogota", "Bogota", "Colombia", 4.711, -74.0721, 2640, "America/Bogota", 7800000, "Latin America"],
  ["lima", "Lima", "Lima", "Peru", -12.0464, -77.0428, 154, "America/Lima", 10700000, "Latin America"],
  ["santiago", "Santiago", "Santiago Metropolitan", "Chile", -33.4489, -70.6693, 520, "America/Santiago", 6800000, "Latin America"],
  ["cairo", "Cairo", "Cairo", "Egypt", 30.0444, 31.2357, 23, "Africa/Cairo", 10100000, "Africa and Middle East"],
  ["lagos", "Lagos", "Lagos", "Nigeria", 6.5244, 3.3792, 41, "Africa/Lagos", 15400000, "Africa and Middle East"],
  ["johannesburg", "Johannesburg", "Gauteng", "South Africa", -26.2041, 28.0473, 1753, "Africa/Johannesburg", 5600000, "Africa and Middle East"],
  ["cape-town", "Cape Town", "Western Cape", "South Africa", -33.9249, 18.4241, 25, "Africa/Johannesburg", 4600000, "Africa and Middle East"],
  ["nairobi", "Nairobi", "Nairobi", "Kenya", -1.2921, 36.8219, 1795, "Africa/Nairobi", 4400000, "Africa and Middle East"],
  ["casablanca", "Casablanca", "Casablanca-Settat", "Morocco", 33.5731, -7.5898, 50, "Africa/Casablanca", 3400000, "Africa and Middle East"],
];
// the names people type, where the radar list has another spelling
const NAME = { washington: "Washington DC", zuerich: "Zurich", "sao-paulo": "São Paulo" };
const REGION = { washington: "District of Columbia" };

const bySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
const toCity = (c, group) => ({ slug: c.slug, name: NAME[c.slug] || c.name, region: REGION[c.slug] || c.region || "", country: c.country, cc: c.cc || "", lat: c.lat, lon: c.lon, alt: c.elev || 0, tz: c.tz, pop: c.pop, group });
export const SAT_CITIES = [];
for (const [group, slugs] of FROM_LIST) for (const s of slugs.split(" ")) {
  if (!bySlug[s]) throw new Error("sat-cities: " + s + " is not in src/cities.js");
  SAT_CITIES.push(toCity(bySlug[s], group));
}
for (const [slug, name, region, country, lat, lon, alt, tz, pop, group] of SAT_EXTRA) SAT_CITIES.push({ slug, name, region, country, cc: "", lat, lon, alt, tz, pop, group });
{
  const seen = new Set();
  for (const c of SAT_CITIES) { if (seen.has(c.slug)) throw new Error("sat-cities: duplicate " + c.slug); seen.add(c.slug); try { new Intl.DateTimeFormat("en-US", { timeZone: c.tz }); } catch (e) { throw new Error("sat-cities: bad time zone " + c.tz + " for " + c.slug); } }
}
export const SAT_GROUPS = [...new Set(SAT_CITIES.map((c) => c.group))];

/** the biggest city of every time zone (a visitor whose browser says "America/Denver" and who has not shared a place sees Denver): { tz: [slug, name, lat, lon, alt, pop] } */
export const SAT_TZ_GUESS = (() => {
  const best = {};
  for (const c of SAT_CITIES) if (!best[c.tz] || c.pop > best[c.tz].pop) best[c.tz] = c;
  return Object.fromEntries(Object.entries(best).sort((a, b) => a[0].localeCompare(b[0])).map(([tz, c]) => [tz, [c.slug, c.name, Math.round(c.lat * 1e4) / 1e4, Math.round(c.lon * 1e4) / 1e4, c.alt, c.pop]]));
})();

/** the n closest other cities (great circle) */
export function nearest(c, n) {
  const rad = Math.PI / 180, d = (o) => Math.acos(Math.min(1, Math.sin(c.lat * rad) * Math.sin(o.lat * rad) + Math.cos(c.lat * rad) * Math.cos(o.lat * rad) * Math.cos((c.lon - o.lon) * rad))) * 6371;
  return SAT_CITIES.filter((o) => o.slug !== c.slug).map((o) => [d(o), o]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}
/** the compact list the pages' search box uses: [slug, name, "Region, Country", lat, lon, alt, tz] */
export const SAT_INDEX = SAT_CITIES.map((c) => [c.slug, c.name, [c.region, c.country].filter((x) => x && x !== c.name).join(", ") || c.country, Math.round(c.lat * 1e4) / 1e4, Math.round(c.lon * 1e4) / 1e4, c.alt, c.tz]);
