// Tap Water Quality and PFAS: the parts shared by the data job (pipeline/water/build-water.mjs), the page builder (src/water-pages.js) and the tests (tools/water.test.mjs).
// Pure functions only: no file or network access here.
//
// What the data is (all US federal, public domain; see the notes in build-water.mjs):
//   SDWIS / ECHO "SDWA" bulk download   water systems, violations, the cities a system lists as served
//   UCMR 5 occurrence data              PFAS (29 compounds) and lithium measured at the plant, 2023 to 2025
//   EPA Water System Boundaries         service area polygons of the community water systems

/** one line of a CSV file (RFC 4180 quotes, "" for a quote inside quotes) into its fields; a line with no quote takes the fast path */
export function csvLine(line) {
  if (line.indexOf('"') < 0) return line.split(",");
  const out = []; let i = 0; const n = line.length;
  while (i <= n) {
    if (line[i] === '"') {
      let s = ""; i++;
      for (;;) {
        const j = line.indexOf('"', i);
        if (j < 0) { s += line.slice(i); i = n; break; }
        s += line.slice(i, j);
        if (line[j + 1] === '"') { s += '"'; i = j + 2; continue; }
        i = j + 1; break;
      }
      out.push(s); i++;   // skip the comma
    } else {
      const j = line.indexOf(",", i);
      if (j < 0) { out.push(line.slice(i)); break; }
      out.push(line.slice(i, j)); i = j + 1;
      if (i === n) { out.push(""); break; }
    }
  }
  return out;
}

/** "09/28/2026" (SDWIS) or "9/27/2023" (UCMR) into "2026-09-28"; "" when it is not a date */
export function isoDate(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim());
  return m ? m[3] + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0") : "";
}

/** "SAINT PAUL" and "St. Paul" and "ST PAUL" are one place; "CITY OF X", "TOWN OF X", "X WATER DEPARTMENT" lose their ornament */
export function normPlace(s) {
  let t = String(s || "").toUpperCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " AND ").replace(/[.'’]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
  t = t.replace(/^(CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP|CITY AND COUNTY|CONSOLIDATED GOVERNMENT|CHARTER TOWNSHIP) OF /, "")
    .replace(/ (CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP|MUNICIPALITY|CDP|METRO GOVERNMENT|CITY AND COUNTY)$/, "")
    .replace(/^SAINT /, "ST ").replace(/^SAINTE /, "STE ").replace(/^FORT /, "FT ").replace(/^MOUNT /, "MT ").replace(/ SAINT /, " ST ");
  return t.trim();
}

/** the place name a utility's name starts with: "CITY OF HOUSTON", "HOUSTON, CITY OF", "HOUSTON WATER DEPT", "HOUSTON MUNICIPAL UTILITIES" give HOUSTON; "" when no plain pattern */
export function placeOfSystemName(name) {
  let t = String(name || "").toUpperCase().replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
  const m = /^(.*?),?\s+(CITY|TOWN|VILLAGE|BOROUGH) OF$/.exec(t);
  if (m) return normPlace(m[1]);
  const a = /^(?:THE )?(?:CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP|CHARTER TOWNSHIP) OF (.+?)(?: (?:WATER|UTILIT|MUNICIPAL|PUBLIC|DEPARTMENT|DEPT|DIVISION|WATERWORKS|WATER WORKS|SEWER|AUTHORITY|DISTRICT|SYSTEM|BOARD|COMMISSION|SERVICES?|PWS|WTP|UTILITIES).*)?$/.exec(t);
  if (a) return normPlace(a[1]);
  const b = /^(.+?) (?:CITY |TOWN |VILLAGE |MUNICIPAL |PUBLIC )?(?:WATER|UTILIT\w*|WATERWORKS|WATER WORKS|WATER AND SEWER|WATER DEPARTMENT|WATER DEPT|WATER SYSTEM|WATER AUTHORITY|WATER DISTRICT|WATER COMMISSION|PUBLIC WORKS|MUNICIPAL UTILITIES)\b.*$/.exec(t);
  return b ? normPlace(b[1]) : "";
}

/**
 * The water systems that serve a city, from three kinds of evidence:
 *   boundary  the center of the city lies inside the system's service area polygon (EPA boundaries)
 *   listed    the system lists the city in its served areas (SDWIS) or sits in the city with a name that is the city's own
 *   (a system found by neither is not offered)
 * `cands` = [{ id, pop, boundary: bool, listed: bool, ... }]. Returns the systems to show, biggest first: at most `max`, always the biggest match, and others only when they serve
 * at least 5 % of the people of the biggest one (a mobile home park inside Houston does not make Houston's page). `more` counts the matches that were left out.
 */
export function pickSystems(cands, max = 4) {
  const ok = cands.filter((c) => (c.boundary || c.listed) && c.pop > 0);
  // systems that sell to the city and that the city buys from are both worth a line, but a match by boundary or by listing counts first; ties go to the larger system
  ok.sort((a, b) => (b.boundary + b.listed) - (a.boundary + a.listed) || b.pop - a.pop);
  if (!ok.length) return { systems: [], more: 0 };
  const lead = ok.reduce((a, c) => (c.pop > a.pop ? c : a), ok[0]);
  const keep = ok.filter((c) => c === lead || c.pop >= lead.pop * 0.05);
  keep.sort((a, b) => b.pop - a.pop);
  return { systems: keep.slice(0, max), more: ok.length - Math.min(keep.length, max) };
}

/** is the point (lon, lat) inside the polygon ring list (GeoJSON: first ring outer, the others holes)? */
export function inPolygon(lon, lat, rings) {
  let inside = false;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]; let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    if (r === 0) inside = hit; else if (hit) inside = false;
  }
  return inside;
}
export function inGeometry(lon, lat, g) {
  if (!g) return false;
  if (g.type === "Polygon") return inPolygon(lon, lat, g.coordinates);
  if (g.type === "MultiPolygon") return g.coordinates.some((p) => inPolygon(lon, lat, p));
  return false;
}

/** PFAS limits EPA set in April 2024 (parts per trillion = ng/L). PFOA and PFOS: 4.0 each, which EPA proposed (May 2026) to keep, with the compliance date moved from 2029 to 2031.
 *  PFHxS, PFNA and HFPO-DA (GenX) 10 each, and a hazard index for mixtures: EPA proposed in May 2026 to withdraw these. Status checked 2026-12-04, see the notes in build-water.mjs. */
export const PFAS_LIMITS = { PFOA: 4, PFOS: 4, PFHxS: 10, PFNA: 10, "HFPO-DA": 10 };
export const PFAS_KEPT = new Set(["PFOA", "PFOS"]);   // the two limits EPA is keeping
export const PFAS_NAMES = { PFOA: "PFOA", PFOS: "PFOS", PFHxS: "PFHxS", PFNA: "PFNA", "HFPO-DA": "GenX (HFPO-DA)" };

/** the source of the water in plain words, from SDWIS PRIMARY_SOURCE_CODE */
export const SOURCE_TEXT = { GW: "Groundwater", SW: "Surface water", GWP: "Purchased groundwater", SWP: "Purchased surface water", GU: "Groundwater under the influence of surface water" };

/** money-free plain labels of the violation types */
export const VIOL_TYPE = { MCL: "Over a legal limit (MCL)", TT: "Treatment technique", MRDL: "Disinfectant over the limit (MRDL)", LCR: "Lead and copper rule" };

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2024-03-15" into "March 2024" */
export function monthYear(iso) { const m = /^(\d{4})-(\d\d)/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + m[1] : ""; }
/** "2024-03-15" into "March 15, 2024" */
export function longDate(iso) { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : ""; }
export const commas = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * Plain, dated labels for one water system's records. Never a verdict: only what the records say.
 *   v  = [{ c: contaminant, t: type code, n: how many, from: iso, to: iso or "", open: bool }] health-based violations in the window
 *   pf = { n: tests, y0, y1, over: [{ c, v (ppt), d (iso) }], det: [{ c, v, d }] } or null when the system has no UCMR 5 result
 */
export function violationLabel(v, sinceYear) {
  if (!v || !v.length) return "No health-based violations reported since " + sinceYear;
  const latest = v.reduce((a, x) => ((x.to || x.from) > (a.to || a.from) ? x : a), v[0]);
  const total = v.reduce((a, x) => a + x.n, 0);
  return total + " health-based violation" + (total === 1 ? "" : "s") + " reported since " + sinceYear + ", the latest in " + monthYear(latest.to || latest.from);
}
export function pfasLabel(pf) {
  if (!pf) return "No UCMR 5 PFAS results found for this system";
  const kept = (pf.over || []).filter((o) => PFAS_KEPT.has(o.c));
  if (kept.length) { const y = [...new Set(kept.map((o) => o.d.slice(0, 4)))].sort().join(" and "); return kept.map((o) => o.c).filter((c, i, a) => a.indexOf(c) === i).join(" and ") + " at or above EPA's 4.0 ppt limit in " + y + " " + (y.includes(" and ") ? "tests" : "test"); }
  if ((pf.over || []).length) return pf.over.map((o) => o.c).filter((c, i, a) => a.indexOf(c) === i).join(", ") + " above the 2024 EPA limit (10 ppt) in " + [...new Set(pf.over.map((o) => o.d.slice(0, 4)))].sort().join(" and ") + " tests";
  if ((pf.det || []).length) return "PFAS found in " + pf.y0 + (pf.y1 !== pf.y0 ? " to " + pf.y1 : "") + " tests, none above an EPA limit";
  return "No PFAS found at or above the testing minimum in " + pf.y0 + (pf.y1 !== pf.y0 ? " to " + pf.y1 : "") + " tests";
}

/** the map color class of a system: 0 no health-based violation and no PFAS over a limit, 1 violations only, 2 PFAS only, 3 both; and the PFAS class: 0 no result, 1 none found, 2 found below limits, 3 PFOA or PFOS at or above 4.0 ppt, 4 only the withdrawn-proposal compounds above 10 */
export function pfasClass(pf) {
  if (!pf) return 0;
  if ((pf.over || []).some((o) => PFAS_KEPT.has(o.c))) return 3;
  if ((pf.over || []).length) return 4;
  return (pf.det || []).length ? 2 : 1;
}
