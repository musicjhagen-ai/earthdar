/* Names for points on the map: "Furnace Creek", "120 km NE of Pahrump", "Southern Ocean". Used by build-extremes.mjs.
   Land: a short list of famous extreme-weather places and Antarctic stations first (within their own radius), then the nearest town of places.json
   (GeoNames cities1000, CC BY 4.0, made by tools/build-places.mjs), then a region name for ice caps and empty land.
   Sea: a named sea or ocean (boxes below), plus the distance to the nearest town when the coast is within 700 km. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAD = Math.PI / 180;
const km = (la1, lo1, la2, lo2) => {
  const dla = (la2 - la1) * RAD, dlo = (lo2 - lo1) * RAD, a = Math.sin(dla / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin(dlo / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
};
export const distKm = km;
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const bearing = (la1, lo1, la2, lo2) => {   // from point 1 toward point 2, as a compass word
  const y = Math.sin((lo2 - lo1) * RAD) * Math.cos(la2 * RAD), x = Math.cos(la1 * RAD) * Math.sin(la2 * RAD) - Math.sin(la1 * RAD) * Math.cos(la2 * RAD) * Math.cos((lo2 - lo1) * RAD);
  return DIRS[Math.round((((Math.atan2(y, x) / RAD) + 360) % 360) / 45) % 8];
};
const opposite = (d) => DIRS[(DIRS.indexOf(d) + 4) % 8];

// [name, where, lat, lon, radius in km]: the point gets this name when it lies within the radius. Facts: station positions from the national polar programs and Wikipedia.
const SPOTS = [
  ["Death Valley", "California, United States", 36.46, -116.87, 70], ["Dasht-e Lut", "Iran", 30.6, 59.0, 160], ["Danakil Depression (Dallol)", "Ethiopia", 14.24, 40.3, 90],
  ["Rub' al Khali (Empty Quarter)", "Saudi Arabia", 20.5, 51.5, 330], ["Simpson Desert", "Australia", -25.0, 137.0, 220], ["Great Sandy Desert", "Australia", -21.5, 125.0, 250],
  ["Sonoran Desert", "Mexico and United States", 32.5, -114.5, 150], ["Mount Washington", "New Hampshire, United States", 44.27, -71.3, 40],
  ["Vostok Station", "East Antarctica", -78.46, 106.84, 300], ["Dome A (Dome Argus)", "East Antarctica", -80.37, 77.35, 300], ["Dome C (Concordia Station)", "East Antarctica", -75.1, 123.35, 300],
  ["Dome F (Dome Fuji)", "East Antarctica", -77.32, 39.7, 300], ["Amundsen-Scott South Pole Station", "Antarctica", -90, 0, 600], ["Byrd Glacier region (WAIS Divide)", "West Antarctica", -79.47, -112.09, 400],
  ["Halley Research Station", "Antarctica", -75.58, -26.23, 250], ["McMurdo Station", "Antarctica", -77.85, 166.67, 250], ["Mario Zucchelli Station", "Antarctica", -74.7, 164.1, 250],
  ["Casey Station", "Antarctica", -66.28, 110.53, 250], ["Davis Station", "Antarctica", -68.58, 77.97, 250], ["Mawson Station", "Antarctica", -67.6, 62.87, 250],
  ["Neumayer Station", "Antarctica", -70.67, -8.27, 250], ["Cape Denison (Commonwealth Bay)", "Antarctica", -67.01, 142.66, 250], ["Dumont d'Urville Station", "Antarctica", -66.66, 140.0, 200],
  ["Esperanza Base (Antarctic Peninsula)", "Antarctica", -63.4, -57.0, 350], ["Summit Station", "Greenland", 72.58, -38.46, 350], ["Eureka", "Nunavut, Canada", 79.99, -85.93, 200],
  ["Oymyakon", "Sakha Republic, Russia", 63.46, 142.77, 120], ["Tomtor", "Sakha Republic, Russia", 63.25, 143.2, 60], ["Cherrapunji", "Meghalaya, India", 25.27, 91.72, 50], ["Mawsynram", "Meghalaya, India", 25.3, 91.58, 40],
  ["Mount Waialeale", "Hawaii, United States", 22.07, -159.5, 40], ["Kerguelen Islands", "French Southern Lands", -49.35, 70.22, 200],
];

// land with no town nearby: [name, west, south, east, north] (first match)
const LAND = [["Greenland ice sheet", "Greenland", -75, 60, -10, 84], ["East Antarctica", "Antarctica", -30, -90, 180, -60], ["West Antarctica", "Antarctica", -180, -90, -30, -60], ["Siberia", "Russia", 60, 50, 180, 78], ["Sahara", "Africa", -17, 15, 35, 31], ["Arabian Desert", "Arabian Peninsula", 35, 12, 60, 31]];
// seas and oceans: [name, west, south, east, north]; west > east means the box crosses the 180 meridian. First match wins, so the small seas come first.
const SEAS = [
  ["Drake Passage", -75, -64, -53, -54], ["Gulf of Alaska", -160, 50, -130, 62], ["Bering Sea", 163, 51, -157, 66], ["Norwegian Sea", -10, 62, 15, 75], ["Greenland Sea", -20, 70, 10, 82], ["Barents Sea", 15, 68, 55, 82],
  ["Labrador Sea", -65, 53, -45, 66], ["North Sea", -4, 51, 9, 62], ["Bay of Biscay", -10, 43, -1, 48.5], ["Mediterranean Sea", -6, 30, 36, 46], ["Tasman Sea", 148, -48, 175, -28], ["Coral Sea", 142, -26, 168, -8],
  ["South China Sea", 105, 0, 121, 23], ["Sea of Japan", 128, 34, 142, 52], ["Sea of Okhotsk", 135, 44, 163, 62], ["Arabian Sea", 52, 5, 77, 25], ["Bay of Bengal", 80, 5, 100, 23], ["Caribbean Sea", -88, 9, -60, 22],
  ["Gulf of Mexico", -98, 18, -80, 31], ["Arctic Ocean", -180, 72, 180, 90], ["Southern Ocean", -180, -90, 180, -50], ["North Atlantic", -80, 0, 0, 72], ["South Atlantic", -70, -50, 20, 0], ["Indian Ocean", 20, -50, 120, 26],
  ["North Pacific", 120, 0, -100, 72], ["South Pacific", 140, -50, -70, 0], ["South Pacific", 140, -50, 180, 0],
];
const SEABOX = (b, lat, lon) => lat >= b[2] && lat <= b[4] && (b[1] <= b[3] ? lon >= b[1] && lon <= b[3] : lon >= b[1] || lon <= b[3]);

/** Load places.json once. Returns { land(lat, lon), sea(lat, lon), nearest(lat, lon) }. */
export function loadNames(file) {
  const f = file || path.join(path.dirname(fileURLToPath(import.meta.url)), "places.json");
  const P = JSON.parse(fs.readFileSync(f, "utf8"));
  const places = P.places;
  const nearest = (lat, lon, minPop = 0) => {
    let best = null, bd = 1e9;
    for (const p of places) {
      if (p[5] < minPop) continue;
      const dla = Math.abs(p[3] - lat); if (dla > 12) continue;
      const d = km(lat, lon, p[3], p[4]); if (d < bd) { bd = d; best = p; }
    }
    return best ? { p: best, d: bd } : null;
  };
  const whereOf = (p) => (p[2] >= 0 ? P.regions[p[2]] + ", " : "") + P.countries[p[1]];
  return {
    nearest, countryName: (code) => (P.codes && P.codes[code]) || code,
    /** a point on land: { place, where } (place = what to print first, where = region and country) */
    land(lat, lon) {
      for (const s of SPOTS) if (km(lat, lon, s[2], s[3]) <= s[4]) return { place: s[0], where: s[1] };
      const n = nearest(lat, lon);
      if (n && n.d <= 400) {
        const d = Math.round(n.d / 5) * 5;
        return { place: d < 15 ? n.p[0] : d + " km " + opposite(bearing(lat, lon, n.p[3], n.p[4])) + " of " + n.p[0], where: whereOf(n.p) };
      }
      const r = LAND.find((b) => SEABOX([b[0], b[2], b[3], b[4], b[5]], lat, lon));
      if (r) return { place: r[0], where: r[1] };
      return { place: n ? Math.round(n.d / 10) * 10 + " km " + opposite(bearing(lat, lon, n.p[3], n.p[4])) + " of " + n.p[0] : "Remote area", where: n ? whereOf(n.p) : "" };
    },
    /** a point at sea: { place: "Southern Ocean", where: "about 600 km SW of Cape Town, South Africa" } */
    sea(lat, lon) {
      const b = SEAS.find((x) => SEABOX(x, lat, lon));
      const n = nearest(lat, lon, 20000);
      const near = n && n.d <= 700 ? "about " + Math.round(n.d / 10) * 10 + " km " + opposite(bearing(lat, lon, n.p[3], n.p[4])) + " of " + n.p[0] + ", " + P.countries[n.p[1]] : "";
      return { place: b ? b[0] : "Open ocean", where: near };
    },
  };
}
