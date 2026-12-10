// GET /api/gdacs: the GDACS orange and red alerts of the last 14 days, the same GeoJSON the browser used to fetch itself from
//   https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=<14 days ago>&alertlevel=Orange;Red
// GDACS answers in 1 to 40 seconds and now and then with HTTP 400 "Timeout expired ... connection pool" (a 203-byte body). So no visitor waits for it:
//   - the answer is kept in R2 (env.GFS, key gdacs/events.json) next to the time it was stored; the Cloudflare cron (src/worker.js scheduled) refreshes it
//     every 30 minutes, and a visitor who finds it older than 30 minutes gets the stored copy at once while the Worker refreshes it in the background
//     (stale-while-revalidate); a copy up to 24 hours old is still served when GDACS is down;
//   - every upstream call has a 28 s timeout and is tried twice (the second time a moment later);
//   - nothing is ever deleted: a failed refresh leaves the stored copy as it is.
// Response: the GDACS GeoJSON as it came, with headers x-gdacs-age (seconds since it was fetched) and x-gdacs-stale ("1" when it is older than 30 minutes).
// When nothing is stored and GDACS fails: 502 {"error": "...", "retryAfter": 30}.

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const KEY = "gdacs/events.json";
export const FRESH_S = 30 * 60, STALE_S = 24 * 3600, TIMEOUT_MS = 28000;
const HEAD = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" };

export const gdacsUrl = (now = Date.now()) => "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=" + new Date(now - 14 * 864e5).toISOString().slice(0, 10) + "&alertlevel=Orange;Red";
/** true when the text is a GDACS event list (a FeatureCollection), not an error page or the 400 pool-timeout body */
export const validGdacs = (text) => { try { const j = JSON.parse(text); return !!j && j.type === "FeatureCollection" && Array.isArray(j.features); } catch (e) { return false; } };

/** Ask GDACS (twice at most); returns the body text, or throws. fetchImpl is for tests. */
export async function fetchGdacs(now = Date.now(), fetchImpl = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let last = "";
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetchImpl(gdacsUrl(now), { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const text = await r.text();
      if (r.ok && validGdacs(text)) return text;
      last = "HTTP " + r.status;
    } catch (e) { last = String(e && e.message || e); }
    console.log("gdacs: attempt " + (i + 1) + " failed: " + last);
    if (i === 0) await wait(1500);
  }
  throw new Error("GDACS unavailable (" + last + ")");
}

/** Fetch and store; returns { ok, bytes } and never throws. The stored copy is replaced only by a valid answer. */
export async function refreshGdacs(env, now = Date.now(), fetchImpl = fetch) {
  try {
    const text = await fetchGdacs(now, fetchImpl);
    await env.GFS.put(KEY, text, { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: "public, max-age=300" }, customMetadata: { fetched: String(Math.floor(now / 1000)) } });
    return { ok: true, bytes: text.length };
  } catch (e) { console.log("gdacs refresh failed: " + e.message); return { ok: false, error: e.message }; }
}

function reply(text, ageS) {
  const stale = ageS > FRESH_S;
  return new Response(text, { headers: { ...HEAD, "cache-control": "public, max-age=" + (stale ? 60 : 300), "x-gdacs-age": String(ageS), "x-gdacs-stale": stale ? "1" : "0" } });
}

export async function gdacsRoute(request, env, ctx) {
  const now = Date.now();
  let obj = null;
  try { obj = await env.GFS.get(KEY); } catch (e) { obj = null; }
  if (obj) {
    const fetched = Number(obj.customMetadata && obj.customMetadata.fetched) || Math.floor(obj.uploaded.getTime() / 1000), age = Math.max(0, Math.floor(now / 1000) - fetched);
    if (age <= STALE_S) {
      const text = await obj.text();
      if (age > FRESH_S && ctx && ctx.waitUntil) ctx.waitUntil(refreshGdacs(env));   // stale-while-revalidate
      return reply(text, age);
    }
  }
  // nothing stored (or older than a day): wait for GDACS, once
  const r = await refreshGdacs(env, now);
  if (r.ok) { const o2 = await env.GFS.get(KEY); if (o2) return reply(await o2.text(), 0); }
  return new Response(JSON.stringify({ error: "disaster alert source unavailable", retryAfter: 30 }), { status: 502, headers: { ...HEAD, "cache-control": "no-store" } });
}
