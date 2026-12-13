// Finds links to pages that do not exist in public/ (the English pages): run after a cut (src/keep.js) or any change to the page list.
//   node tools/link-check.mjs
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public");
const langs = new Set(["es","pt","de","ja","fr","zh","ar","ko","id","th","ru","hi","it"]);
const skip = new Set(["data","js","css","fonts","icons","og","brand","i18n"]);
const files = [];
(function walk(d){ for (const f of fs.readdirSync(d,{withFileTypes:true})) { const p=path.join(d,f.name); if (f.isDirectory()) { if (d===root && (langs.has(f.name)||skip.has(f.name))) continue; walk(p);} else if (f.name.endsWith(".html")) files.push(p);} })(root);
const bad = {};
const exists = (u) => { u=u.split("#")[0].split("?")[0]; if(!u||u==="/") return true; if (/^\/(api|data|owner|today|feeds|hurricanes|earthquakes|js|css|fonts|icons|og|brand|i18n|ads\.txt|sitemap|robots|manifest|favicon)/.test(u)) return true; const f=path.join(root,u); return fs.existsSync(f+".html")||fs.existsSync(f); };
for (const f of files) { const h = fs.readFileSync(f,"utf8"); for (const m of h.matchAll(/href="(\/[^"]*)"/g)) if (!exists(m[1])) (bad[m[1]] = bad[m[1]]||new Set()).add(path.relative(root,f)); }
for (const [u,s] of Object.entries(bad).sort((a,b)=>b[1].size-a[1].size)) console.log(u, s.size, [...s].slice(0,2).join(","));
console.log("pages scanned", files.length, "broken targets", Object.keys(bad).length);
process.exitCode = Object.keys(bad).length ? 1 : 0;
