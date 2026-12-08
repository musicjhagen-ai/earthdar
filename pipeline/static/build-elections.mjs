// US presidential election results by state, 2008-2024, as one small static file: public/data/static/elections-us-president.json
//   All five years: MIT Election Data and Science Lab, "U.S. President 1976-2024" (CC0), Harvard Dataverse, doi:10.7910/DVN/42MVDX, file 1976-2024-president.csv
//     https://dataverse.harvard.edu/api/access/datafile/13887042
//   Six 2012 states are set to the certified counts of Wikipedia's 2012 state table (see FIX), because MIT lists their early counts.
// Electoral votes per state are the apportionment of each census (2000: 2008; 2010: 2012, 2016, 2020; 2020: 2024), a fact table below, with the Maine and Nebraska
// district splits. Everything is checked against the national totals (popular vote and electoral vote) before the file is written; the build stops if one is off.
// Downloads are cached outside the repo (EARTHDAR_CACHE or ~/.cache/earthdar-elections), so a rebuild works offline.
//   node pipeline/static/build-elections.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/elections-us-president.json");
const cache = process.env.EARTHDAR_CACHE || path.join(os.homedir(), ".cache", "earthdar-elections");
fs.mkdirSync(cache, { recursive: true });
async function cached(name, url) {
  const f = path.join(cache, name);
  if (!fs.existsSync(f)) {
    const r = await fetch(url, { headers: { "User-Agent": "earthdar-build/1.0" } });
    if (!r.ok) throw new Error(url + " " + r.status);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(f, "utf8");
}

/* ---------- electoral votes by census apportionment (sums checked below) ---------- */
const ST = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const ap = (s) => Object.fromEntries(s.split(" ").map((x, i) => [ST[i], +x]));
const EV = {
  2008: ap("9 3 10 6 55 9 7 3 3 27 15 4 4 21 11 7 6 8 9 4 10 12 17 10 6 11 3 5 5 4 15 5 31 15 3 20 7 7 21 4 8 3 11 34 5 3 13 11 5 10 3"),
  2012: ap("9 3 11 6 55 9 7 3 3 29 16 4 4 20 11 6 6 8 8 4 10 11 16 10 6 10 3 5 6 4 14 5 29 15 3 18 7 7 20 4 9 3 11 38 6 3 13 12 5 10 3"),
  2024: ap("9 3 11 6 54 10 7 3 3 30 16 4 4 19 11 6 6 8 8 4 10 11 15 10 6 10 4 5 6 4 14 5 28 16 3 17 7 8 19 4 9 3 11 40 6 3 13 12 4 10 3"),
};
EV[2016] = EV[2020] = EV[2012];
/* a district that went the other way than its state: [state][year] = party that won the one district vote (Maine 2nd, Nebraska 2nd) */
const SPLIT = { ME: { 2016: "R", 2020: "R", 2024: "R" }, NE: { 2008: "D", 2020: "D", 2024: "D" } };
/* 2016 electors who did not vote as pledged: state -> [of the pledged winner's electors that broke away] (Clinton lost 5 in WA 4, HI 1; Trump lost 2 in TX; Maine's one was replaced) */
const FAITHLESS = { 2016: { WA: 4, HI: 1, TX: 2 } };

/* 2012: MIT's file has a few states at their early counts; these are the certified numbers [Obama, Romney] that Wikipedia's 2012 state table lists (they bring the national totals to the FEC's);
   the state's total votes moves by the same difference */
const FIX = { 2012: { CO: [1323102, 1185243], NJ: [2125101, 1477568], NY: [4485741, 2490431], ND: [124827, 188163], OH: [2827709, 2661437], WI: [1620985, 1407966] } };

const NAMES = {}, FULL = {}; // state name (lower case) -> abbreviation, and back, from the atlas file
for (const f of JSON.parse(fs.readFileSync(path.join(root, "public/data/static/atlas-us-states.json"), "utf8")).features) { NAMES[f.properties.n.toLowerCase()] = f.properties.ab; FULL[f.properties.ab] = f.properties.n; }

/* nominees: name, running mate, regex on the MIT candidate field */
const CAND = {
  2008: { d: ["Barack Obama", "Joe Biden", /^Obama,/i], r: ["John McCain", "Sarah Palin", /^McCain,/i] },
  2012: { d: ["Barack Obama", "Joe Biden", /^Obama,/i], r: ["Mitt Romney", "Paul Ryan", /^(Romney,|Mitt, Romney)/i] },
  2016: { d: ["Hillary Clinton", "Tim Kaine", /^Clinton, Hillary/i], r: ["Donald Trump", "Mike Pence", /^Trump, Donald/i] },
  2020: { d: ["Joe Biden", "Kamala Harris", /^Biden,/i], r: ["Donald Trump", "Mike Pence", /^Trump, Donald/i] },
  2024: { d: ["Kamala Harris", "Tim Walz", /^Harris, Kamala/i], r: ["Donald Trump", "JD Vance", /^Trump, Donald/i] },
};
/* national totals to check against (FEC official results; electoral votes as the Electoral College cast them) */
const CHECK = {
  2008: { d: 69498516, r: 59948323, dEV: 365, rEV: 173 },
  2012: { d: 65915795, r: 60933504, dEV: 332, rEV: 206 },
  2016: { d: 65853514, r: 62984828, dEV: 232, rEV: 306 }, // pledged; the Electoral College cast 227 / 304 (7 for others)
  2020: { d: 81268924, r: 74216154, dEV: 306, rEV: 232 },
  2024: { d: 75017613, r: 77302580, dEV: 226, rEV: 312 },
};

/* ---------- read the data ---------- */
const res = {}; // year -> ab -> { d, r, t }
function csv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f.replace(/\r$/, "")); f = ""; rows.push(row); row = []; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function mit(text) {
  const rows = csv(text), ix = Object.fromEntries(rows[0].map((h, i) => [h, i]));
  for (const c of rows.slice(1)) {
    const y = +c[ix.year];
    if (!CAND[y] || c[ix.office].toUpperCase() !== "US PRESIDENT" || (/true/i.test(c[ix.writein]) && c[ix.state_po] !== "DC")) continue; // (the file flags every DC candidate of 2020 as a write-in)
    const ab = c[ix.state_po], cand = c[ix.candidate];
    const e = ((res[y] ||= {})[ab] ||= { d: 0, r: 0, t: +c[ix.totalvotes] });
    for (const k of ["d", "r"]) if (CAND[y][k][2].test(cand)) e[k] += +c[ix.candidatevotes];
  }
}
mit(await cached("mit-president-1976-2024.csv", "https://dataverse.harvard.edu/api/access/datafile/13887042"));

/* ---------- assemble and check ---------- */
const years = [2008, 2012, 2016, 2020, 2024], states = {}, meta = {};
for (const y of years) {
  const tot = { d: 0, r: 0, t: 0, dEV: 0, rEV: 0 }, evSum = Object.values(EV[y === 2024 ? 2024 : y]).reduce((a, b) => a + b, 0);
  if (evSum !== 538) throw new Error(y + " apportionment sums to " + evSum);
  for (const ab of ST) {
    const x = res[y]?.[ab], fx = FIX[y]?.[ab];
    if (x && fx) { x.t += fx[0] + fx[1] - x.d - x.r; x.d = fx[0]; x.r = fx[1]; }
    if (!x || !x.d || !x.r || !x.t) throw new Error("missing " + y + " " + ab);
    const ev = EV[y][ab], sp = SPLIT[ab]?.[y], win = x.d > x.r ? "D" : "R";
    let dEV = win === "D" ? ev : 0, rEV = win === "R" ? ev : 0;
    if (sp && sp !== win) { if (sp === "D") { dEV++; rEV--; } else { rEV++; dEV--; } }
    (states[ab] ||= { n: FULL[ab] }).y ||= {};
    states[ab].y[y] = [x.d, x.r, x.t, dEV, rEV].concat(FAITHLESS[y]?.[ab] ? [FAITHLESS[y][ab]] : []);
    tot.d += x.d; tot.r += x.r; tot.t += x.t; tot.dEV += dEV; tot.rEV += rEV;
  }
  const c = CHECK[y];
  // MIT lists a few hundred votes less or more than the FEC for the major candidates in some years (rounding of the sources); the electoral votes must match exactly
  const off = Math.max(Math.abs(tot.d - c.d), Math.abs(tot.r - c.r));
  console.log(y, "D", tot.d, "R", tot.r, "total", tot.t, "EV", tot.dEV + "/" + tot.rEV, "popular off by", off);
  if (tot.dEV !== c.dEV || tot.rEV !== c.rEV) throw new Error(y + " electoral votes " + tot.dEV + "/" + tot.rEV);
  if (off > 100) throw new Error(y + " popular vote is off by " + off);
  meta[y] = { d: CAND[y].d.slice(0, 2), r: CAND[y].r.slice(0, 2), pd: tot.d, pr: tot.r, pt: tot.t, ed: tot.dEV, er: tot.rEV };
}
/* what the Electoral College cast in 2016 (7 electors voted for others) */
meta[2016].ed = 227; meta[2016].er = 304; meta[2016].eo = 7;
const data = {
  attribution: "MIT Election Data and Science Lab (CC0), Harvard Dataverse doi:10.7910/DVN/42MVDX",
  years, parties: { D: "Democratic", R: "Republican" }, meta, states,
  // [Democratic votes, Republican votes, total votes, Democratic electoral votes, Republican electoral votes, (electors who broke their pledge)]
};
fs.writeFileSync(out, JSON.stringify(data));
console.log("wrote", out, (fs.statSync(out).size / 1024).toFixed(1) + " KB");
