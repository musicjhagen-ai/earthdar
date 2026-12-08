// Health maps as small static snapshots (public domain, CDC and Census Bureau):
//   public/data/static/health.json          measles (state), respiratory illness (ARI, state), wastewater viral activity (state: SARS-CoV-2, influenza A, RSV)
//   public/data/static/lyme-counties.json   Lyme disease cases by county (CDC public-use aggregated data, newest years)
// Sources
//   measles   CDC "Measles Cases and Outbreaks" (cdc.gov/measles/data-research): the data file behind its state map, https://www.cdc.gov/wcms/vizdata/measles/MeaslesCasesMap.json
//   ARI       data.cdc.gov f3zz-zga5, Level of Acute Respiratory Illness (ARI) Activity by State (weekly, Fridays)
//   wastewater data.cdc.gov atcp-73re, CDC Wastewater Viral Activity Level for SARS-CoV-2, Influenza A and RSV (weekly, Fridays; one row per site)
//   Lyme      data.cdc.gov, "Lyme disease public use aggregated data with geography" (newest range), plus Census Bureau county population estimates
//   All four are US government works (data.cdc.gov license "USGOV_WORKS"; CDC web content is public domain).
// NOT built: the CDC tick surveillance county tables (Ixodes scapularis / pacificus status). Their data release guidelines say the data "should not be provided to other persons".
// Re-run weekly (CDC posts on Fridays; measles on Wednesdays/Thursdays):  node pipeline/static/build-health.mjs   (--refresh: ignore the cache)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = path.join(root, "public/data/static");
const cache = path.join(process.env.EARTHDAR_CACHE || path.join(os.homedir(), ".cache"), process.env.EARTHDAR_CACHE ? "health" : "earthdar-health");
const REFRESH = process.argv.includes("--refresh");
fs.mkdirSync(cache, { recursive: true });
const UA = { "User-Agent": "earthdar-build/1.0" };
async function cached(name, url, maxHours) {
  const f = path.join(cache, name);
  const fresh = fs.existsSync(f) && !REFRESH && (Date.now() - fs.statSync(f).mtimeMs) / 3.6e6 < maxHours;
  if (!fresh) {
    try {
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(url + " " + r.status);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length < 20) throw new Error(url + " is empty");
      fs.writeFileSync(f, b);
    } catch (e) {
      if (!fs.existsSync(f)) throw e;
      console.warn("download failed, using the cached copy of " + name + ": " + e.message);
    }
  }
  return fs.readFileSync(f);
}
const soql = (id, q, name, hours = 12) => cached(name, "https://data.cdc.gov/resource/" + id + ".json?$query=" + encodeURIComponent(q), hours).then((b) => JSON.parse(b.toString("utf8")));
const iso = (s) => String(s).slice(0, 10);
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const parseDay = (t) => { const m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(t || ""); const mi = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1; return mi < 0 ? null : m[3] + "-" + String(mi + 1).padStart(2, "0") + "-" + String(+m[2]).padStart(2, "0"); };
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/* the 50 states and DC (name -> abbreviation, FIPS) */
const S = "01 AL Alabama|02 AK Alaska|04 AZ Arizona|05 AR Arkansas|06 CA California|08 CO Colorado|09 CT Connecticut|10 DE Delaware|11 DC District of Columbia|12 FL Florida|13 GA Georgia|15 HI Hawaii|16 ID Idaho|17 IL Illinois|18 IN Indiana|19 IA Iowa|20 KS Kansas|21 KY Kentucky|22 LA Louisiana|23 ME Maine|24 MD Maryland|25 MA Massachusetts|26 MI Michigan|27 MN Minnesota|28 MS Mississippi|29 MO Missouri|30 MT Montana|31 NE Nebraska|32 NV Nevada|33 NH New Hampshire|34 NJ New Jersey|35 NM New Mexico|36 NY New York|37 NC North Carolina|38 ND North Dakota|39 OH Ohio|40 OK Oklahoma|41 OR Oregon|42 PA Pennsylvania|44 RI Rhode Island|45 SC South Carolina|46 SD South Dakota|47 TN Tennessee|48 TX Texas|49 UT Utah|50 VT Vermont|51 VA Virginia|53 WA Washington|54 WV West Virginia|55 WI Wisconsin|56 WY Wyoming";
const STATES = S.split("|").map((x) => { const [fips, ab, ...n] = x.split(" "); return { fips, ab, n: n.join(" ") }; });
const byName = Object.fromEntries(STATES.map((s) => [s.n.toLowerCase(), s.ab]));
const byFips = Object.fromEntries(STATES.map((s) => [s.fips, s.ab]));
if (STATES.length !== 51) throw new Error("51 states expected");

/* ================= 1. Measles (CDC) ================= */
async function measles() {
  const j = JSON.parse((await cached("measles-map.json", "https://www.cdc.gov/wcms/vizdata/measles/MeaslesCasesMap.json", 12)).toString("utf8"));
  const dataDate = parseDay(j.lastUpdated);
  if (!dataDate || !Array.isArray(j.data)) throw new Error("CDC measles file changed shape");
  const d = {}, nyc = { y26: 0, y25: 0, y24: 0 };
  const rows = {};
  for (const r of j.data) rows[r.geography] = r; // every row of a place repeats the three year columns
  for (const [g, r] of Object.entries(rows)) {
    const c = { v: +r.cases_2026 || 0, y25: +r.cases_2025 || 0, y24: +r.cases_2024 || 0 };
    if (g === "New York City") { nyc.y26 = c.v; nyc.y25 = c.y25; nyc.y24 = c.y24; continue; }
    const ab = byName[g.toLowerCase()]; if (!ab) throw new Error("unknown measles place: " + g);
    d[ab] = c;
  }
  // New York State and New York City are reported apart; the map is by state, so they are added (both parts stay in the detail)
  d.NY = { v: d.NY.v + nyc.y26, y25: d.NY.y25 + nyc.y25, y24: d.NY.y24 + nyc.y24, nyc: nyc.y26, st: d.NY.v };
  const total = Object.values(d).reduce((a, c) => a + c.v, 0);
  // the national figures come from the page text (best effort)
  let us = { cases: total, intl: null, outbreaks: null, asOf: null };
  try {
    const h = (await cached("measles-page.html", "https://www.cdc.gov/measles/data-research/index.html", 12)).toString("utf8").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    const m1 = /As of ([A-Za-z]+ \d+, \d{4}), ([\d,]+) confirmed\*? measles cases were reported in the United States in (\d{4})/.exec(h);
    const m2 = /A total of (\d+) measles cases were reported among international visitors/.exec(h);
    const m3 = /There have been (\d+) new outbreaks/.exec(h);
    if (m1) us.cases = +m1[2].replace(/,/g, "");
    if (m1) us.asOf = parseDay(m1[1]);
    if (m2) us.intl = +m2[1];
    if (m3) us.outbreaks = +m3[1];
  } catch (e) { console.warn("measles page text not read: " + e.message); }
  return { dataDate: us.asOf || dataDate, updated: dataDate, year: 2026, source: "CDC, Measles Cases and Outbreaks", url: "https://www.cdc.gov/measles/data-research/index.html", us: { ...us, residents: total }, d };
}

/* ================= 2. Respiratory illness, ARI (CDC) ================= */
const ARI_LEVELS = ["Very Low", "Low", "Moderate", "High", "Very High"];
async function ari() {
  const latest = (await soql("f3zz-zga5", "select max(week_end) as w", "ari-max.json", 6))[0].w;
  const week = iso(latest), prev = new Date(Date.parse(week) - 7 * 864e5).toISOString().slice(0, 10);
  const rows = await soql("f3zz-zga5", "select week_end, geography, label, percent_visits_ari where week_end >= '" + prev + "' limit 5000", "ari-rows.json", 6);
  const d = {}; let us = null;
  for (const r of rows) {
    const w = iso(r.week_end), g = r.geography;
    const ab = byName[g.toLowerCase()];
    const o = { lv: ARI_LEVELS.indexOf(r.label), p: r.percent_visits_ari == null ? null : round(+r.percent_visits_ari, 2) };
    if (g === "United States") { if (w === week) us = { ...(us || {}), ...o }; else us = { ...(us || {}), pp: o.p }; continue; }
    if (!ab) continue;
    if (w === week) d[ab] = { ...(d[ab] || {}), ...o };
    else d[ab] = { ...(d[ab] || {}), pp: o.p };
  }
  for (const ab of Object.keys(d)) if (d[ab].lv == null || d[ab].lv < 0) { d[ab].lv = null; } // "Data Unavailable" stays a state without a level
  return { dataDate: week, levels: ARI_LEVELS, source: "CDC, Respiratory Illness Data Channel (ARI activity by state)", url: "https://data.cdc.gov/d/f3zz-zga5", us, d };
}

/* ================= 3. Wastewater viral activity level (CDC NWSS) ================= */
const WV = { covid: "SARS-CoV-2", flu: "Influenza A virus", rsv: "RSV" };
async function wastewater() {
  const latest = iso((await soql("atcp-73re", "select max(week_end) as w", "ww-max.json", 6))[0].w);
  const from = new Date(Date.parse(latest) - 21 * 864e5).toISOString().slice(0, 10);
  const rows = await soql("atcp-73re", "select state_territory, counties_served, population_served, site_wval, site_wval_category, week_end, pathogen_target where week_end >= '" + from + "' limit 100000", "ww-rows.json", 6);
  const out = {};
  for (const [key, target] of Object.entries(WV)) {
    const mine = rows.filter((r) => r.pathogen_target === target && r.site_wval != null && r.site_wval !== "");
    const weeks = [...new Set(mine.map((r) => iso(r.week_end)))].sort().reverse();
    const cnt = (w) => mine.filter((r) => iso(r.week_end) === w).length;
    // the newest week is often only partly in: use the newest week that has most of the sites of the week before it
    let wi = 0; while (wi < weeks.length - 1 && cnt(weeks[wi]) < 0.85 * cnt(weeks[wi + 1])) wi++;
    const week = weeks[wi], prevWeek = weeks[wi + 1] || null;
    const W = mine.filter((r) => iso(r.week_end) === week);
    // CDC's category cutoffs, read from the sites' own categories (each category is a fixed WVAL range)
    const rng = ARI_LEVELS.map((c) => { const v = W.filter((r) => r.site_wval_category === c).map((r) => +r.site_wval); return v.length ? [Math.min(...v), Math.max(...v)] : null; });
    const cuts = [];
    for (let i = 1; i < 5; i++) {
      if (!rng[i - 1] || !rng[i]) throw new Error(key + ": a wastewater category is empty");
      if (rng[i - 1][1] > rng[i][0]) throw new Error(key + ": site categories overlap, cutoffs are not fixed ranges");
      cuts.push(round((rng[i - 1][1] + rng[i][0]) / 2, 2));
    }
    const level = (v) => cuts.filter((c) => v >= c).length;
    const agg = (rs) => {
      const by = {};
      for (const r of rs) (by[byName[r.state_territory.toLowerCase()]] ||= []).push({ v: +r.site_wval, w: +r.population_served || 1, cat: r.site_wval_category });
      const o = {};
      for (const [ab, s] of Object.entries(by)) {
        if (!ab) continue;
        // population-weighted median of the sites (a few sites report extreme values, so no mean)
        s.sort((a, b) => a.v - b.v); const tot = s.reduce((a, x) => a + x.w, 0); let acc = 0, med = s[s.length - 1].v;
        for (const x of s) { acc += x.w; if (acc >= tot / 2) { med = x.v; break; } }
        const cats = [0, 0, 0, 0, 0]; s.forEach((x) => cats[ARI_LEVELS.indexOf(x.cat)]++);
        o[ab] = { v: round(med, 2), lv: level(med), n: s.length, cats };
      }
      return o;
    };
    const d = agg(W), pd = prevWeek ? agg(mine.filter((r) => iso(r.week_end) === prevWeek)) : {};
    for (const ab of Object.keys(d)) if (pd[ab]) d[ab].plv = pd[ab].lv;
    out[key] = { dataDate: week, prevDate: prevWeek, sites: W.length, newestWeek: weeks[0], newestSites: cnt(weeks[0]), cuts, d };
  }
  return { levels: ARI_LEVELS, source: "CDC, National Wastewater Surveillance System (viral activity level)", url: "https://data.cdc.gov/d/atcp-73re", pathogens: out };
}

/* ================= 4. Lyme disease by county (CDC public-use data + Census population) ================= */
async function lyme() {
  const cat = JSON.parse((await cached("lyme-catalog.json", "https://api.us.socrata.com/api/catalog/v1?domains=data.cdc.gov&q=" + encodeURIComponent("Lyme disease public use aggregated data with geography") + "&limit=10", 24)).toString("utf8"));
  const sets = cat.results.map((r) => ({ id: r.resource.id, name: r.resource.name, m: /(\d{4})-(\d{4})/.exec(r.resource.name) })).filter((x) => x.m && /aggregated data with geography/i.test(x.name)).sort((a, b) => +b.m[2] - +a.m[2]);
  if (!sets.length) throw new Error("no Lyme dataset found");
  const ds = sets[0], year = +ds.m[2], prevYear = year - 1;
  const rows = await soql(ds.id, "select year, fips, sum(frequency) as n where fips != 'Suppressed' group by year, fips limit 50000", "lyme-" + ds.id + ".json", 24);
  const sup = await soql(ds.id, "select year, state, sum(frequency) as n where fips = 'Suppressed' group by year, state limit 5000", "lyme-sup-" + ds.id + ".json", 24);
  const meta = JSON.parse((await cached("lyme-meta-" + ds.id + ".json", "https://data.cdc.gov/api/views/" + ds.id + ".json", 24)).toString("utf8"));
  // county shapes decide which FIPS can be drawn
  const shapes = JSON.parse(fs.readFileSync(path.join(outDir, "atlas-us-counties.json"), "utf8")).features;
  const known = new Set(shapes.map((f) => f.properties.f));
  // county population: Census population estimates, newest vintage
  const csv = (await cached("census-pop.csv", "https://www2.census.gov/programs-surveys/popest/datasets/2020-2023/counties/totals/co-est2023-alldata.csv", 24 * 30)).toString("latin1").split(/\r?\n/);
  const head = csv[0].split(","), iS = head.indexOf("STATE"), iC = head.indexOf("COUNTY"), iL = head.indexOf("SUMLEV");
  const popCol = head.indexOf("POPESTIMATE" + Math.min(year, 2023)); const popYear = Math.min(year, 2023);
  const pop = {};
  for (const l of csv.slice(1)) { const c = l.split(","); if (c[iL] === "050") pop[c[iS] + c[iC]] = +c[popCol]; }
  const d = {}, off = {};
  for (const r of rows) {
    const n = +r.n; if (!n) continue;
    if (!known.has(r.fips)) { const ab = byFips[r.fips.slice(0, 2)]; if (ab) { off[ab] ||= {}; off[ab][r.year] = (off[ab][r.year] || 0) + n; } continue; }
    const e = (d[r.fips] ||= { c: 0, p: 0 });
    if (+r.year === year) e.c += n; else if (+r.year === prevYear) e.p += n;
  }
  const out = {};
  for (const [f, e] of Object.entries(d)) {
    if (!e.c && !e.p) continue;
    const P = pop[f]; out[f] = [e.c, e.p, P || 0, P && e.c ? round((e.c / P) * 1e5, 1) : 0];
  }
  const suppressed = {};
  for (const r of sup) if (+r.year === year && byName) { suppressed[r.state] = (suppressed[r.state] || 0) + +r.n; }
  const total = Object.values(out).reduce((a, x) => a + x[0], 0);
  return { year, prevYear, popYear, dataset: ds.id, name: ds.name, updated: new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10), source: "CDC, Lyme disease public use aggregated data with geography", url: "https://data.cdc.gov/d/" + ds.id, popSource: "US Census Bureau, County Population Estimates " + popYear, mapped: total, notMapped: Object.fromEntries(Object.entries(off).map(([ab, y]) => [ab, y[year] || 0]).filter(([, n]) => n)), suppressed, fields: "[cases, cases the year before, population, cases per 100,000]", d: out };
}

const builtOn = new Date().toISOString().slice(0, 10);
const [m, a, w, l] = await Promise.all([measles(), ari(), wastewater(), lyme()]);
const names = Object.fromEntries(STATES.map((s) => [s.ab, s.n]));
const health = { built: builtOn, states: names, measles: m, ari: a, wastewater: w };
fs.writeFileSync(path.join(outDir, "health.json"), JSON.stringify(health));
fs.writeFileSync(path.join(outDir, "lyme-counties.json"), JSON.stringify({ built: builtOn, ...l }));
const kb = (f) => Math.round(fs.statSync(path.join(outDir, f)).size / 1024) + " KB";
console.log("health.json " + kb("health.json") + ": measles " + Object.keys(m.d).length + " states (as of " + m.dataDate + ", " + m.us.cases + " cases), ARI " + Object.keys(a.d).length + " states (week " + a.dataDate + "), wastewater " + Object.entries(w.pathogens).map(([k, p]) => k + " " + Object.keys(p.d).length + " states / " + p.sites + " sites (week " + p.dataDate + ")").join(", "));
console.log("lyme-counties.json " + kb("lyme-counties.json") + ": " + Object.keys(l.d).length + " counties, " + l.year + ", " + l.mapped + " cases mapped, not mapped " + JSON.stringify(l.notMapped));
