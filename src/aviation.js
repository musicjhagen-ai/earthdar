// Aviation weather: all airport weather reports (METAR) of the world as one compact JSON, for the Airports layer and the Weather Stations layer.
//   GET /api/metar               every station: { time, fields, rows }
//   GET /api/metar?bbox=w,s,e,n  only the stations inside the box (quantize the box on the client so that requests share a cache entry)
// Source: NOAA Aviation Weather Center bulk file metars.cache.csv.gz (US government work, public domain). aviationweather.gov sends no CORS headers,
// so browsers cannot read it directly. One upstream fetch per 10 minutes per Cloudflare data center; the client asks at most every 10 minutes.
// Free plan: every call counts against the 100,000 Worker requests a day and each uncached call decodes about 1 MB of CSV (measured at about 6 ms of
// plain JavaScript in Node; the cache answers every later call without decoding). If Cloudflare ever reports error 1102 here, move the decode to the
// GitHub Action (pipeline) and let the Worker only pass the stored file through.

const SOURCE = "https://aviationweather.gov/data/cache/metars.cache.csv.gz";
const TTL = 600;
export const METAR_FIELDS = ["id", "lat", "lon", "t", "td", "wdir", "wspd", "wgst", "vis", "wx", "cat", "alt", "obs", "raw"];

const HEADERS = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" };

const num = (v) => { if (v === "" || v === undefined) return null; const x = Number(v); return Number.isFinite(x) ? x : null; };

/** the CSV text of the bulk file -> { fields, rows } with the newest report of every station.
 *  Speed matters (free plan: 10 ms of CPU): after the quoted raw report the line is walked column by column with indexOf and only the 13 needed columns are cut out. */
export function parseMetarCsv(text) {
  const lines = text.split(String.fromCharCode(10));
  // the file may start with notes before the header row (it begins "raw_text,station_id,...")
  let h = 0;
  while (h < lines.length && !lines[h].startsWith("raw_text,")) h++;
  const head = lines[h].split(","), at = (name) => head.indexOf(name) - 1;   // column index counted after the raw report
  const I = { id: at("station_id"), obs: at("observation_time"), lat: at("latitude"), lon: at("longitude"), t: at("temp_c"), td: at("dewpoint_c"), wdir: at("wind_dir_degrees"),
    wspd: at("wind_speed_kt"), wgst: at("wind_gust_kt"), vis: at("visibility_statute_mi"), alt: at("altim_in_hg"), wx: at("wx_string"), cat: at("flight_category") };
  const last = Math.max(...Object.values(I)), want = new Array(last + 1).fill(null);
  Object.entries(I).forEach(([k, i]) => { want[i] = k; });
  const by = new Map(), f = {};
  for (let n = h + 1; n < lines.length; n++) {
    const line = lines[n];
    if (line.length < 20) continue;
    let raw, pos;
    if (line.charCodeAt(0) === 34) { const k = line.indexOf('",'); if (k < 0) continue; raw = line.slice(1, k); pos = k + 2; }
    else { const k = line.indexOf(","); raw = line.slice(0, k); pos = k + 1; }
    for (let c = 0; c <= last; c++) {
      let e = line.indexOf(",", pos); if (e < 0) e = line.length;
      const name = want[c]; if (name !== null) f[name] = line.slice(pos, e);
      pos = e + 1;
    }
    const lat = num(f.lat), lon = num(f.lon), id = f.id;
    if (!id || lat === null || lon === null) continue;
    const old = by.get(id);
    if (old && old[12] >= f.obs) continue;
    const altIn = num(f.alt);
    by.set(id, [id, lat, lon, num(f.t), num(f.td), num(f.wdir), num(f.wspd), num(f.wgst), num(f.vis.replace("+", "")), f.wx || null, f.cat || null,
      altIn === null ? null : Math.round(altIn * 338.639) / 10, f.obs, raw]);
  }
  return { fields: METAR_FIELDS, rows: [...by.values()] };
}

async function gunzipText(res) {
  const buf = new Uint8Array(await res.arrayBuffer());
  // normally the body is gzip data; if a proxy already decoded it, it is plain text
  if (buf[0] === 0x1f && buf[1] === 0x8b) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return new TextDecoder().decode(buf);
}

function reply(body, status = 200) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { ...HEADERS, "cache-control": "public, max-age=" + (status === 200 ? TTL : 0) } });
}

/** the full world as JSON text, from the data center's cache or from NOAA */
async function worldText(ctx) {
  const cache = caches.default, key = new Request("https://earthdar.com/__metar-world", { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit.text();
  const res = await fetch(SOURCE, { headers: { "user-agent": "Earthdar/1.0 (+https://earthdar.com)" }, cf: { cacheTtl: 120 } });
  if (!res.ok) throw new Error("METAR source " + res.status);
  const data = parseMetarCsv(await gunzipText(res));
  data.time = new Date().toISOString();
  const text = JSON.stringify({ time: data.time, fields: data.fields, rows: data.rows });
  ctx.waitUntil(cache.put(key, new Response(text, { headers: { "content-type": "application/json", "cache-control": "public, max-age=" + TTL } })));
  return text;
}

/** route handler: GET /api/metar[?bbox=w,s,e,n] */
export async function metar(url, env, ctx) {
  try {
    const bb = url.searchParams.get("bbox");
    let box = null;
    if (bb) {
      box = bb.split(",").map(Number);
      if (box.length !== 4 || box.some((x) => !Number.isFinite(x))) return reply({ error: "bbox must be w,s,e,n" }, 400);
    }
    const text = await worldText(ctx);
    if (!box) return reply(text);
    const d = JSON.parse(text), [w, s, e, n] = box;
    const wraps = e < w;   // a box across the date line
    d.rows = d.rows.filter((r) => r[1] >= s && r[1] <= n && (wraps ? r[2] >= w || r[2] <= e : r[2] >= w && r[2] <= e));
    return reply(d);
  } catch (err) {
    return reply({ error: "aviation weather unavailable" }, 502);
  }
}
