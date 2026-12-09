/* Earthdar Weather Unit Converter (/weather-unit-converter): the fields convert as you type. The maths: public/js/weather-units.js (window.WeatherUnits).
   Markup: src/timediff-pages.js. A converter field is <input data-k="kind" data-u="unit">; typing in one writes the others of its kind (an empty or unreadable field clears them).
   The calculator (#wc-calc) turns air temperature, humidity and wind into the heat index, the wind chill and the dew point. Nothing is fetched. */
(function () {
  "use strict";
  const W = window.WeatherUnits;
  if (!W) return;
  const read = (el) => { const s = el.value.replace(",", ".").trim(); if (s === "" || s === "-" || s === "." || s === "-.") return NaN; const v = Number(s); return isFinite(v) ? v : NaN; };
  const DIGITS = { temperature: 2, wind: 2, pressure: 3, precip: 3, distance: 3 };

  function beaufortLine(ms) {
    const el = document.getElementById("wc-beaufort");
    if (!el) return;
    if (!isFinite(ms)) { el.textContent = ""; return; }
    const n = W.beaufort(ms);
    el.textContent = "Beaufort " + n + ": " + W.beaufortText(n);
  }
  function sync(input) {
    const kind = input.dataset.k, unit = input.dataset.u, v = read(input);
    document.querySelectorAll('input[data-k="' + kind + '"]').forEach((o) => {
      if (o === input) return;
      o.value = isFinite(v) ? W.num(W.convert(kind, unit, o.dataset.u, v), DIGITS[kind] || 2) : "";
    });
    if (kind === "wind") beaufortLine(isFinite(v) ? W.convert("wind", unit, "ms", v) : NaN);
  }
  document.querySelectorAll("input[data-k]").forEach((i) => i.addEventListener("input", () => sync(i)));
  const first = document.querySelector('input[data-k="wind"]');
  if (first) beaufortLine(isFinite(read(first)) ? W.convert("wind", first.dataset.u, "ms", read(first)) : NaN);

  /* ---------- heat index, wind chill, dew point ---------- */
  const t = document.getElementById("wc-t"), tu = document.getElementById("wc-tu"), rh = document.getElementById("wc-rh"), ws = document.getElementById("wc-w"), wu = document.getElementById("wc-wu");
  if (!t) return;
  const out = { hi: document.getElementById("wc-hi"), wc: document.getElementById("wc-wc"), dp: document.getElementById("wc-dp") };
  const fmtT = (c, unit) => W.num(unit === "f" ? W.cToF(c) : c, 1) + (unit === "f" ? " °F" : " °C");
  function calc() {
    const unit = tu.value, T = read(t), H = read(rh), V = read(ws);
    const tc = isFinite(T) ? (unit === "f" ? W.fToC(T) : T) : NaN, tf = isFinite(tc) ? W.cToF(tc) : NaN;
    const vms = isFinite(V) ? W.convert("wind", wu.value, "ms", V) : NaN, mph = isFinite(vms) ? W.convert("wind", "ms", "mph", vms) : NaN;
    const show = (el, c) => { el.textContent = c == null || !isFinite(c) ? "–" : fmtT(c, unit); };
    show(out.hi, isFinite(tf) && isFinite(H) && H >= 0 && H <= 100 ? W.fToC(W.heatIndexF(tf, H)) : null);
    const wcf = isFinite(tf) && isFinite(mph) ? W.windChillF(tf, mph) : null;
    show(out.wc, wcf == null ? null : W.fToC(wcf));
    show(out.dp, isFinite(tc) && isFinite(H) && H > 0 && H <= 100 ? W.dewPointC(tc, H) : null);
  }
  [t, rh, ws].forEach((i) => i.addEventListener("input", calc));
  [tu, wu].forEach((s) => s.addEventListener("change", () => {
    // a unit change re-reads the same number in the new unit (30 C becomes 86 F), so the answer stays the same
    const was = s === tu ? s.dataset.was || "c" : s.dataset.was || "kmh", inp = s === tu ? t : ws, v = read(inp);
    if (isFinite(v)) inp.value = W.num(s === tu ? W.convert("temperature", was, s.value, v) : W.convert("wind", was, s.value, v), 1);
    s.dataset.was = s.value; calc();
  }));
  tu.dataset.was = tu.value; wu.dataset.was = wu.value;
  calc();
})();
