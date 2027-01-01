// The daily release (Joe, 2026-12-31: bring the cut pages back, 10 a day from Monday 2027-01-04).
//   node tools/release.mjs                 today's batch: writes src/released.js (then: npm run build / deploy)
//   node tools/release.mjs --date 2027-01-04   the batch of that day   --dry: only list it
//   node tools/release.mjs --preview [--all] [--first 110]   every page that is ready, for looking at them on this computer (use it in a separate worktree, never commit it)
//   node tools/release.mjs --verify        opens every released page of the last 7 days on earthdar.com; exit code 1 when one is not there
// The order is research/PAGE-RETURN-QUEUE.csv. A page goes out only when its text is there (content/articles/<path>.json) and passes tools/check-article.mjs; a page that is not ready
// or is on hold (research/PAGE-HOLD.txt: one path per line, then why) waits, and the next ready page takes its slot. Running it twice on one day adds nothing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { RELEASED } from "../src/released.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), PER_DAY = 10, START = "2027-01-04";
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const day = arg("--date") || new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()), dry = process.argv.includes("--dry"), preview = process.argv.includes("--preview");
if (preview && !/[\\/]worktrees[\\/]/.test(process.cwd())) { console.error("--preview writes every ready page into src/released.js: run it only in the preview worktree (.claude/worktrees/preview)"); process.exit(1); }
if (process.argv.includes("--verify")) {
  const since = new Date(Date.parse(day) - 7 * 864e5).toISOString().slice(0, 10), recent = Object.entries(RELEASED).filter(([, d]) => d >= since).map(([p]) => p); let bad = 0;
  for (const p of recent) { let ok = false; try { const r = await fetch("https://earthdar.com" + p, { redirect: "manual", signal: AbortSignal.timeout(30000) }), t = await r.text(); ok = r.status === 200 && t.includes('<ol class="facts">'); } catch (e) { /* counted below */ } if (!ok) { bad++; console.log("not live: " + p); } }
  console.log(recent.length - bad + " of " + recent.length + " recent pages are live"); process.exit(bad ? 1 : 0);
}
const read = (f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), "utf8") : "");
const hold = new Map(read("research/PAGE-HOLD.txt").split(/\r?\n/).filter((l) => l.startsWith("/")).map((l) => [l.split(/\s+/)[0], l.replace(/^\S+\s*/, "")]));
const queue = read("research/PAGE-RETURN-QUEUE.csv").split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(",")[2]);
const everything = process.argv.includes("--all");   // with --preview: pages without a text too, to look at their maps and data
const ready = (p) => {
  if (preview && everything) return "";
  if (hold.has(p)) return "on hold: " + hold.get(p);
  if (!fs.existsSync(path.join(root, "content/articles" + p + ".json"))) return "no text yet";
  try { execFileSync(process.execPath, [path.join(root, "tools/check-article.mjs"), p.slice(1)], { stdio: "pipe" }); return ""; } catch (e) { return "text check: " + String(e.stdout || e).trim(); }
};
const out = Object.assign({}, RELEASED), sentToday = Object.values(out).filter((d) => d === day).length, batch = [];
if (!preview && day < START) { console.log("The releases start on " + START + "; nothing to do on " + day); process.exit(0); }
const room = preview ? Infinity : PER_DAY - sentToday;
let missing = 0;
for (const p of arg("--first") ? queue.slice(0, +arg("--first")) : queue) {
  if (batch.length >= room || (missing > 200 && !preview)) break;
  if (out[p]) continue;
  const why = ready(p);
  if (why) { if (why !== "no text yet") console.log("waits  " + p + "  " + why); else missing++; continue; }
  batch.push(p); out[p] = day;
}
console.log(day + ": " + batch.length + " page(s)" + (sentToday ? " (" + sentToday + " already out today)" : "") + "\n  " + batch.join("\n  "));
if (!preview && batch.length < room) console.log("WARNING: only " + batch.length + " of " + room + " pages are ready; write the next texts");
if (!dry && batch.length) {
  const head = read("src/released.js").split("export const RELEASED")[0];
  fs.writeFileSync(path.join(root, "src/released.js"), head + "export const RELEASED = {\n" + Object.entries(out).map(([p, d]) => "  " + JSON.stringify(p) + ": " + JSON.stringify(d) + ",").join("\n") + "\n};\n");
}
