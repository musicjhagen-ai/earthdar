/* The /extremes page: puts the number of each ranking on its tile ("40.7 °C Simpson Desert"), from /data/gfs/extremes/latest.json (pipeline/extremes/build-extremes.mjs, hourly). */
(function () {
  "use strict";
  const spans = Array.prototype.slice.call(document.querySelectorAll(".live[data-x]"));
  if (!spans.length) return;
  const US = /^en-US/i.test(navigator.language || ""), n = (x, d) => Number(x).toLocaleString(undefined, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const F = {
    hottest: (x) => (US ? n(x * 9 / 5 + 32) + " °F" : n(x, 1) + " °C"), wind: (x) => (US ? n(x * 2.23694) + " mph" : n(x * 3.6) + " km/h"),
    rain: (x) => (US ? n(x / 25.4, 1) + " in" : n(x) + " mm"), snow: (x) => (US ? n(x / 2.54) + " in" : n(x) + " cm"), wave: (x) => (US ? n(x * 3.28084) + " ft" : n(x, 1) + " m"), quake: (x) => "M" + Number(x).toFixed(1),
  };
  F.coldest = F.hottest;
  fetch("/data/gfs/extremes/latest.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    const top = { hottest: [d.hottest.model, "hottest"], coldest: [d.coldest.model, "coldest"], windiest: [d.windiest.land.length && d.windiest.sea.length && d.windiest.sea[0].v > d.windiest.land[0].v ? d.windiest.sea : d.windiest.land, "wind"],
      rainiest: [d.rainiest.items, "rain"], snowiest: [d.snowiest.items, "snow"], waves: [d.waves.items, "wave"], quakes: [d.quakes.items, "quake"] };
    spans.forEach((el) => {
      const t = top[el.getAttribute("data-x")]; if (!t || !t[0] || !t[0][0]) return;
      const x = t[0][0], name = (x.place || "").replace(/^\d+ km [NESW]+ of /, "");
      el.textContent = F[t[1]](x.v) + " · " + name;
    });
  }).catch(() => {});
})();
