// node tools/check-article.mjs [--links] <slug> ...   checks content/articles/<slug>.json against research/ARTICLE-BRIEF.md; --links also opens every source
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), dir = path.join(root, "content/articles");
const links = process.argv.includes("--links");
let slugs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!slugs.length) slugs = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
const words = (s) => s.split(/\s+/).filter(Boolean).length;
let bad = 0;
for (const slug of slugs) {
  const p = [], a = JSON.parse(fs.readFileSync(path.join(dir, slug + ".json"), "utf8"));
  const n = words(a.about || ""), S = a.sources || [], heads = (a.about || "").split(/\n\s*\n/).filter((b) => b.startsWith("## "));
  if (n < 1600 || n > 2600) p.push("words " + n + " (1,700 to 2,300)");
  if (heads.length < 5 || heads.length > 10) p.push("headings " + heads.length);
  if (!a.headline || words(a.headline) > 14) p.push("headline"); if (!a.dek || a.dek.length > 240) p.push("dek length");
  if (S.length < 8 || S.length > 16) p.push("sources " + S.length);
  if (!Array.isArray(a.numbers) || a.numbers.length < 4 || a.numbers.length > 6) p.push("numbers rows"); if (!a.faq || a.faq.length < 5) p.push("faq");
  const cited = new Set([...(a.about || "").matchAll(/\[(\d+)\]/g)].map((m) => +m[1]).concat((a.numbers || []).map((r) => r[2])));
  for (const c of cited) if (!S[c - 1]) p.push("citation [" + c + "] has no source");
  S.forEach((s, i) => { if (!cited.has(i + 1)) p.push("source " + (i + 1) + " is never cited"); if (!/^https:\/\//.test(s.url || "")) p.push("source " + (i + 1) + " url"); if (!s.title || !s.publisher) p.push("source " + (i + 1) + " title or publisher"); if (/wikipedia|medium\.com|quora|reddit/.test(s.url)) p.push("source " + (i + 1) + " not allowed"); });
  const all = JSON.stringify([a.headline, a.dek, a.about, a.numbers, a.faq]);
  for (const [re, w] of [[/—/, "em dash"], [/<\w/, "HTML"], [/\*\*|\]\(/, "markdown"], [/lower 48/i, "lower 48"], [/in today's|delve|tapestry|testament to|game.chang/i, "stock phrase"], [/\bour (scientists|team|experts|tests)\b/i, "invented staff"]]) if (re.test(all)) p.push(w);
  // Joe's style rules (research/ARTICLE-BRIEF.md): every hit is printed with its sentence
  const text = [a.headline, a.dek, a.about, ...(a.numbers || []).map((r) => r[1]), ...(a.faq || []).flat()].join("\n").replace(/\s*\[\d+\]/g, "").replace(/[\u2018\u2019]/g, "'");
  const sents = text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
  const STYLE = [[/\b(?:is|are|was|were)(?: not|n't) (?:just |only |simply |merely )?(?:an? |the )?[^.,;]{2,60}[,;] (?:it|they|but|that)\b/i, "not X, it's Y"], [/\bnot (?:just|only|merely|simply)\b/i, "not just X"], [/\b(?:actual|actually|really|truly)\b/i, "actually/really"],
    [/\b(?:each|every) \w+(?: \w+)? (?:has|gets|carries|brings|comes with) its own\b/i, "each X has its own Y"], [/, and (?:the|that|this|it|its|it's)\b[^,.]{0,45}\b(?:matters?|counts|shows|the point|the catch)\b/i, "tacked-on comment"],
    [/\b(?:why|what|how) [^.?]{1,50}\b(?:matters?|really|actually)\b/i, "why X matters"], [/\bThe (?:map|layer|page|legend)(?: here| above)? (?:shows|gives|draws|has|uses|colors|marks|tells|lets|wants|knows|takes|does|plots|displays|combines|covers|reads)\b/, "The map shows (write: This map shows)"]];
  for (const x of sents) { for (const [re, w] of STYLE) if (re.test(x)) p.push("\n    style, " + w + ": " + x.slice(0, 170)); const k = words(x); if (k > 34) p.push("\n    long sentence (" + k + " words): " + x.slice(0, 120)); }
  if (!fs.existsSync(path.join(root, "research/article-claims", slug + ".md"))) p.push("no claims table");
  if (links) for (const [i, s] of S.entries()) { try { const r = await fetch(s.url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) }); if ([404, 410].includes(r.status) || r.status >= 500) p.push("source " + (i + 1) + " HTTP " + r.status + " " + s.url); } catch (e) { p.push("source " + (i + 1) + " unreachable " + s.url); } }
  if (p.length) bad++;
  console.log(slug.padEnd(28), n + " words", S.length + " sources", p.length ? "PROBLEMS: " + p.join("; ") : "OK");
}
process.exit(bad ? 1 : 0);
