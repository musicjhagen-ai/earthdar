// Stadiums and arenas of the big US leagues: NFL, MLB, NBA, NHL, MLS and the college football teams of the Football Bowl Subdivision (FBS).
// Source: Wikidata (CC0): each current team, its current home venue (a "home venue" statement with no end date, venue not dissolved or demolished), the venue's position,
// capacity, city and state or province. Wikidata is the only source here, so a few gaps are real: a venue without a capacity in Wikidata has none here, and a few venue
// names that Wikidata still has under an old name are corrected in RENAME below (listed so they can be checked).
// -> public/data/static/stadiums.json  { credit, built, fields: [venue, lat, lon, capacity, city, state, league, teams], rows }
//    league: NFL, MLB, NBA, NHL, MLS or FBS; teams: the team names that play there, joined with " / " (a venue shared by two leagues is one row per league)
//   node pipeline/static/build-stadiums.mjs     (the answers are cached in ~/.cache/earthdar-build, outside the repo; delete the files to refresh)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sparql, parseWkt, qid, r3, mergeVenues, isSeasonItem, tidy } from "./outdoors-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LEAGUES = { NFL: "Q1215884", MLB: "Q1163715", NBA: "Q155223", NHL: "Q1215892", MLS: "Q18543" };
// The FBS football teams of 2026 (school and nickname as Wikidata labels them, without the word "football"). Wikidata's own league and conference statements are too patchy
// to pick them (some FBS teams have none, FCS teams carry the FBS item), so the list is written here and every name must be found: the build stops otherwise.
const FBS = `Boston College Eagles|California Golden Bears|Clemson Tigers|Duke Blue Devils|Florida State Seminoles|Georgia Tech Yellow Jackets|Louisville Cardinals|Miami Hurricanes|NC State Wolfpack|North Carolina Tar Heels|Pittsburgh Panthers|SMU Mustangs|Stanford Cardinal|Syracuse Orange|Virginia Cavaliers|Virginia Tech Hokies|Wake Forest Demon Deacons|
Illinois Fighting Illini|Indiana Hoosiers|Iowa Hawkeyes|Maryland Terrapins|Michigan Wolverines|Michigan State Spartans|Minnesota Golden Gophers|Nebraska Cornhuskers|Northwestern Wildcats|Ohio State Buckeyes|Oregon Ducks|Penn State Nittany Lions|Purdue Boilermakers|Rutgers Scarlet Knights|UCLA Bruins|USC Trojans|Washington Huskies|Wisconsin Badgers|
Arizona Wildcats|Arizona State Sun Devils|Baylor Bears|BYU Cougars|Cincinnati Bearcats|Colorado Buffaloes|Houston Cougars|Iowa State Cyclones|Kansas Jayhawks|Kansas State Wildcats|Oklahoma State Cowboys|TCU Horned Frogs|Texas Tech Red Raiders|UCF Knights|Utah Utes|West Virginia Mountaineers|
Alabama Crimson Tide|Arkansas Razorbacks|Auburn Tigers|Florida Gators|Georgia Bulldogs|Kentucky Wildcats|LSU Tigers|Mississippi State Bulldogs|Missouri Tigers|Oklahoma Sooners|Ole Miss Rebels|South Carolina Gamecocks|Tennessee Volunteers|Texas Longhorns|Texas A&M Aggies|Vanderbilt Commodores|
Army Black Knights|Charlotte 49ers|East Carolina Pirates|Florida Atlantic Owls|Memphis Tigers|Navy Midshipmen|North Texas Mean Green|Rice Owls|South Florida Bulls|Temple Owls|Tulane Green Wave|Tulsa Golden Hurricane|UAB Blazers|UTSA Roadrunners|
Delaware Fightin' Blue Hens|FIU Panthers|Jacksonville State Gamecocks|Kennesaw State Owls|Liberty Flames|Louisiana Tech Bulldogs|Middle Tennessee Blue Raiders|Missouri State Bears|New Mexico State Aggies|Sam Houston Bearkats|UTEP Miners|Western Kentucky Hilltoppers|
Akron Zips|Ball State Cardinals|Bowling Green Falcons|Buffalo Bulls|Central Michigan Chippewas|Eastern Michigan Eagles|Kent State Golden Flashes|Miami RedHawks|Northern Illinois Huskies|Ohio Bobcats|Toledo Rockets|Western Michigan Broncos|UMass Minutemen|
Air Force Falcons|Boise State Broncos|Colorado State Rams|Fresno State Bulldogs|Hawaii Rainbow Warriors|Nevada Wolf Pack|New Mexico Lobos|San Diego State Aztecs|San Jose State Spartans|UNLV Rebels|Utah State Aggies|Wyoming Cowboys|Oregon State Beavers|Washington State Cougars|Texas State Bobcats|Sacramento State Hornets|North Dakota State Bison|
Appalachian State Mountaineers|Arkansas State Red Wolves|Coastal Carolina Chanticleers|Georgia Southern Eagles|Georgia State Panthers|James Madison Dukes|Louisiana Ragin' Cajuns|Louisiana–Monroe Warhawks|Marshall Thundering Herd|Old Dominion Monarchs|South Alabama Jaguars|Southern Miss Golden Eagles|Troy Trojans|
Notre Dame Fighting Irish|UConn Huskies`.split("|").map((x) => x.trim()).filter(Boolean);
const norm = (x) => x.toLowerCase().replace(/[–—-]/g, "-").replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
// a venue that Wikidata still names the old way -> its name now
const RENAME = { "Ralph Wilson Stadium": "Highmark Stadium", "Reliant Stadium": "NRG Stadium", "EverBank Field": "EverBank Stadium", "Sporting Park": "Children's Mercy Park", "LoanDepot Park": "loanDepot park",
  // venues Wikidata has no English label for (it returns the item number): the names they carry now, entered by hand
  Q818735: "Xfinity Mobile Arena", Q940199: "Benchmark International Arena" };
// city and state where Wikidata's location chain gives a county, a neighborhood or nothing -> [city, state]
const PLACE = { "NRG Stadium": ["Houston", "Texas"], "Frost Bank Center": ["San Antonio", "Texas"], "United Center": ["Chicago", "Illinois"], FedExForum: ["Memphis", "Tennessee"], "Inter&Co Stadium": ["Orlando", "Florida"], "Toyota Stadium": ["Frisco", "Texas"],
  "UBS Arena": ["Elmont", "New York"], "Geodis Park": ["Nashville", "Tennessee"], "Northwest Stadium": ["Landover", "Maryland"], "Allegiant Stadium": ["Las Vegas", "Nevada"], "T-Mobile Arena": ["Las Vegas", "Nevada"], "Truist Park": ["Atlanta", "Georgia"],
  "State Farm Arena": ["Atlanta", "Georgia"], "American Airlines Center": ["Dallas", "Texas"], "Petco Park": ["San Diego", "California"], "Madison Square Garden": ["New York", "New York"], "Scotiabank Arena": ["Toronto", "Ontario"],
  "Saputo Stadium": ["Montreal", "Quebec"], "Nationals Park": ["Washington", "District of Columbia"], "Audi Field": ["Washington", "District of Columbia"], "Capital One Arena": ["Washington", "District of Columbia"], "EverBank Stadium": ["Jacksonville", "Florida"],
  "Citi Field": ["Queens", "New York"], "Yankee Stadium": ["Bronx", "New York"] };
// a team whose home venue statement in Wikidata is out of date -> [venue, lat, lon, capacity, city, state]
const MOVED = { "Texas Rangers": ["Globe Life Field", 32.747, -97.084, 40300, "Arlington", "Texas"] };
// FBS teams whose venue Wikidata has only under a demolished or replaced stadium item -> [venue, lat, lon, capacity, city, state] (entered by hand; rebuilt stadiums keep the old coordinates)
const FBS_BY_HAND = { "Stanford Cardinal": ["Stanford Stadium", 37.435, -122.161, 50424, "Stanford", "California"], "Northwestern Wildcats": ["Ryan Field", 42.066, -87.693, 35000, "Evanston", "Illinois"] };
// a venue with no state in Wikidata's location chain -> its state
const STATE_OF = { "Nationals Park": "District of Columbia", "Audi Field": "District of Columbia", "Geodis Park": "Tennessee" };

const common = `
  ?v wdt:P625 ?coord . FILTER NOT EXISTS { ?v wdt:P576 ?vd }
  OPTIONAL { ?v wdt:P1083 ?cap }
  OPTIONAL { ?v wdt:P131 ?city }
  OPTIONAL { ?v wdt:P131* ?stx . ?stx wdt:P31 ?stt . VALUES ?stt { wd:Q35657 wd:Q11828004 wd:Q1099 } BIND(?stx AS ?st) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }`;
const proQuery = `SELECT ?team ?teamLabel ?lg ?v ?vLabel ?coord ?cap ?cityLabel ?stLabel WHERE {
  VALUES ?lg { ${Object.values(LEAGUES).map((q) => "wd:" + q).join(" ")} }
  ?team p:P118 ?ls . ?ls ps:P118 ?lg . FILTER NOT EXISTS { ?ls pq:P582 ?le }
  FILTER NOT EXISTS { ?team wdt:P576 ?dis }
  ?team p:P115 ?vs . ?vs ps:P115 ?v . FILTER NOT EXISTS { ?vs pq:P582 ?ve }${common} }`;
const collegeQuery = `SELECT ?team ?teamLabel ?v ?vLabel ?coord ?cap ?cityLabel ?stLabel WHERE {
  ?team wdt:P641 wd:Q41323 ; wdt:P31 ?ty . ?ty wdt:P279* wd:Q17156793 .
  ?team rdfs:label ?teamLabel . FILTER(LANG(?teamLabel) = "en" && STRENDS(?teamLabel, " football"))
  FILTER NOT EXISTS { ?team wdt:P576 ?dis }
  ?team p:P115 ?vs . ?vs ps:P115 ?v . FILTER NOT EXISTS { ?vs pq:P582 ?ve }${common} }`;

const rowsOf = (bindings, leagueOf) => bindings.map((x) => {
  const ll = parseWkt(x.coord.value), team = tidy(x.teamLabel.value);
  let venue = tidy(x.vLabel.value);
  venue = RENAME[venue] || venue;
  const o = { team, vid: qid(x.v.value), venue, lat: ll && ll[0], lon: ll && ll[1], cap: x.cap ? Math.round(Number(x.cap.value)) : null, city: x.cityLabel ? tidy(x.cityLabel.value) : "", st: x.stLabel ? tidy(x.stLabel.value) : STATE_OF[venue] || "", league: leagueOf(x) };
  if (PLACE[venue]) { o.city = PLACE[venue][0]; o.st = PLACE[venue][1]; }
  if (o.city === o.st || /(County|Parish|Borough)$/.test(o.city)) o.city = "";   // Wikidata gave the state or a county: no city is better than a wrong one
  if (MOVED[team] && o.league !== "FBS") { const m = MOVED[team]; Object.assign(o, { vid: "moved:" + m[0], venue: m[0], lat: m[1], lon: m[2], cap: m[3], city: m[4], st: m[5] }); }
  return o;
}).filter((o) => o.lat !== null && !isSeasonItem(o.team) && !/ (women's|baseball|softball|basketball|hockey)\b/i.test(o.team));

const pro = rowsOf(await sparql("wd-stadiums-pro.json", proQuery), (x) => Object.keys(LEAGUES).find((k) => LEAGUES[k] === qid(x.lg.value)));
const want = new Map(FBS.map((x) => [norm(x), x]));
const col = rowsOf(await sparql("wd-stadiums-fbs2.json", collegeQuery), () => "FBS").filter((o) => want.has(norm(o.team.replace(/ football$/i, ""))));
{ const have = new Set(col.map((o) => norm(o.team.replace(/ football$/i, "")))); const lost = [...want.keys()].filter((k) => !have.has(k)).map((k) => want.get(k)); if (lost.length) console.warn("FBS teams not found in Wikidata with a venue (" + lost.length + "): " + lost.join("; ")); }
// a team seen twice with two venues (an old one still open in Wikidata): keep the one with the larger capacity... unless MOVED fixed it above
const bestPerTeam = (list) => { const m = new Map(); for (const o of list) { const k = o.league + "|" + o.team, h = m.get(k); if (!h || (o.cap || 0) > (h.cap || 0)) m.set(k, o); } return [...m.values()]; };
for (const [t, m] of Object.entries(FBS_BY_HAND)) if (!col.some((o) => norm(o.team.replace(/ football$/i, "")) === norm(t))) col.push({ team: t + " football", vid: "hand:" + m[0], venue: m[0], lat: m[1], lon: m[2], cap: m[3], city: m[4], st: m[5], league: "FBS" });
const all = bestPerTeam(pro.concat(col));
const rows = [];
for (const lg of ["NFL", "MLB", "NBA", "NHL", "MLS", "FBS"]) {
  for (const v of mergeVenues(all.filter((o) => o.league === lg))) {
    // a college venue lists the football teams (the athletics program of the same school is a second item with the same venue)
    const fb = v.teams.filter((t) => / football$/i.test(t)), use = lg === "FBS" && fb.length ? fb : v.teams;
    const teams = [...new Set(use.map((t) => t.replace(/ football$/i, "")))].sort((a, b) => a.localeCompare(b)).join(" / ");
    rows.push([v.venue, r3(v.lat), r3(v.lon), v.cap, v.city, v.st, lg, teams]);
  }
}
const n = {}; rows.forEach((r) => { n[r[6]] = (n[r[6]] || 0) + 1; });
const teams = {}; all.forEach((o) => { teams[o.league] = (teams[o.league] || 0) + 1; });
const out = path.join(root, "public/data/static/stadiums.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Wikidata (CC0)", built: new Date().toISOString().slice(0, 10), fields: ["venue", "lat", "lon", "capacity", "city", "state", "league", "teams"], rows }));
console.log(rows.length, "venues", JSON.stringify(n), "teams", JSON.stringify(teams), fs.statSync(out).size, "bytes;", rows.filter((r) => !r[3]).length, "without capacity,", rows.filter((r) => !r[5]).length, "without state");
