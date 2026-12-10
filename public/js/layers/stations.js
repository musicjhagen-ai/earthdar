/* Live Weather Stations (layer "stations").
   One point layer that merges the observation networks below into one GeoJSON source and draws the field you pick (Temp | Wind | Gusts | Pressure |
   Humidity | Visibility) as colored numbers (a weather map) and, for wind, as barbs. MapLibre's symbol collision declutters by zoom.
   Networks, all keyless; the browser calls them directly unless noted (every one sends CORS headers except the two that go through the Worker):
     METAR   NOAA Aviation Weather Center, every airport worldwide        Worker: /api/metar (src/aviation.js)       public domain
     NDBC    NOAA buoys and coastal stations                               Worker: /api/stations/buoys (src/stations.js)  public domain
     JMA     Japan, AMeDAS, 10 minutes                                     Public Data License 1.0, cite the source
     IMGW    Poland, IMGW-PIB automatic stations                           statutory re-use of public sector information, cite IMGW-PIB
     TAWES   Austria, GeoSphere Austria, 10 minutes                        CC BY 4.0
     SMN     Switzerland, MeteoSwiss automatic stations, 10 minutes        "may be used without restriction; the source must be cited"
     SMHI    Sweden, SMHI, hourly                                          CC BY 4.0 ("Creative commons Erkannande 4.0 SE")
     KNMI    Netherlands, Buienradar feed, 10 minutes                      free with credit and a link to buienradar.nl
     ECCC    Canada, SWOB-realtime automatic stations                      ECCC licence: commercial use allowed, attribute
   The stations near the center of the view are a list in the side panel (ctx.setItems); a station opens its readings there; the legend carries the colors and the unit button.
   Asks the sources at most every 10 minutes, and not at all while the tab is hidden. For testing against another host:
   localStorage earthdar.stations.base = "http://host:port/api/"  (the layer then calls <base>metar and <base>stations/buoys). */
(function () {
  "use strict";
  const KT = 0.514444, MPH = 2.23694;
  const REFRESH = 600000, MAX_AGE = 3 * 3600;
  const UNITS = {
    temp: [["c", "°C"], ["f", "°F"]],
    wind: [["kmh", "km/h"], ["mph", "mph"], ["kt", "kt"], ["ms", "m/s"]],
    pres: [["hpa", "hPa"], ["inhg", "inHg"]],
    vis: [["km", "km"], ["mi", "mi"]],
  };
  const SPEED_K = { kmh: 3.6, mph: MPH, kt: 1 / KT, ms: 1 };
  // field -> property, unit family, color ramp [value, color]; colors are dark enough to read on the map with a white halo
  const FIELDS = {
    temp: { label: "Temp", title: "Air temperature", prop: "t", unit: "temp", ramp: [[-40, "#4b1d8f"], [-25, "#3b3bb5"], [-12, "#1f66d1"], [0, "#1c8fd6"], [6, "#13a38f"], [12, "#2f9e44"], [18, "#8da30c"], [24, "#d9a400"], [30, "#e8590c"], [36, "#d6293e"], [44, "#8c1a5b"]] },
    wind: { label: "Wind", title: "Wind speed and direction (barbs point to where the wind comes from)", prop: "ws", unit: "wind", barb: true, ramp: [[0, "#5d6b78"], [3, "#2b8ac9"], [8, "#2f9e44"], [14, "#c99700"], [20, "#e8590c"], [28, "#d6293e"], [36, "#8c1a5b"]] },
    gust: { label: "Gusts", title: "Wind gusts", prop: "wg", unit: "wind", barb: true, ramp: [[0, "#5d6b78"], [3, "#2b8ac9"], [8, "#2f9e44"], [14, "#c99700"], [20, "#e8590c"], [28, "#d6293e"], [36, "#8c1a5b"]] },
    pres: { label: "Pressure", title: "Sea-level pressure (airport reports: altimeter setting)", prop: "p", unit: "pres", ramp: [[960, "#8c1a5b"], [990, "#d6293e"], [1005, "#e8590c"], [1013, "#5d6b78"], [1022, "#1c8fd6"], [1035, "#3b3bb5"], [1050, "#4b1d8f"]] },
    hum: { label: "Humidity", title: "Relative humidity", prop: "rh", unit: null, ramp: [[0, "#a0522d"], [30, "#c99700"], [55, "#2f9e44"], [80, "#1c8fd6"], [100, "#3b3bb5"]] },
    vis: { label: "Visibility", title: "Visibility", prop: "vis", unit: "vis", ramp: [[0, "#8c1a5b"], [1, "#d6293e"], [3, "#e8590c"], [6, "#c99700"], [10, "#2f9e44"], [20, "#1c8fd6"]] },
  };
  const ORDER = ["temp", "wind", "gust", "pres", "hum", "vis"];
  // US visitors start on °F, mph, inHg and miles, everyone else on the metric set; a unit chosen on a forecast page (gfs.temp ...) or here wins
  const US = /^en-US/i.test(navigator.language || "");
  const DEFAULTS = US ? { temp: "f", wind: "mph", pres: "inhg", vis: "mi" } : { temp: "c", wind: "kmh", pres: "hpa", vis: "km" };
  const GFS_KEY = { temp: "temp", wind: "wind", pres: "press", vis: "vis" };

  /* ---------- small helpers ---------- */
  const num = (v) => { if (v === null || v === undefined || v === "" || v === "MM" || v === "-") return null; const x = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(x) ? x : null; };
  const ok = (v, lo, hi) => (v !== null && v >= lo && v <= hi ? v : null);
  const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
  const now = () => Date.now() / 1000;
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  const rh = (t, td) => (t === null || td === null ? null : ok(Math.round(100 * Math.exp((17.625 * td) / (243.04 + td) - (17.625 * t) / (243.04 + t))), 1, 100));
  /** "2026-12-01 18:50:00" in time zone tz -> seconds since 1970 */
  function zoned(str, tz) {
    const m = String(str || "").match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/); if (!m) return null;
    const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    if (!tz) return asUtc / 1000;
    let off = 0;
    try { const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date(asUtc)).find((x) => x.type === "timeZoneName"); const g = p && p.value.match(/GMT([+-]\d+)(?::(\d\d))?/); off = g ? (+g[1] + Math.sign(+g[1] || 1) * (+(g[2] || 0) / 60)) * 3600 : 0; } catch (e) {}
    return asUtc / 1000 - off;
  }
  const stampSec = (v) => { if (typeof v === "number") return v > 1e11 ? v / 1000 : v; const t = Date.parse(v); return Number.isFinite(t) ? t / 1000 : null; };
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const compass = (d) => COMPASS[Math.round(d / 22.5) % 16];

  function feature(src, id, name, lon, lat, p) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    const props = { id: src + ":" + id, src, name: name || id, k: hash(src + id) };
    for (const key of Object.keys(p)) if (p[key] !== null && p[key] !== undefined) props[key] = p[key];
    if (props.time && props.time > now() + 1800) delete props.time;   // a clock that runs ahead
    if (props.time && now() - props.time > MAX_AGE) return null;
    if (props.t === undefined && props.ws === undefined && props.p === undefined && props.rh === undefined && props.vis === undefined) return null;
    props.old = props.time && now() - props.time > 5400 ? 1 : 0;
    return { type: "Feature", geometry: { type: "Point", coordinates: [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4] }, properties: props };
  }
  // sensible limits so a broken sensor does not paint the map
  const clean = (o) => ({
    t: ok(r1(o.t), -90, 60), td: ok(r1(o.td), -95, 40), wd: o.wd !== null && o.wd !== undefined ? ok(Math.round(o.wd), 0, 360) : null, ws: ok(r1(o.ws), 0, 120), wg: ok(r1(o.wg), 0, 150),
    p: ok(r1(o.p), 850, 1090), rh: ok(o.rh === null || o.rh === undefined ? null : Math.round(o.rh), 1, 100), vis: ok(r1(o.vis), 0, 200), time: o.time || null,
  });

  /* ---------- the networks: each returns an array of GeoJSON point features ---------- */
  const NETS = {
    METAR: { name: "Airports (METAR)", credit: "METAR reports, NOAA Aviation Weather Center (public domain)", url: "https://aviationweather.gov/" },
    NDBC: { name: "Buoys (NDBC)", credit: "NOAA National Data Buoy Center (public domain)", url: "https://www.ndbc.noaa.gov/" },
    JMA: { name: "Japan (JMA)", credit: "Japan Meteorological Agency, AMeDAS (Public Data License 1.0)", url: "https://www.jma.go.jp/" },
    IMGW: { name: "Poland (IMGW)", credit: "IMGW-PIB, Poland", url: "https://danepubliczne.imgw.pl/" },
    TAWES: { name: "Austria (GeoSphere)", credit: "GeoSphere Austria (CC BY 4.0)", url: "https://data.hub.geosphere.at/" },
    SMN: { name: "Switzerland (MeteoSwiss)", credit: "Source: MeteoSwiss", url: "https://www.meteoswiss.admin.ch/" },
    SMHI: { name: "Sweden (SMHI)", credit: "SMHI open data (CC BY 4.0)", url: "https://www.smhi.se/" },
    KNMI: { name: "Netherlands (Buienradar)", credit: "Data: buienradar.nl", url: "https://www.buienradar.nl" },
    ECCC: { name: "Canada (ECCC)", credit: "Environment and Climate Change Canada", url: "https://weather.gc.ca/" },
  };
  const cache = {};   // static tables (station lists) kept for the page's life

  /** ICAO code -> a place name for the list (the airport's name, from the OurAirports file the Airports layer also uses); {} when the file is not there */
  async function airportNames(getJSON) {
    if (cache.apt) return cache.apt;
    try {
      const j = await getJSON("/data/static/airports.json"), I = {}; j.fields.forEach((n, i) => (I[n] = i));
      const m = {}; for (const r of j.rows) m[r[I.icao]] = String(r[I.name] || r[I.city] || "").replace(/\s+Airport$/i, "");
      return (cache.apt = m);
    } catch (e) { return {}; }
  }
  async function buoyNames(getJSON) {
    if (cache.buoy) return cache.buoy;
    try { const j = await getJSON("/data/static/buoy-stations.json"), m = {}; for (const r of j.s) m[r[2]] = r[3]; return (cache.buoy = m); } catch (e) { return {}; }
  }

  async function metar(base, getJSON) {
    const [j, names] = await Promise.all([getJSON(base + "metar"), airportNames(getJSON)]), f = {}; j.fields.forEach((n, i) => (f[n] = i));
    const out = [];
    for (const r of j.rows) {
      const wspd = num(r[f.wspd]), wdir = num(r[f.wdir]), gust = num(r[f.wgst]), vis = num(r[f.vis]);
      const t = num(r[f.t]), td = num(r[f.td]), obs = stampSec(r[f.obs]);
      const o = clean({ t, td, wd: wspd && wspd > 0 && wdir !== null && wdir > 0 ? wdir : null, ws: wspd === null ? null : wspd * KT, wg: gust === null ? null : gust * KT, p: num(r[f.alt]), rh: rh(t, td), vis: vis === null ? null : vis * 1.60934, time: obs });
      const raw = r[f.raw] ? String(r[f.raw]).slice(0, 220) : null;
      const x = feature("METAR", r[f.id], names[r[f.id]] || r[f.id], num(r[f.lon]), num(r[f.lat]), Object.assign(o, { wx: r[f.wx] || null, cat: r[f.cat] || null, raw, code: r[f.id] }));
      if (x) out.push(x);
    }
    return out;
  }

  async function ndbc(base, getJSON) {
    const [j, names] = await Promise.all([getJSON(base + "stations/buoys"), buoyNames(getJSON)]), f = {}; j.fields.forEach((n, i) => (f[n] = i));
    const out = [];
    for (const r of j.rows) {
      const o = clean({ t: num(r[f.t]), td: num(r[f.td]), wd: num(r[f.wspd]) > 0 ? num(r[f.wdir]) : null, ws: num(r[f.wspd]), wg: num(r[f.wgst]), p: num(r[f.p]), rh: rh(num(r[f.t]), num(r[f.td])), vis: num(r[f.vis]), time: num(r[f.obs]) });
      const x = feature("NDBC", r[f.id], names[r[f.id]] && !/^Station /.test(names[r[f.id]]) ? names[r[f.id]] + " (buoy " + r[f.id] + ")" : "Buoy " + r[f.id], num(r[f.lon]), num(r[f.lat]), Object.assign(o, { wt: ok(num(r[f.wt]), -5, 45), wh: ok(num(r[f.wh]), 0, 40), code: r[f.id] }));
      if (x) out.push(x);
    }
    return out;
  }

  async function jma(base, getJSON) {
    const text = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.text(); };
    const latest = (await text("https://www.jma.go.jp/bosai/amedas/data/latest_time.txt")).trim();
    const stamp = latest.replace(/[-:T]/g, "").slice(0, 14), time = Date.parse(latest) / 1000;
    const [data, table] = await Promise.all([getJSON("https://www.jma.go.jp/bosai/amedas/data/map/" + stamp + ".json"), cache.jma || getJSON("https://www.jma.go.jp/bosai/amedas/const/amedastable.json")]);
    cache.jma = table;
    const v = (e) => (e && e[1] === 0 ? num(e[0]) : null);
    const out = [];
    for (const id of Object.keys(data)) {
      const d = data[id], s = table[id]; if (!s) continue;
      const dir = v(d.windDirection), ws = v(d.wind), vis = v(d.visibility);
      const o = clean({ t: v(d.temp), wd: dir ? dir * 22.5 : null, ws, p: v(d.normalPressure), rh: v(d.humidity), vis: vis === null ? null : vis / 1000, time });
      const x = feature("JMA", id, s.enName || s.kjName, s.lon[0] + s.lon[1] / 60, s.lat[0] + s.lat[1] / 60, o);
      if (x) out.push(x);
    }
    return out;
  }

  async function imgw(base, getJSON) {
    const list = await getJSON("https://danepubliczne.imgw.pl/api/data/meteo"), out = [];
    for (const s of list) {
      const w = num(s.wiatr_srednia_predkosc), t = num(s.temperatura_powietrza);
      if (t === null && w === null) continue;
      const times = [s.temperatura_powietrza_data, s.wiatr_srednia_predkosc_data, s.wilgotnosc_wzgledna_data].filter(Boolean).map((x) => zoned(x, null));
      const o = clean({ t, wd: w ? num(s.wiatr_kierunek) : null, ws: w, wg: num(s.wiatr_poryw_10min), rh: num(s.wilgotnosc_wzgledna), time: times.length ? Math.max(...times) : null });
      const x = feature("IMGW", s.kod_stacji, s.nazwa_stacji.replace(/\b(\p{L})(\p{L}*)/gu, (m, a, b) => a + b.toLowerCase()), num(s.lon), num(s.lat), o);
      if (x) out.push(x);
    }
    return out;
  }

  async function tawes(base, getJSON) {
    const meta = cache.tawes || (cache.tawes = (await getJSON("https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min/metadata")).stations.filter((s) => s.is_active));
    const q = ["TL", "FFAM", "FFX", "DD", "RF", "PRED"].map((p) => "parameters=" + p).join("&") + "&station_ids=" + meta.map((s) => s.id).join(",");
    const j = await getJSON("https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min?" + q);
    const byId = {}; meta.forEach((s) => (byId[s.id] = s));
    const out = [];
    for (const f of j.features) {
      const s = byId[f.properties.station], P = f.properties.parameters; if (!s) continue;
      const last = (k) => { const d = P[k] && P[k].data; if (!d) return [null, null]; for (let i = d.length - 1; i >= 0; i--) if (d[i] !== null) return [d[i], j.timestamps[i]]; return [null, null]; };
      const [t, tt] = last("TL"), [ws] = last("FFAM"), [wg] = last("FFX"), [wd] = last("DD"), [h] = last("RF"), [p] = last("PRED");
      const o = clean({ t, wd: ws ? wd : null, ws, wg, rh: h, p: s.altitude > 800 ? null : p, time: tt ? stampSec(tt) : null });
      const x = feature("TAWES", s.id, s.name.replace(/\b(\p{L})(\p{L}*)/gu, (m, a, b) => a + b.toLowerCase()), s.lon, s.lat, o);
      if (x) out.push(x);
    }
    return out;
  }

  async function smn(base, getJSON) {
    const get = async (u, enc) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return new TextDecoder(enc || "utf-8").decode(await r.arrayBuffer()); };
    const [csv, names] = await Promise.all([get("https://data.geo.admin.ch/ch.meteoschweiz.messwerte-aktuell/VQHA80.csv"), cache.smn ? Promise.resolve(null) : get("https://data.geo.admin.ch/ch.meteoschweiz.messnetz-automatisch/ch.meteoschweiz.messnetz-automatisch_en.csv", "windows-1252")]);
    if (names) {
      cache.smn = {};
      names.split(/\r?\n/).slice(1).forEach((l) => { const c = l.split(";").map((x) => x.replace(/^"|"$/g, "")); if (c.length > 11 && c[1]) cache.smn[c[1]] = { name: c[0], lat: num(c[10]), lon: num(c[11]) }; });
    }
    const L = csv.split(/\r?\n/), H = L[0].split(";"), ix = (n) => H.indexOf(n), out = [];
    for (const line of L.slice(1)) {
      const c = line.split(";"); const s = cache.smn[c[0]]; if (!s || c.length < H.length) continue;
      const g = (n) => num(c[ix(n)]), ws = g("fu3010z0"), wg = g("fu3010z1"), d = c[1];
      const time = d && d.length === 12 ? Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10), +d.slice(10, 12)) / 1000 : null;
      const o = clean({ t: g("tre200s0"), td: g("tde200s0"), wd: ws ? g("dkl010z0") : null, ws: ws === null ? null : ws / 3.6, wg: wg === null ? null : wg / 3.6, p: g("pp0qffs0"), rh: g("ure200s0"), time });
      const x = feature("SMN", c[0], s.name, s.lon, s.lat, o);
      if (x) out.push(x);
    }
    return out;
  }

  async function smhi(base, getJSON) {
    const P = { t: 1, wd: 3, ws: 4, rh: 6, p: 9, vis: 12, wg: 21 };
    const res = await Promise.all(Object.entries(P).map(([k, id]) => getJSON("https://opendata-download-metobs.smhi.se/api/version/latest/parameter/" + id + "/station-set/all/period/latest-hour/data.json").then((j) => [k, j]).catch(() => [k, null])));
    const by = {};
    for (const [k, j] of res) {
      if (!j) continue;
      for (const s of j.station || []) {
        const v = s.value && s.value[0]; if (!v || v.value === null || v.quality === "R") continue;
        const e = by[s.key] || (by[s.key] = { name: s.name, lat: s.latitude, lon: s.longitude, v: {}, time: 0 });
        e.v[k] = num(v.value); e.time = Math.max(e.time, v.date / 1000);
      }
    }
    const out = [];
    for (const [key, e] of Object.entries(by)) {
      const v = e.v;
      const o = clean({ t: v.t, wd: v.ws ? v.wd : null, ws: v.ws, wg: v.wg, p: v.p, rh: v.rh, vis: v.vis === undefined ? null : v.vis / 1000, time: e.time });
      const x = feature("SMHI", key, e.name, e.lon, e.lat, o);
      if (x) out.push(x);
    }
    return out;
  }

  async function knmi(base, getJSON) {
    const j = await getJSON("https://data.buienradar.nl/2.0/feed/json"), out = [];
    for (const s of j.actual.stationmeasurements || []) {
      const vis = num(s.visibility), ws = num(s.windspeed);
      const o = clean({ t: num(s.temperature), wd: ws ? num(s.winddirectiondegrees) : null, ws, wg: num(s.windgusts), p: num(s.airpressure), rh: num(s.humidity), vis: vis === null ? null : vis / 1000, time: zoned(s.timestamp, "Europe/Amsterdam") });
      const x = feature("KNMI", s.stationid, String(s.stationname).replace(/^Meetstation\s+/, ""), s.lon, s.lat, o);
      if (x) out.push(x);
    }
    return out;
  }

  async function eccc(base, getJSON) {
    const since = new Date(Date.now() - 7 * 60000).toISOString().slice(0, 19) + "Z";
    const props = "stn_nam-value,air_temp,dwpt_temp,avg_wnd_spd_10m_pst10mts,avg_wnd_dir_10m_pst10mts,max_wnd_gst_spd_10m_pst10mts,rel_hum,mslp,vis,date_tm-value";
    const j = await getJSON("https://api.weather.gc.ca/collections/swob-realtime/items?f=json&limit=4000&datetime=" + since + "/..&properties=" + props);
    const best = {};
    for (const f of j.features) { const n = f.properties["stn_nam-value"], t = f.properties["date_tm-value"]; if (n && (!best[n] || best[n].properties["date_tm-value"] < t)) best[n] = f; }
    const out = [];
    for (const f of Object.values(best)) {
      const p = f.properties, ws = num(p.avg_wnd_spd_10m_pst10mts), wg = num(p.max_wnd_gst_spd_10m_pst10mts), vis = num(p.vis);
      const o = clean({ t: num(p.air_temp), td: num(p.dwpt_temp), wd: ws ? num(p.avg_wnd_dir_10m_pst10mts) : null, ws: ws === null ? null : ws / 3.6, wg: wg === null ? null : wg / 3.6, p: num(p.mslp), rh: num(p.rel_hum), vis, time: stampSec(p["date_tm-value"]) });
      const x = feature("ECCC", p["stn_nam-value"], String(p["stn_nam-value"]).replace(/\s*\(AUT\)\s*$/, "").replace(/\b(\p{L})(\p{L}*)/gu, (m, a, b) => a + b.toLowerCase()), f.geometry.coordinates[0], f.geometry.coordinates[1], o);
      if (x) out.push(x);
    }
    return out;
  }

  const LOADERS = { JMA: jma, IMGW: imgw, TAWES: tawes, SMN: smn, SMHI: smhi, KNMI: knmi, ECCC: eccc, METAR: metar, NDBC: ndbc };

  /** national networks first; an airport or buoy within about 1.5 km of one of their stations gives way to it */
  function merge(data) {
    const grid = new Map(), out = [], cell = 0.02;
    const key = (lon, lat) => Math.round(lon / cell) + "," + Math.round(lat / cell);
    const near = (lon, lat) => {
      const cx = Math.round(lon / cell), cy = Math.round(lat / cell), c = Math.cos(lat * Math.PI / 180);
      for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) { const l = grid.get(x + "," + y); if (l) for (const p of l) { const dx = (p[0] - lon) * c, dy = p[1] - lat; if (dx * dx + dy * dy < 0.0002) return true; } }
      return false;
    };
    for (const src of ["JMA", "IMGW", "TAWES", "SMN", "SMHI", "KNMI", "ECCC", "METAR", "NDBC"]) {
      const list = data[src]; if (!list) continue;
      const add = [];
      for (const f of list) {
        const [lon, lat] = f.geometry.coordinates;
        if ((src === "METAR" || src === "NDBC") && near(lon, lat)) continue;
        out.push(f); add.push([lon, lat]);
      }
      add.forEach((p) => { const k = key(p[0], p[1]); (grid.get(k) || grid.set(k, []).get(k)).push(p); });
    }
    return out;
  }

  /* ---------- wind barbs: signed-distance images (so the barb takes the color of the speed), one per 5 knots up to 100 ---------- */
  const INF = 1e20;
  function edt1d(grid, offset, stride, length, f, v, z) {
    v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[offset];
    for (let q = 1, k = 0, s = 0; q < length; q++) {
      f[q] = grid[offset + q * stride]; const q2 = q * q;
      do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, k = 0; q < length; q++) { while (z[k + 1] < q) k++; const r = v[k], qr = q - r; grid[offset + q * stride] = f[r] + qr * qr; }
  }
  function sdfFromAlpha(alpha, w, h, radius, cutoff) {
    const n = w * h, m = Math.max(w, h), outer = new Float64Array(n), inner = new Float64Array(n), f = new Float64Array(m), v = new Uint16Array(m), z = new Float64Array(m + 1);
    for (let i = 0; i < n; i++) { const a = alpha[i] / 255; if (a === 1) { outer[i] = 0; inner[i] = INF; } else if (a === 0) { outer[i] = INF; inner[i] = 0; } else { const d = 0.5 - a; outer[i] = d > 0 ? d * d : 0; inner[i] = d < 0 ? d * d : 0; } }
    for (const g of [outer, inner]) { for (let x = 0; x < w; x++) edt1d(g, x, w, h, f, v, z); for (let y = 0; y < h; y++) edt1d(g, y * w, 1, w, f, v, z); }
    const data = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const d = Math.sqrt(outer[i]) - Math.sqrt(inner[i]); const a = Math.max(0, Math.min(255, Math.round(255 - 255 * (d / radius + cutoff)))); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255; data[i * 4 + 3] = a; }
    return data;
  }
  // The barb image: the staff starts at (BX, BY) and points up; its feathers are on the right (the image is anchored there, see the layer: bottom-left + offset),
  // so the collision box is the barb itself, not a square around it.
  const BW = 64, BH = 88, BX = 22, BY = 68;
  function barbImage(bucket) {
    const c = document.createElement("canvas"); c.width = BW; c.height = BH;
    const g = c.getContext("2d"); g.fillStyle = g.strokeStyle = "#000"; g.lineWidth = 6; g.lineCap = "round"; g.lineJoin = "round";
    if (bucket === 0) { g.beginPath(); g.arc(BX, BY, 13, 0, Math.PI * 2); g.stroke(); }
    else {
      const top = BY - 56; g.beginPath(); g.moveTo(BX, BY); g.lineTo(BX, top); g.stroke();
      let n = bucket * 5; const pen = Math.floor(n / 50); n %= 50; const full = Math.floor(n / 10), half = n % 10 >= 5 ? 1 : 0;
      let y = top; const step = 12;
      for (let i = 0; i < pen; i++) { g.beginPath(); g.moveTo(BX, y); g.lineTo(BX + 26, y - 4); g.lineTo(BX, y + step - 2); g.closePath(); g.fill(); y += step + 1; }
      if (pen) y += 2;
      if (bucket === 1) y += step;   // a lone half barb sits one step in from the tip so it is not read as a full one
      for (let i = 0; i < full; i++) { g.beginPath(); g.moveTo(BX, y); g.lineTo(BX + 26, y - 9); g.stroke(); y += step; }
      if (half) { g.beginPath(); g.moveTo(BX, y); g.lineTo(BX + 13, y - 4.5); g.stroke(); }
    }
    const px = g.getImageData(0, 0, BW, BH).data, alpha = new Uint8Array(BW * BH);
    for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3];
    return { width: BW, height: BH, data: sdfFromAlpha(alpha, BW, BH, 8, 0.25) };
  }
  function ensureBarbs(map) { for (let b = 0; b <= 20; b++) if (!map.hasImage("stbarb-" + b)) map.addImage("stbarb-" + b, barbImage(b), { sdf: true, pixelRatio: 2 }); }

  /* ---------- style expressions ---------- */
  const rampExpr = (prop, ramp) => ["interpolate", ["linear"], ["get", prop]].concat(...ramp.map((r) => [r[0], r[1]]));
  function labelExpr(field, units) {
    const f = FIELDS[field], v = ["get", f.prop];
    if (field === "temp") return ["to-string", ["round", units.temp === "f" ? ["+", ["*", v, 1.8], 32] : v]];
    if (field === "wind" || field === "gust") return ["to-string", ["round", ["*", v, SPEED_K[units.wind]]]];
    if (field === "pres") return units.pres === "inhg" ? ["number-format", ["*", v, 0.02953], { "min-fraction-digits": 2, "max-fraction-digits": 2 }] : ["to-string", ["round", v]];
    if (field === "hum") return ["concat", ["to-string", ["round", v]], "%"];
    const d = units.vis === "mi" ? ["*", v, 0.621371] : v;
    return ["case", ["<", d, 10], ["number-format", d, { "min-fraction-digits": 1, "max-fraction-digits": 1 }], ["to-string", ["round", d]]];
  }

  /* ---------- values, colors, the legend ---------- */
  const T_ = (c, u) => (u === "f" ? c * 1.8 + 32 : c);
  /** a value of the field in the unit the user chose, as the plain number the legend and the list show */
  function conv(field, v, units) {
    if (field === "temp") return String(Math.round(T_(v, units.temp)));
    if (field === "wind" || field === "gust") return String(Math.round(v * SPEED_K[units.wind]));
    if (field === "pres") return units.pres === "inhg" ? (v * 0.02953).toFixed(2) : String(Math.round(v));
    if (field === "hum") return String(Math.round(v));
    const d = units.vis === "mi" ? v * 0.621371 : v; return d < 10 ? d.toFixed(1) : String(Math.round(d));
  }
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  /** the ramp color at a value, as "#rrggbb" plus a white text color when it is dark (for the badge of a list row) */
  function rampAt(ramp, v) {
    let k = 0; while (k < ramp.length - 2 && v > ramp[k + 1][0]) k++;
    const a = ramp[k], b = ramp[k + 1], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0] || 1))), ca = hex(a[1]), cb = hex(b[1]);
    const c = ca.map((x, i) => Math.round(x + (cb[i] - x) * t));
    return "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("") + (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 140 ? ";color:#fff" : "");
  }
  function legendSpec(field, units) {
    const f = FIELDS[field], r = f.ramp, lo = r[0][0], hi = r[r.length - 1][0], fam = f.unit;
    const unit = fam ? UNITS[fam].find((u) => u[0] === units[fam])[1] : "";
    return { lo: conv(field, lo, units), hi: conv(field, hi, units) + (field === "hum" ? "%" : ""), unit,
      grad: "linear-gradient(90deg," + r.map((x) => x[1] + " " + ((x[0] - lo) / (hi - lo) * 100).toFixed(1) + "%").join(",") + ")" };
  }

  /* ---------- the panel ---------- */
  function ago(sec) { if (!sec) return ""; const m = Math.round((now() - sec) / 60); if (m < 1) return "just now"; if (m < 90) return m + " min ago"; return Math.round(m / 60) + " h ago"; }
  /** one station as the panel's key / value detail */
  function detailOf(p, units) {
    const f = fmt(units), rows = [];
    if (p.t !== undefined) rows.push(["Temperature", f.T(p.t)]);
    if (p.td !== undefined) rows.push(["Dew point", f.T(p.td)]);
    if (p.ws !== undefined) rows.push(["Wind", (p.wd !== undefined ? compass(p.wd) + " " + p.wd + "° · " : "") + f.S(p.ws)]);
    if (p.wg !== undefined) rows.push(["Gusts", f.S(p.wg)]);
    if (p.p !== undefined) rows.push(["Pressure", f.P(p.p)]);
    if (p.rh !== undefined) rows.push(["Humidity", p.rh + "%"]);
    if (p.vis !== undefined) rows.push(["Visibility", f.V(p.vis)]);
    if (p.wt !== undefined) rows.push(["Water", f.T(p.wt)]);
    if (p.wh !== undefined) rows.push(["Waves", Math.round(p.wh * 10) / 10 + " m"]);
    if (p.wx) rows.push(["Weather", p.wx]);
    if (p.cat) rows.push(["Category", p.cat]);
    if (p.code) rows.push(["Station code", p.code]);
    if (p.raw) rows.push(["METAR", p.raw]);
    const n = NETS[p.src];
    rows.push(["Source", n.credit]);
    return { title: head(p.name), sub: (p.code ? p.code + " · " : "") + n.name + (p.time ? " · " + ago(p.time) + " · " + new Date(p.time * 1000).toISOString().slice(11, 16) + " UTC" : ""), rows, link: { href: n.url, label: n.name } };
  }
  function fmt(units) {
    const T = (t) => (units.temp === "f" ? Math.round(t * 1.8 + 32) + " °F" : Math.round(t * 10) / 10 + " °C");
    const S = (ms) => { const u = units.wind; const v = ms * SPEED_K[u]; return (v < 10 && u !== "kmh" ? Math.round(v * 10) / 10 : Math.round(v)) + " " + UNITS.wind.find((x) => x[0] === u)[1]; };
    const P = (p) => (units.pres === "inhg" ? (p * 0.02953).toFixed(2) + " inHg" : Math.round(p * 10) / 10 + " hPa");
    const V = (km) => (units.vis === "mi" ? Math.round(km * 0.621371 * 10) / 10 + " mi" : Math.round(km * 10) / 10 + " km");
    return { T, S, P, V };
  }
  /** the points nearest to the center of the view (pts: { lon, lat }), at most cap: { all: how many are in view, list: [{ i, d }] } */
  function nearView(map, pts, cap) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth(), wide = e - w >= 360 || map.getZoom() < 1.5, out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.lat < so || p.lat > n) continue;
      if (!wide) { const dx = (((p.lon - w) % 360) + 360) % 360; if (dx > ((e - w) % 360 || 360)) continue; }
      const dx = (((p.lon - c.lng + 540) % 360) - 180) * Math.cos(c.lat * Math.PI / 180), dy = p.lat - c.lat;
      out.push({ i, d: dx * dx + dy * dy });
    }
    out.sort((a, b) => a.d - b.d);
    return { all: out.length, list: out.slice(0, cap) };
  }
  /** a name short enough for the panel's heading (it holds two lines): cut at a comma or a space, the full name goes into the body */
  const head = (name, n) => { name = String(name); n = n || 36; return name.length <= n ? name : name.slice(0, n).replace(/[,\s][^,\s]*$/, "") + "…"; };
  const CAP = 100;

  /* ---------- the layer ---------- */
  const GEO = () => ({ type: "FeatureCollection", features: [] });
  const LAYERS = ["st-dot", "st-barb", "st-label"];

  Earthdar.register({
    id: "stations", cat: "weather", label: "Stations", title: "Live Weather Stations Worldwide", kind: "points",
    help: "Live observations from thousands of weather stations: airports, buoys and national networks",
    on(ctx) {
      const map = ctx.map, s = ctx.state, store = ctx.store, base = store.get("stations.base", "/api/");
      s.data = {}; s.counts = {}; s.pts = [];
      const pick = (k, d) => store.get("st." + k, d);
      s.field = FIELDS[ctx.params.field] ? ctx.params.field : FIELDS[pick("field", "temp")] ? pick("field", "temp") : "temp";
      s.units = {}; Object.keys(DEFAULTS).forEach((u) => { const v = pick("u." + u, store.get("gfs." + GFS_KEY[u], DEFAULTS[u])); s.units[u] = UNITS[u].some((x) => x[0] === v) ? v : DEFAULTS[u]; });

      // source and layers, once
      if (!map.getSource("stations")) {
        ensureBarbs(map);
        map.addSource("stations", { type: "geojson", data: GEO() });
        map.addLayer({ id: "st-dot", type: "circle", source: "stations", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.1, 4, 2, 8, 4, 12, 6], "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 3, 0, 6, 0.75], "circle-pitch-alignment": "map" } });
        map.addLayer({ id: "st-label", type: "symbol", source: "stations", minzoom: 2, layout: { "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 6, 12, 10, 14], "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.7, "text-justify": "auto", "text-padding": 2, "symbol-sort-key": ["get", "k"] }, paint: { "text-halo-color": "#fff", "text-halo-width": 1.8 } });
        // above the numbers, so a barb is placed first and a number moves to the side of it
        map.addLayer({ id: "st-barb", type: "symbol", source: "stations", layout: { "icon-anchor": "bottom-left", "icon-offset": [-BX / 2, (BH - BY) / 2], "icon-rotation-alignment": "map", "icon-pitch-alignment": "map", "icon-size": ["interpolate", ["linear"], ["zoom"], 2, 0.55, 5, 0.85, 8, 1.1, 11, 1.3], "icon-allow-overlap": false, "icon-padding": 0, "symbol-sort-key": ["get", "k"] }, paint: { "icon-halo-color": "#fff", "icon-halo-width": 1.5 } });
      }
      const show = (on) => LAYERS.forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); });
      show(true);

      function paint() {
        const f = FIELDS[s.field], col = rampExpr(f.prop, f.ramp), has = ["has", f.prop], fade = ["case", ["==", ["get", "old"], 1], 0.6, 1];
        map.setFilter("st-dot", has); map.setPaintProperty("st-dot", "circle-color", col); map.setPaintProperty("st-dot", "circle-opacity", fade);
        map.setFilter("st-label", has); map.setLayoutProperty("st-label", "text-field", labelExpr(s.field, s.units)); map.setPaintProperty("st-label", "text-color", col); map.setPaintProperty("st-label", "text-opacity", fade);
        // wind and gusts: a barb per station, colored by speed; the number sits beside it
        const barb = !!f.barb;
        map.setFilter("st-barb", barb ? ["all", has, ["has", "wd"]] : ["has", "nobarb"]);
        if (barb) {
          map.setLayoutProperty("st-barb", "icon-image", ["concat", "stbarb-", ["to-string", ["min", 20, ["round", ["/", ["*", ["get", f.prop], 1 / KT], 5]]]]]);
          map.setLayoutProperty("st-barb", "icon-rotate", ["get", "wd"]);
          map.setPaintProperty("st-barb", "icon-color", col); map.setPaintProperty("st-barb", "icon-opacity", fade);
        }
        map.setLayoutProperty("st-label", "text-radial-offset", barb ? 0.9 : 0.7);
      }

      // the bar: the field tabs and the count; the legend: the field's colors and its unit button
      const setLegend = () => { const sp = legendSpec(s.field, s.units), fam = FIELDS[s.field].unit; s.legend.update(Object.assign(sp, { onUnit: fam ? () => { const l = UNITS[fam], i = l.findIndex((u) => u[0] === s.units[fam]); s.units[fam] = l[(i + 1) % l.length][0]; store.set("st.u." + fam, s.units[fam]); store.set("gfs." + GFS_KEY[fam], s.units[fam]); paint(); setLegend(); push(true); } : null })); };
      s.legend = ctx.legend(legendSpec(s.field, s.units));
      s.fil = ctx.filters([{ key: "field", label: "Measurement", value: s.field, options: ORDER.map((k) => [k, FIELDS[k].label]),
        onChange: (v) => { s.field = v; store.set("st.field", v); paint(); setLegend(); s.cur = null; push(true); } }], { readout: true });
      s.fil.readout("loading…");
      setLegend(); paint();

      // the list: the stations nearest to the center of the view that report the chosen field; a row or a dot opens the readings
      let sig = "", timer = 0;
      const sorts = [["Nearest", (a, b) => a.d - b.d], ["Highest", (a, b) => b.v - a.v]];
      function push(force) {
        timer = 0; if (!s.pts.length) return;
        const f = FIELDS[s.field], prop = f.prop;
        if (!s.cur) s.cur = s.pts.filter((p) => p.f.properties[prop] !== undefined);
        const v = nearView(map, s.cur, CAP), key = v.list.map((x) => s.cur[x.i].f.properties.id).join(",") + "|" + s.field + JSON.stringify(s.units);
        if (key === sig && !force) return; sig = key;
        const items = v.list.map((x, n) => {
          const p = s.cur[x.i].f.properties, val = p[prop];
          return { id: p.id, lngLat: s.cur[x.i].f.geometry.coordinates, d: n, v: val, badge: conv(s.field, val, s.units), badgeColor: rampAt(f.ramp, val), title: p.name, sub: (p.code ? p.code + " · " : "") + NETS[p.src].name + (p.time ? " · " + ago(p.time) : ""), detail: detailOf(p, s.units) };
        });
        s.listed = new Set(items.map((x) => x.id));
        ctx.setItems(items, { noun: v.all > CAP ? "stations near center" : "stations in view", empty: "No stations in view", sorts });
      }
      const later = () => { if (!timer) timer = setTimeout(push, 250); };
      map.on("moveend", later);

      // data
      let loadedAt = 0, rt = null;
      function render() {
        rt = null;
        const feats = merge(s.data), src = map.getSource("stations"); if (!src || !ctx.isOn()) return;
        src.setData({ type: "FeatureCollection", features: feats });
        s.pts = feats.map((f) => ({ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], f })); s.cur = null;
        const per = {}; feats.forEach((f) => (per[f.properties.src] = (per[f.properties.src] || 0) + 1));
        s.fil.readout("<b>" + feats.length.toLocaleString("en-US") + "</b>&nbsp;stations", Object.keys(per).sort((a, b) => per[b] - per[a]).map((k) => NETS[k].name + " " + per[k].toLocaleString("en-US")).join(" · "));
        push(true);
      }
      const schedule = () => { if (!rt) rt = setTimeout(render, 150); };
      async function loadAll() {
        loadedAt = Date.now();
        let failed = 0, total = Object.keys(LOADERS).length;
        await Promise.all(Object.keys(LOADERS).map((k) => LOADERS[k](base, ctx.getJSON).then((list) => { if (!ctx.isOn()) return; s.data[k] = list; schedule(); }).catch((e) => { failed++; console.warn("stations:", k, e && e.message); })));
        if (!ctx.isOn()) return;
        ctx.notice(failed === total ? "Station data unavailable" : "");
      }
      loadAll();
      s.refresh = setInterval(() => { if (!document.hidden) loadAll(); }, REFRESH);
      s.vis = () => { if (!document.hidden && Date.now() - loadedAt > REFRESH) loadAll(); };
      document.addEventListener("visibilitychange", s.vis);

      // clicks
      const click = (e) => {
        const f = e.features && e.features[0]; if (!f) return;
        const p = f.properties;
        if (s.listed && s.listed.has(p.id)) ctx.openItem(p.id);
        else ctx.detail(Object.assign({ lngLat: f.geometry.coordinates.slice() }, detailOf(p, s.units)));
      };
      s.un = LAYERS.map((id) => ctx.pointer(id, click)); s.un.push(() => { map.off("moveend", later); clearTimeout(timer); clearTimeout(rt); });
    },
    off(ctx) {
      const s = ctx.state, map = ctx.map;
      clearInterval(s.refresh); document.removeEventListener("visibilitychange", s.vis);
      (s.un || []).forEach((u) => u());
      if (s.legend) s.legend.remove(); if (s.fil) s.fil.remove();
      ["st-dot", "st-barb", "st-label"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
    },
  });
})();
