// Seasons for the owner projection: how interest in each Earthdar topic rises and falls through the year.
//   node tools/seasons.mjs        writes public/owner/seasons.json
// Source: monthly English Wikipedia page views (Wikimedia REST API, free and public; https://wikimedia.org/api/rest_v1/) of a few articles per
// category, 2016-2025, people only (agent "user"). Each year of each article is divided by that year's mean, so growth and size drop out;
// the median of the years then keeps one-off events (the 2017 and 2024 eclipses, one big hurricane) from setting the season; the articles of a
// category are averaged and the 12 months scaled to a mean of 1.
// English Wikipedia leans to the northern hemisphere (US, UK, India), like most of this site's visits.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGES } from "../src/catalog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "owner", "seasons.json");
const YEARS = [2016, 2025];
const ARTICLES = {
  weather: ["Weather radar", "Weather forecasting", "Rain", "Snow", "Thunderstorm"],
  "weather-radar": ["Weather radar", "Doppler radar", "Precipitation"],
  hazards: ["Tropical cyclone", "Hurricane", "Tornado", "Wildfire", "Earthquake"],
  space: ["Aurora", "International Space Station", "Meteor shower", "Moon", "Milky Way"],
  ocean: ["Tide", "Sea surface temperature", "Surfing", "Rip current", "Wind wave"],
  air: ["Air pollution", "Air quality index", "Smoke", "Haze", "Pollen"],
  radio: ["Amateur radio", "Radio propagation", "Shortwave radio", "Ionosphere"],
  transport: ["Flightradar24", "Air traffic control", "Traffic", "Automatic identification system"],
  earth: ["Topographic map", "Hardiness zone", "Frost", "Time zone", "Plate tectonics"],
};
const UA = { "user-agent": "EarthdarSeasons/1.0 (seasonal profile for a site owner dashboard)" };
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

async function profile(title) {
  const u = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/" + encodeURIComponent(title.replace(/ /g, "_")) +
    "/monthly/" + YEARS[0] + "010100/" + YEARS[1] + "123100";
  let r;
  for (let tries = 0; ; tries++) {   // the API asks for patience (429): wait and try again, a little longer each time
    await new Promise((ok) => setTimeout(ok, 400));
    r = await fetch(u, { headers: UA });
    if (r.status !== 429 || tries >= 5) break;
    await new Promise((ok) => setTimeout(ok, 3000 * 2 ** tries));
  }
  if (!r.ok) { console.log("  " + title + ": " + r.status + ", left out"); return null; }
  const items = (await r.json()).items || [];
  const byYear = new Map();
  for (const it of items) { const y = +it.timestamp.slice(0, 4), m = +it.timestamp.slice(4, 6) - 1; if (!byYear.has(y)) byYear.set(y, new Array(12).fill(null)); byYear.get(y)[m] = it.views; }
  const rows = [...byYear.values()].filter((row) => row.every((v) => v > 0)).map((row) => { const mean = row.reduce((a, b) => a + b, 0) / 12; return row.map((v) => v / mean); });
  if (rows.length < 3) { console.log("  " + title + ": only " + rows.length + " full years, left out"); return null; }
  return Array.from({ length: 12 }, (_, m) => median(rows.map((row) => row[m])));
}

const months = {}, used = {};
for (const [cat, list] of Object.entries(ARTICLES)) {
  const got = [];
  for (const t of list) { const p = await profile(t); if (p) { got.push(p); (used[cat] ||= []).push(t); } }
  if (!got.length) throw new Error(cat + ": no article answered");
  const avg = Array.from({ length: 12 }, (_, m) => got.reduce((a, p) => a + p[m], 0) / got.length), mean = avg.reduce((a, b) => a + b, 0) / 12;
  months[cat] = avg.map((v) => Math.round((v / mean) * 1000) / 1000);
  console.log(cat.padEnd(14), months[cat].map((v) => v.toFixed(2)).join(" "));
}
const pages = Object.fromEntries(PAGES.map((p) => [p.slug, p.cat]));
fs.writeFileSync(OUT, JSON.stringify({
  built: new Date().toISOString().slice(0, 10),
  source: "English Wikipedia monthly page views " + YEARS.join("-") + " (Wikimedia REST API), median year, mean of the articles",
  articles: used, months, pages,
}, null, 1) + "\n");
console.log("wrote " + path.relative(ROOT, OUT) + " (" + Object.keys(pages).length + " pages)");
