// Two live feeds for the world map pages, parsed here so that tools/worldstats.test.mjs can run the parsers without a Worker.
//   /api/fx          European Central Bank euro foreign exchange reference rates, daily (free reuse with source credit "European Central Bank")
//                    -> { date, base: "EUR", rates: { USD: 1.08, ... }, source }
//   /api/advisories  US State Department travel advisories (public domain US government work), RSS https://travel.state.gov/_res/rss/TAsTWs.xml
//                    -> { updated, source, items: [{ iso, name, level, label, date, url, text }] }   iso = the three-letter code in the advisory's address, upper case

export const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
export const ADVISORY_URL = "https://travel.state.gov/_res/rss/TAsTWs.xml";
const UA = "Earthdar/1.0 (+https://earthdar.com)";

// ECB XML -> { date, base, rates }. Rates are units of the currency per 1 EUR.
export function parseEcb(xml) {
  const date = (/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]/.exec(xml) || [])[1];
  const rates = {};
  for (const m of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) {
    const r = Number(m[2]);
    if (r > 0 && Number.isFinite(r)) rates[m[1]] = r;
  }
  if (!date || !Object.keys(rates).length) throw new Error("ECB feed has no rates");
  return { date, base: "EUR", rates, source: "European Central Bank" };
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—" };
export function decode(s) {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, d, h, n) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[n.toLowerCase()] != null ? ENT[n.toLowerCase()] : m));
}

// "Mexico Travel Advisory - Level 2: Exercise Increased Caution" -> { name: "Mexico", level: 2, label: "Exercise Increased Caution" }
export function parseTitle(title) {
  const m = /^(.*?)\s*(?:Travel Advisory)?\s+-\s+Level\s+([1-4])\s*:\s*(.*)$/i.exec(decode(title).replace(/\s+/g, " ").trim());
  return m ? { name: m[1].trim(), level: Number(m[2]), label: m[3].trim() } : null;
}

// the plain text at the top of an advisory (before its first list or heading), at most `max` characters, cut at a word
export function summary(html, max = 420) {
  const top = html.split(/<(?:ul|ol|h\d)\b/i)[0].replace(/<p\b[^>]*>|<\/p>|<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
  const t = decode(top).replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), sp = cut.lastIndexOf(" ");
  return cut.slice(0, sp > 200 ? sp : max).replace(/[,;:\s]+$/, "") + "…";
}

const MON = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
// "Wed, 02 Dec 2026" -> "2026-12-02"
export function isoDate(s) {
  const m = /(\d{1,2})\s+([A-Z][a-z]{2})\s+(\d{4})/.exec(s || "");
  return m && MON[m[2]] ? m[3] + "-" + MON[m[2]] + "-" + m[1].padStart(2, "0") : "";
}

// RSS -> advisories. Items without a country code in their address (the few regional notices) are left out.
export function parseAdvisories(xml) {
  const items = [], seen = new Set();
  for (const part of xml.split("<item>").slice(1)) {
    const tag = (n) => { const m = new RegExp("<" + n + ">([\\s\\S]*?)</" + n + ">").exec(part); return m ? m[1] : ""; };
    const t = parseTitle(tag("title")), link = decode(tag("link")).trim();
    const code = /destination\.([a-z]{3})\.html/i.exec(link);
    if (!t || !code) continue;
    const iso = code[1].toUpperCase();
    if (seen.has(iso)) continue;
    seen.add(iso);
    const desc = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(tag("description"));
    items.push({ iso, name: t.name, level: t.level, label: t.label, date: isoDate(tag("pubDate")), url: link, text: summary(desc ? desc[1] : decode(tag("description"))) });
  }
  if (!items.length) throw new Error("advisory feed has no items");
  const upd = /<dc:date>([^<]+)<\/dc:date>/.exec(xml);
  return { updated: upd ? upd[1] : "", source: "US Department of State", items };
}

async function text(url) {
  const r = await fetch(url, { headers: { "user-agent": UA }, cf: { cacheTtl: 600 } });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.text();
}
const J = (body, status, maxAge) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=" + maxAge } });

export async function fx() {
  try { return J(parseEcb(await text(ECB_URL)), 200, 21600); } catch (e) { return J({ error: "exchange rate source unavailable" }, 502, 0); }
}
export async function advisories() {
  try { return J(parseAdvisories(await text(ADVISORY_URL)), 200, 21600); } catch (e) { return J({ error: "advisory source unavailable" }, 502, 0); }
}
