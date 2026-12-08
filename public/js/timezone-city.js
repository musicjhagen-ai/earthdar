/* Earthdar time city pages (/time/<city>) and their hub (/time/cities): the live clock and the rows around it. Nothing is fetched: every value comes from
   Intl (the browser's time zone database) and, for sunrise and sunset, the NOAA solar position of public/js/aurora-calc.js (AuroraCalc.sunAlt).
   Markup and the place data (#tz-place): src/timezone-pages.js. A hub or "nearby" tile: <a class="tile" data-tz="IANA" data-h12="0|1">, its .tag gets the time. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const fm = {};
  const parts = (tz, ms) => {
    const f = fm[tz] || (fm[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    const o = {}; f.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = +p.value; });
    o.hour %= 24; return o;
  };
  const offset = (tz, ms) => { const o = parts(tz, ms); return Math.round((Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000) / 60000); };
  const pad = (n) => String(n).padStart(2, "0");
  const utc = (m) => "UTC" + (m < 0 ? "-" : "+") + Math.floor(Math.abs(m) / 60) + (Math.abs(m) % 60 ? ":" + pad(Math.abs(m) % 60) : "");
  const dur = (m) => { const a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return (h ? h + " h" : "") + (h && r ? " " : "") + (r ? r + " min" : "") || "0 h"; };
  const hm = (o, h12, sec) => {
    const h = h12 ? (o.hour % 12) || 12 : pad(o.hour);
    return h + ":" + pad(o.minute) + (sec ? ":" + pad(o.second) : "") + (h12 ? (o.hour < 12 ? " AM" : " PM") : "");
  };
  const abbr = (tz, ms) => { const f = fm["a" + tz] || (fm["a" + tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })); const p = f.formatToParts(new Date(ms)).find((x) => x.type === "timeZoneName"); return p ? p.value : ""; };
  const dateText = (tz, ms) => { const f = fm["d" + tz] || (fm["d" + tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", year: "numeric", month: "long", day: "numeric" })); return f.format(new Date(ms)); };

  /* ---------- tiles (the hub and the nearby cities): the time now ---------- */
  const tiles = Array.prototype.slice.call(document.querySelectorAll("a.tile[data-tz]"));
  function paintTiles(ms) {
    tiles.forEach((a) => { const tag = a.querySelector(".tag"); if (tag) tag.textContent = hm(parts(a.dataset.tz, ms), a.dataset.h12 === "1", false); });
  }

  /* ---------- the city card ---------- */
  let P = null;
  try { P = $("tz-place") ? JSON.parse($("tz-place").textContent) : null; } catch (e) { /* no card */ }
  let sunDay = "", sun = null;
  function sunTimes(ms, o) {   // the NOAA solar position every 5 minutes over the local day; the horizon is -0.833 degrees
    const A = window.AuroraCalc; if (!A || !A.sunAlt) return null;
    const start = ms - ((o.hour * 60 + o.minute) * 60 + o.second) * 1000, H = -0.833, STEP = 300000;
    let rise = null, set = null, up = A.sunAlt(start, P.lat, P.lon) > H, prevA = A.sunAlt(start, P.lat, P.lon), prevT = start, any = up, all = up;
    for (let t = start + STEP; t <= start + 86400000; t += STEP) {
      const a = A.sunAlt(t, P.lat, P.lon), now = a > H;
      if (now) any = true; else all = false;
      if (now !== up) { const x = prevT + STEP * (H - prevA) / (a - prevA); if (now && rise == null) rise = x; if (!now && set == null) set = x; }
      up = now; prevA = a; prevT = t;
    }
    return { rise, set, allDay: all, noDay: !any };
  }
  const at = (t) => hm(parts(P.tz, Math.round(t / 60000) * 60000), P.h12, false);
  function paint() {
    const ms = Date.now(), o = parts(P.tz, ms), off = offset(P.tz, ms);
    $("tz-time").textContent = hm(o, P.h12, true);
    $("tz-time").removeAttribute("aria-hidden");
    $("tz-date").textContent = dateText(P.tz, ms);
    $("tz-off").textContent = utc(off);
    $("tz-abbr").textContent = abbr(P.tz, ms);
    const y = new Date(ms).getUTCFullYear(), jan = offset(P.tz, Date.UTC(y, 0, 1)), jul = offset(P.tz, Date.UTC(y, 6, 1)), lo = Math.min(jan, jul), hi = Math.max(jan, jul);
    $("tz-dst").textContent = jan === jul ? "No" : off > lo ? "Yes: on for " + dur(hi - lo) : "No: standard time now";
    const key = o.year + "-" + o.month + "-" + o.day;
    if (key !== sunDay) { sunDay = key; sun = sunTimes(ms, o); }
    if (sun) {
      $("tz-rise").textContent = sun.rise != null ? at(sun.rise) : sun.allDay ? "Sun stays up" : "None today";
      $("tz-set").textContent = sun.set != null ? at(sun.set) : sun.allDay ? "Sun stays up" : "None today";
      $("tz-len").textContent = sun.rise != null && sun.set != null ? dur(Math.round(((sun.set - sun.rise + (sun.set < sun.rise ? 86400000 : 0)) / 60000))) : sun.allDay ? "24 h" : "0 h";
    }
    document.querySelectorAll("table.tz-cmp tr[data-tz]").forEach((tr) => {
      const tz = tr.dataset.tz, d = off - offset(tz, ms);
      const q = parts(tz, ms), dd = Math.round((Date.UTC(q.year, q.month - 1, q.day) - Date.UTC(o.year, o.month - 1, o.day)) / 86400000);
      tr.querySelector(".t").textContent = hm(q, P.h12, false) + (dd > 0 ? " (+1 day)" : dd < 0 ? " (-1 day)" : "");
      tr.querySelector(".d").textContent = d === 0 ? "same time" : dur(d) + (d > 0 ? " ahead" : " behind");
    });
  }
  function tick() {
    const ms = Date.now();
    if (P) paint();
    if (tiles.length && (!tick.last || Math.floor(ms / 60000) !== tick.last)) { tick.last = Math.floor(ms / 60000); paintTiles(ms); }
    setTimeout(tick, 1000 - (ms % 1000) + 5);
  }
  if (P || tiles.length) tick();
})();
