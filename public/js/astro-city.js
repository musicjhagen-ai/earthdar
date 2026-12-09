/* Earthdar sky-clock city pages: /sunrise-sunset/<city>, /sky-tonight/<city>, /fishing-times/<city> and their hubs. Nothing is fetched: every number is worked
   out here with astronomy-engine (window.Astronomy, the pinned copy the page loads) for the place in #ac-place, in the place's own time zone (Intl).
   Markup: src/astro-pages.js. A hub tile: <a class="tile" data-lat data-lon data-tz data-h12>, its .tag gets today's number. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const DAY = 864e5, MIN = 60000;
  const fm = {};
  const parts = (tz, ms) => {
    const f = fm[tz] || (fm[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    const o = {}; f.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = +p.value; });
    o.hour %= 24; return o;
  };
  const offset = (tz, ms) => { const o = parts(tz, ms); return Math.round((Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000) / MIN); };
  const midnight = (tz, y, m, d) => { let t = Date.UTC(y, m - 1, d); for (let i = 0; i < 2; i++) t = Date.UTC(y, m - 1, d) - offset(tz, t) * MIN; return t; };
  const pad = (n) => String(n).padStart(2, "0");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const dur = (m) => { const h = Math.floor(m / 60), r = Math.round(m - h * 60); return r === 60 ? h + 1 + " h 0 min" : h + " h " + r + " min"; };

  function make(P) {
    const A = window.Astronomy, o = new A.Observer(P.lat, P.lon, P.elev || 0);
    const clock = (ms) => {
      if (ms == null) return "none";
      const q = parts(P.tz, Math.round(ms / MIN) * MIN);
      return P.h12 ? ((q.hour % 12) || 12) + ":" + pad(q.minute) + " " + (q.hour < 12 ? "AM" : "PM") : pad(q.hour) + ":" + pad(q.minute);
    };
    const span = (a, b) => (a == null || b == null ? "none" : clock(a) + " – " + clock(b));
    const dateOf = (t0) => { const d = new Date(t0 + DAY / 2), q = parts(P.tz, d.getTime()); return WD[new Date(Date.UTC(q.year, q.month - 1, q.day)).getUTCDay()] + " " + MON[q.month - 1] + " " + q.day; };
    const T = (x) => (x ? x.date.getTime() : null);
    const inDay = (ms, t0) => (ms != null && ms >= t0 && ms < t0 + DAY ? ms : null);
    const riseSet = (body, dir, from, t0) => inDay(T(A.SearchRiseSet(body, o, dir, new Date(from), 1)), t0);
    const alt = (body, dir, from, deg, until) => { const t = T(A.SearchAltitude(body, o, dir, new Date(from), 1, deg)); return t != null && t < until ? t : null; };
    const transit = (body, ha, from) => T(A.SearchHourAngle(body, o, ha, new Date(from)).time);
    const phaseName = (deg) => (deg < 6 || deg > 354 ? "New moon" : deg < 84 ? "Waxing crescent" : deg < 96 ? "First quarter" : deg < 174 ? "Waxing gibbous" : deg < 186 ? "Full moon" : deg < 264 ? "Waning gibbous" : deg < 276 ? "Last quarter" : "Waning crescent");
    const moonText = (ms) => { const d = A.MoonPhase(new Date(ms)), f = A.Illumination("Moon", new Date(ms)).phase_fraction; return phaseName(d) + ", " + Math.round(f * 100) + "% lit"; };
    const dayStart = (ymd) => { const [y, m, d] = ymd.split("-").map(Number); return midnight(P.tz, y, m, d); };

    function sunDay(t0) {
      const rise = riseSet("Sun", +1, t0, t0), set = riseSet("Sun", -1, t0, t0), noon = transit("Sun", 0, t0);
      let len;
      if (rise != null && set != null) len = set > rise ? (set - rise) / MIN : 1440 - (rise - set) / MIN;
      else { const e = A.Equator("Sun", new Date(noon), o, true, true); len = A.Horizon(new Date(noon), o, e.ra, e.dec, "normal").altitude > 0 ? 1440 : 0; }
      return { rise, set, noon, len };
    }
    function sunExtra(t0, s) {
      const e = t0 + DAY, n = s.noon;
      const am = (deg) => alt("Sun", +1, t0, deg, n), pm = (deg) => alt("Sun", -1, n, deg, e);
      return { goldAm: [am(-4), am(6)], goldPm: [pm(6), pm(-4)], blueAm: [am(-6), am(-4)], bluePm: [pm(-4), pm(-6)], civil: [am(-6), pm(-6)], naut: [am(-12), pm(-12)], astro: [am(-18), pm(-18)] };
    }
    const twi = (x) => (x[0] == null && x[1] == null ? "none" : "dawn " + clock(x[0]) + ", dusk " + clock(x[1]));
    const signed = (m) => { const s = Math.round(Math.abs(m) * 60), mm = Math.floor(s / 60), ss = s % 60; return (m < 0 ? "−" : "+") + (mm ? mm + " min " : "") + ss + " s"; };
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };

    /* ---------- sunrise and sunset ---------- */
    function paintSun(t0) {
      const s = sunDay(t0), y = sunDay(t0 - DAY), x = sunExtra(t0, s);
      set("ac-rise", s.rise != null ? clock(s.rise) : s.len >= 1440 ? "Sun stays up" : "No sunrise");
      set("ac-set", s.set != null ? clock(s.set) : s.len >= 1440 ? "Sun stays up" : "No sunset");
      set("ac-len", dur(s.len)); set("ac-noon", clock(s.noon)); set("ac-delta", signed(s.len - y.len));
      set("ac-gold-am", span(x.goldAm[0], x.goldAm[1])); set("ac-gold-pm", span(x.goldPm[0], x.goldPm[1]));
      set("ac-blue-am", span(x.blueAm[0], x.blueAm[1])); set("ac-blue-pm", span(x.bluePm[0], x.bluePm[1]));
      set("ac-civil", twi(x.civil)); set("ac-naut", twi(x.naut)); set("ac-astro", twi(x.astro));
      set("ac-mrise", clock(riseSet("Moon", +1, t0, t0))); set("ac-mset", clock(riseSet("Moon", -1, t0, t0))); set("ac-moon", moonText(t0 + DAY / 2));
      const rows = [];
      for (let i = 0; i < 7; i++) {
        const d0 = t0 + i * DAY + (offset(P.tz, t0) - offset(P.tz, t0 + i * DAY)) * MIN, q = sunDay(d0), g = sunExtra(d0, q);
        rows.push("<tr><th scope=\"row\">" + dateOf(d0) + "</th><td>" + clock(q.rise) + "</td><td>" + clock(q.set) + "</td><td>" + dur(q.len) + "</td><td>" + span(g.goldPm[0], g.goldPm[1]) + "</td></tr>");
      }
      $("ac-week").innerHTML = rows.join("");
    }

    /* ---------- the sky tonight ---------- */
    const PLANETS = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"];
    function night(t0) {
      const noon = transit("Sun", 0, t0), end = noon + DAY;
      const sset = alt("Sun", -1, noon, -0.833, end) ?? T(A.SearchRiseSet("Sun", o, -1, new Date(noon), 1));
      const dusk = alt("Sun", -1, noon, -18, end), dawn = dusk != null ? alt("Sun", +1, dusk, -18, end + DAY / 2) : null;
      const c0 = alt("Sun", -1, noon, -6, end), c1 = c0 != null ? alt("Sun", +1, c0, -6, end + DAY / 2) : null;
      const srise = sset != null ? T(A.SearchRiseSet("Sun", o, +1, new Date(sset), 1)) : null;
      return { noon, end, sset, dusk, dawn, c0, c1, srise };
    }
    function planetsTonight(N) {
      return PLANETS.map((b) => {
        const rise = T(A.SearchRiseSet(b, o, +1, new Date(N.noon), 1)), setT = T(A.SearchRiseSet(b, o, -1, new Date(N.noon), 1));
        let best = null;
        if (N.c0 != null && N.c1 != null) for (let t = N.c0; t <= N.c1; t += 10 * MIN) {
          const e = A.Equator(b, new Date(t), o, true, true), h = A.Horizon(new Date(t), o, e.ra, e.dec, "normal");
          if (!best || h.altitude > best.alt) best = { t, alt: h.altitude, az: h.azimuth, ra: e.ra, dec: e.dec };
        }
        const vis = best && best.alt >= 10;
        return { b, rise, set: setT, best, vis, mag: best ? A.Illumination(b, new Date(best.t)).mag : null, con: best ? A.Constellation(best.ra, best.dec).name : "" };
      });
    }
    function paintSky(t0) {
      const N = night(t0);
      set("ac-set", clock(N.sset)); set("ac-rise", clock(N.srise));
      set("ac-dark", N.dusk != null ? clock(N.dusk) : "Never fully");
      set("ac-darkspan", N.dusk != null && N.dawn != null ? span(N.dusk, N.dawn) + " (" + dur((N.dawn - N.dusk) / MIN) + ")" : "No full darkness tonight");
      const mid = N.dusk != null && N.dawn != null ? (N.dusk + N.dawn) / 2 : N.noon + DAY / 2, f = A.Illumination("Moon", new Date(mid)).phase_fraction;
      set("ac-moonbig", Math.round(f * 100) + "% lit");
      set("ac-mrise", clock(T(A.SearchRiseSet("Moon", o, +1, new Date(N.noon), 1)))); set("ac-mset", clock(T(A.SearchRiseSet("Moon", o, -1, new Date(N.noon), 1))));
      $("ac-planets").innerHTML = planetsTonight(N).map((p) => "<tr><th scope=\"row\">" + p.b + "</th><td>" + (p.vis ? "Yes" : p.best ? "Too low" : "No") + "</td><td>" + (p.vis ? clock(p.best.t) : "") +
        "</td><td>" + (p.vis ? COMPASS[Math.round(p.best.az / 22.5) % 16] + ", " + Math.round(p.best.alt) + "° up, in " + p.con : "") + "</td><td>" + clock(p.rise) + "</td><td>" + clock(p.set) +
        "</td><td>" + (p.mag != null ? "mag " + p.mag.toFixed(1) : "") + "</td></tr>").join("");
    }

    /* ---------- solunar fishing times ---------- */
    function solunar(t0) {
      const e = t0 + DAY, over = inDay(transit("Moon", 0, t0), t0), under = inDay(transit("Moon", 12, t0), t0);
      const mr = riseSet("Moon", +1, t0, t0), ms = riseSet("Moon", -1, t0, t0), s = sunDay(t0);
      const major = [over, under].filter((x) => x != null).sort((a, b) => a - b).map((x) => [x - 60 * MIN, x + 60 * MIN]);
      const minor = [mr, ms].filter((x) => x != null).sort((a, b) => a - b).map((x) => [x - 30 * MIN, x + 30 * MIN]);
      const deg = A.MoonPhase(new Date(t0 + DAY / 2)), fromNF = Math.min(deg, Math.abs(deg - 180), 360 - deg) / 12.19;
      let r = fromNF <= 1 ? 4 : fromNF <= 3 ? 3 : fromNF <= 5 ? 2 : 1;
      const near = (x) => [s.rise, s.set].some((t) => t != null && x[0] - 60 * MIN < t && x[1] + 60 * MIN > t);
      if (r < 4 && major.concat(minor).some(near)) r++;
      return { major, minor, r, s, e };
    }
    const stars = (r) => "★★★★".slice(0, r) + "☆☆☆☆".slice(0, 4 - r);
    const WORD = ["", "Fair", "Good", "Very good", "Best"];
    const spans = (l) => (l.length ? l.map((x) => span(x[0], x[1])).join(", ") : "none");
    function paintFish(t0) {
      const S = solunar(t0);
      set("ac-rating", stars(S.r)); $("ac-rating").title = WORD[S.r];
      set("ac-major", S.major.length ? span(S.major[0][0], S.major[0][1]) : "none"); set("ac-minor", S.minor.length ? span(S.minor[0][0], S.minor[0][1]) : "none");
      set("ac-majors", spans(S.major)); set("ac-minors", spans(S.minor)); set("ac-rise", clock(S.s.rise)); set("ac-set", clock(S.s.set)); set("ac-moon", moonText(t0 + DAY / 2));
      const rows = [];
      for (let i = 0; i < 7; i++) {
        const d0 = t0 + i * DAY + (offset(P.tz, t0) - offset(P.tz, t0 + i * DAY)) * MIN, q = solunar(d0);
        rows.push("<tr><th scope=\"row\">" + dateOf(d0) + "</th><td title=\"" + WORD[q.r] + "\">" + stars(q.r) + "</td><td>" + spans(q.major) + "</td><td>" + spans(q.minor) + "</td></tr>");
      }
      $("ac-week").innerHTML = rows.join("");
    }
    return { sunDay, night, solunar, stars, clock, dayStart, paint: { sun: paintSun, sky: paintSky, fish: paintFish } };
  }

  function todayYmd(tz) { const q = parts(tz, Date.now()); return q.year + "-" + pad(q.month) + "-" + pad(q.day); }

  function city() {
    let P; try { P = JSON.parse($("ac-place").textContent); } catch (e) { return; }
    const C = make(P), input = $("ac-day"), title = $("ac-title"), today = todayYmd(P.tz);
    const word = { sun: "Today", sky: "Tonight", fish: "Today" }[P.kind];
    const run = () => {
      const v = input && input.value ? input.value : today;
      if (title) title.textContent = v === today ? word : C.clock && new Date(v + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
      try { C.paint[P.kind](C.dayStart(v)); } catch (e) { console.error(e); }
    };
    if (input) { input.value = today; input.addEventListener("change", run); }
    run();
  }

  function hub() {
    const box = document.querySelector(".ac-hub"); if (!box) return;
    const kind = box.dataset.kind, tiles = Array.prototype.slice.call(document.querySelectorAll("a.tile[data-lat]"));
    let i = 0;
    const step = () => {
      const stop = Date.now() + 30;
      for (; i < tiles.length && Date.now() < stop; i++) {
        const a = tiles[i], P = { lat: +a.dataset.lat, lon: +a.dataset.lon, tz: a.dataset.tz, h12: a.dataset.h12 === "1" }, C = make(P), t0 = C.dayStart(todayYmd(P.tz)), tag = a.querySelector(".tag");
        try {
          if (kind === "sun") { const s = C.sunDay(t0); tag.textContent = s.set != null ? C.clock(s.set) : s.len >= 1440 ? "Up all day" : "No sun"; a.title = a.title + ": sunset today"; }
          else if (kind === "sky") { const N = C.night(t0); tag.textContent = N.dusk != null && N.dawn != null ? dur((N.dawn - N.dusk) / MIN).replace(/ min$/, "m").replace(" h ", "h ") : "No dark"; a.title = a.title + ": hours of full darkness tonight"; }
          else { tag.textContent = C.stars(C.solunar(t0).r); a.title = a.title + ": today's rating"; }
        } catch (e) { /* leave the country code */ }
      }
      if (i < tiles.length) setTimeout(step, 0);
    };
    step();
  }

  function boot(n) {
    if (!window.Astronomy) { if (n < 100) setTimeout(() => boot(n + 1), 100); return; }
    if ($("ac-place")) city(); else hub();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => boot(0)); else boot(0);
})();
