// World price levels as one small static file: public/data/static/world-prices.json
//   World Bank Open Data, World Development Indicators, PA.NUS.PRVT.PLI "Price level index (Households and NPISHs Final consumption expenditure)",
//   most recent value per country (CC BY 4.0, https://datacatalog.worldbank.org/public-licenses#cc-by). It is the live successor of the archived
//   PA.NUS.PPPC.RF (price level ratio of the PPP conversion factor to the market exchange rate; the API no longer serves it): the same idea, ICP 2021 based.
//   Every country's value is divided by the US value of the same series (latest year), so the page reads "prices vs the US = 100".
//   Aggregates (regions, income groups) are dropped. Re-run any time:  node pipeline/static/build-world-prices.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/world-prices.json");
const ID = "PA.NUS.PRVT.PLI";
const get = async (u) => { const r = await fetch(u, { headers: { "User-Agent": "earthdar-build/1.0" } }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); };

const [meta, data] = await Promise.all([
  get("https://api.worldbank.org/v2/country?format=json&per_page=400"),
  get(`https://api.worldbank.org/v2/country/all/indicator/${ID}?format=json&per_page=20000&mrnev=1`),
]);
const real = new Set(meta[1].filter((c) => c.region && c.region.id !== "NA").map((c) => c.id));   // ISO3 ids of real economies (aggregates have region NA)
const rows = data[1].filter((r) => r.value != null && real.has(r.countryiso3code));
const us = rows.find((r) => r.countryiso3code === "USA");
if (!us) throw new Error("no US value");
const d = {};
for (const r of rows) d[r.countryiso3code] = { v: Math.round((r.value / us.value) * 1000) / 10, y: +r.date };
const j = {
  id: ID, name: "Price level index, household consumption (US = 100)",
  source: "World Bank, World Development Indicators", url: "https://data.worldbank.org/indicator/" + ID, license: "CC BY 4.0",
  updated: data[0].lastupdated, usYear: +us.date, usValue: us.value, n: Object.keys(d).length, d,
};
fs.writeFileSync(out, JSON.stringify(j));
console.log("wrote", out, j.n, "countries; US year", j.usYear, "updated", j.updated);
