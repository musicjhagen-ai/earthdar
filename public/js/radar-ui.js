/* The main radar's own screen (ui: "radar" in src/catalog.js; templates/map-controls-radar.html, css/radar-ui.css). Joe, 2027-01-01: as easy to read as a weather app, less on the map.
     top       maps menu | the place (also the search box) | the number of official alerts for that place | one color bar: rain and snow
     right     lightning | my location | layers (and zoom on a wide screen)
     bottom    the time; the "i" beside the name opens the About sheet, which also carries the map credits
     Layers    the map styles as pictures, then one switch per layer. A layer that is on has an arrow: its own choices, colors, source and opacity are in there, and nowhere else.
   The layers, the time bar and the panels are core.js; this file only arranges them. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), E = window.Earthdar; if (!E || !E.page.ui) return;
  const tr = window.t || ((k, en, v) => (v ? en.replace(/\{(\w+)\}/g, (m, x) => (x in v ? v[x] : m)) : en)), esc = E.esc, map = E.map, body = document.body, narrow = () => window.matchMedia("(max-width: 640px)").matches;
  const el = (tag, cls, html) => { const x = document.createElement(tag); if (cls) x.className = cls; if (html != null) x.innerHTML = html; return x; };
  const svg = (inner) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + "</svg>";

  // messages sit under the cards at the top (css: #notice)
  const top = $("r-top"); new ResizeObserver(() => body.style.setProperty("--r-top", top.offsetTop + top.offsetHeight + "px")).observe(top);
  const bar = $("bar"); new ResizeObserver(() => body.style.setProperty("--bar-h", bar.offsetHeight + "px")).observe(bar);   // Layers stands right above the time on a phone

  /* ---------- the maps menu: the button of the top bar does the work; on a phone that bar is out of sight until the menu is open ---------- */
  const menu = $("maps-menu"), mbtn = $("r-menu");
  mbtn.onclick = () => $("maps-btn").click();
  new MutationObserver(() => { const on = !menu.hidden; body.classList.toggle("menu-open", on); mbtn.setAttribute("aria-expanded", String(on)); }).observe(menu, { attributes: true, attributeFilter: ["hidden"] });

  /* ---------- the place ---------- */
  const input = document.querySelector("#search input"), ZOOM = E.page.view.near || 7.2;
  let place = null;
  const r1 = (v) => Math.round(v * 10) / 10;
  /** p = { lat, lon, name, cc }; save: the radar opens here next time (kept in this browser only, to a tenth of a degree) */
  function setPlace(p, save) {
    place = p;
    if (p.name) { input.placeholder = p.name; input.title = p.name; input.dir = /[\u0590-\u08ff]/.test(p.name) ? "rtl" : "ltr"; }   // a long Latin name keeps its beginning on the Arabic page input.value = "";
    if (save) E.store.set("radar.place", JSON.stringify({ lat: r1(p.lat), lon: r1(p.lon), name: p.name || "", cc: p.cc || "" }));
    alerts(true);
  }
  async function named(lat, lon) {   // the town at a point
    try {
      const d = await (await fetch("https://photon.komoot.io/reverse?lang=en&lat=" + lat.toFixed(2) + "&lon=" + lon.toFixed(2))).json(), p = d.features[0].properties, cc = p.countrycode || "";
      return { name: [p.city || p.town || p.county || p.name, cc === "US" || cc === "CA" ? p.state : p.country].filter(Boolean).join(", "), cc };
    } catch (e) { return { name: "", cc: "" }; }
  }
  // a place from the search box
  let pin = null;
  window.EarthdarRadar = {
    go(lat, lon, label, f) {
      const e = f && f.properties.extent, p = (f && f.properties) || {};
      if (pin) pin.remove(); pin = new maplibregl.Marker({ color: "#e5242a", scale: 0.8 }).setLngLat([lon, lat]).addTo(map);
      if (e && e[0] !== e[2]) map.fitBounds([[e[0], e[3]], [e[2], e[1]]], { padding: 40, maxZoom: ZOOM, duration: 900 }); else map.flyTo({ center: [lon, lat], zoom: ZOOM, duration: 900 });
      setPlace({ lat, lon, name: p.countrycode === "US" || p.countrycode === "CA" ? label.replace(/, (United States|Canada)$/, "") : label, cc: p.countrycode || "" }, true);   // "Denver, Colorado" fits the card
      if (!f) named(lat, lon).then((n) => { if (place && place.lat === lat && n.cc) setPlace({ lat, lon, name: n.name || label, cc: n.cc }, true); });
    },
  };
  input.addEventListener("focus", () => { layers(false); });
  // the town from the visitor's connection: "City, State" in the US and Canada, "City, Country" in the page's language elsewhere
  const nice = (name, cc) => { if (!name || !cc || cc === "US" || cc === "CA") return name || ""; const city = name.split(",")[0]; try { const c = new Intl.DisplayNames([(window.t && window.t.locale) || "en"], { type: "region" }).of(cc); return c && c !== city ? city + ", " + c : city; } catch (e) { return name; } };
  const near = () => { const n = E.near(); if (n && !place) setPlace({ lat: n.lat, lon: n.lon, name: E.store.get("radar.place", "") ? n.name : nice(n.name, n.cc), cc: n.cc || "" }, false); };

  /* ---------- my location ---------- */
  const loc = $("r-loc");
  loc.onclick = () => { loc.classList.add("busy"); E.locate.trigger(); };
  E.locate.on("geolocate", (e) => {
    loc.classList.remove("busy"); loc.classList.add("on"); if (pin) { pin.remove(); pin = null; }
    const lat = e.coords.latitude, lon = e.coords.longitude;
    named(lat, lon).then((n) => setPlace({ lat, lon, name: n.name || "", cc: n.cc }, true));
  });
  E.locate.on("error", () => { loc.classList.remove("busy"); E.notice("loc", tr("ui.no_location", "Location is off in this browser")); setTimeout(() => E.notice("loc", ""), 4000); });

  /* ---------- the official alerts for the place: the National Weather Service (US), Environment Canada, and the stored files of the other services ---------- */
  const abtn = $("r-alerts"), COL = { 4: "#ff3b30", 3: "#ff8a1f", 2: "#ffd02e", 1: "#58b4ff" }, SV = { Extreme: 4, Severe: 3, Moderate: 2 };
  let list = [], seq = 0, asked = 0;
  const ms = (t) => Date.parse(t || "") || 0;
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  // the National Weather Service breaks its lines at 69 letters and starts with its own code ("FFWLOX"): put the sentences back together, keep the paragraphs
  const flow = (t) => String(t).replace(/^\s*[A-Z]{3}[A-Z0-9]{3}\s*\n/, "").split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*(?![*-]\s)/g, " ").trim()).filter(Boolean).join("\n\n");
  async function alertsAt(p) {
    const lat = p.lat.toFixed(2), lon = p.lon.toFixed(2), now = Date.now();
    if (p.cc === "US" || p.cc === "PR" || p.cc === "GU") {
      const d = await E.getJSON("https://api.weather.gov/alerts/active?status=actual&point=" + lat + "," + lon);
      return d.features.map((f) => f.properties).filter((a) => a.messageType !== "Cancel").map((a) => ({ name: a.event, sv: SV[a.severity] || 1, ends: ms(a.ends || a.expires), area: a.areaDesc, text: [a.description, a.instruction].filter(Boolean).map(flow).join("\n\n"), by: a.senderName || "National Weather Service", href: "https://www.weather.gov/" }));
    }
    if (p.cc === "CA") {
      const d = await E.getJSON("https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=50&bbox=" + [lon - 0.01, lat - 0.01, +lon + 0.01, +lat + 0.01].map((v) => (+v).toFixed(2)).join(","));
      return d.features.map((f) => f.properties).filter((a) => a.status_en !== "ended").map((a) => ({ name: a.alert_name_en, sv: { red: 4, orange: 3, yellow: 2 }[a.risk_colour_en] || 1, ends: ms(a.expiration_datetime), area: a.feature_name_en, text: String(a.alert_text_en || ""), by: "Environment and Climate Change Canada", href: "https://weather.gc.ca/warnings/index_e.html" }));
    }
    if (!p.cc) return [];
    const base = window.EARTHDAR_WARNINGS_BASE || "/data/warnings/", idx = await E.getJSON(base + "index.json"), out = [];
    const feeds = idx.feeds.filter((f) => f.cc === p.cc && f.n > 0 && (!E.page.ads || f.ads) && f.bb && p.lon >= f.bb[0] && p.lon <= f.bb[2] && p.lat >= f.bb[1] && p.lat <= f.bb[3]).slice(0, 3);
    for (const f of feeds) {
      const j = await E.getJSON(base + f.id + ".json");
      (j.alerts || []).forEach((a) => { if (a.ex > now && a.g && a.g.some((r) => inRing(p.lon, p.lat, r))) out.push({ name: a.ev || a.hl, sv: a.sv, ends: a.ex, area: a.ar, text: [a.ds, a.in].filter(Boolean).join("\n\n"), by: a.sd || j.ag || f.ag, href: a.u || "" }); });
    }
    return out;
  }
  async function alerts(force) {
    if (!place || (!force && (document.hidden || Date.now() - asked < 110000))) return;
    asked = Date.now(); const my = ++seq, p = place;
    let got = null; try { got = await alertsAt(p); } catch (e) { got = null; }
    if (my !== seq) return;
    list = (got || []).sort((a, b) => b.sv - a.sv || (a.ends || 9e15) - (b.ends || 9e15));
    abtn.hidden = !list.length; if (!list.length) return;
    const t = tr("ui.n_alerts", "Alerts here: {n}", { n: list.length }); abtn.querySelector("b").textContent = list.length; abtn.title = t; abtn.setAttribute("aria-label", t);
    abtn.style.setProperty("--c", list[0].sv >= 3 ? "#c8161d" : "#b06a00");
  }
  setInterval(() => alerts(false), 120000); document.addEventListener("visibilitychange", () => { if (!document.hidden) alerts(false); });
  const until = (t) => (t ? tr("ui.until", "Until {time}", { time: new Date(t).toLocaleString((window.t && window.t.locale) || undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) }) : "");
  abtn.onclick = () => {
    layers(false);
    E.openPanel({ title: place && place.name ? place.name : tr("ui.alerts", "Alerts"), body: '<div class="r-al">' + list.map((a, i) => '<details style="--c:' + COL[a.sv] + '"' + (i === 0 && list.length === 1 ? " open" : "") + "><summary><b>" + esc(a.name) + "</b><span>" + esc(until(a.ends)) + "</span></summary>" +
      (a.area ? '<p class="ar">' + esc(a.area) + "</p>" : "") + '<p class="tx">' + esc(a.text) + "</p>" + (/^https:\/\//.test(a.href) ? '<p class="by"><a href="' + esc(a.href) + '" target="_blank" rel="noopener">' + esc(a.by) + "</a></p>" : '<p class="by">' + esc(a.by) + "</p>") + "</details>").join("") + "</div>" });
  };

  /* ---------- lightning: the satellite that sees the part of the world on the screen ---------- */
  const bolt = $("r-bolt"), isOn = (k) => E.products().some((p) => p.key === k && p.on), BOLTS = ["lightning", "eu-lightning", "canada-lightning"];
  bolt.onclick = () => {
    const on = BOLTS.filter(isOn); if (on.length) return on.forEach(E.toggleProduct);
    const lon = map.getCenter().lng; E.toggleProduct(lon > -25 && lon < 65 ? "eu-lightning" : "lightning");
  };

  /* ---------- Layers ---------- */
  const opt = $("options"), lbtn = $("r-layers"), ob = opt.querySelector(".ob");
  function layers(v) { if (opt.hidden === !v) return; opt.hidden = !v; lbtn.setAttribute("aria-expanded", String(v)); body.classList.toggle("has-options", v); if (v) { E.closePanel(); paint(); } }
  lbtn.onclick = () => layers(opt.hidden);
  opt.querySelector(".x").onclick = () => { layers(false); lbtn.focus(); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") layers(false); });
  document.querySelector(".stage").addEventListener("pointerdown", (e) => { if (!opt.hidden && narrow() && e.target.closest("#map, canvas")) layers(false); });
  new MutationObserver(() => { if (!$("panel").hidden) layers(false); }).observe($("panel"), { attributes: true, attributeFilter: ["hidden"] });

  // the map styles, as small pictures (drawn here: land, water, a road)
  const PIC = { satellite: ["#4d5a35", "#12283f", "#dfe6fb", "#7d7350"], streets: ["#f2efe9", "#a0c8f0", "#f7c66b", "#d3e3c0"], light: ["#f5f2e9", "#a0c4de", "#ffffff", "#deead6"], dark: ["#1b1d22", "#0c1420", "#4a4f59", "#22262c"] };
  const pic = (c) => '<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="' + c[0] + '" d="M0 0h60v40H0z"/><path fill="' + c[3] + '" d="M30 0h30v14c-9 5-20 3-27-3z"/><path fill="' + c[1] + '" d="M0 18c9-2 12 7 20 8s8 8 9 14H0z"/><path fill="none" stroke="' + c[2] + '" stroke-width="2.4" d="M8 0c4 12 20 15 28 20s12 12 24 13"/></svg>';
  const styles = el("div", "r-styles"); styles.setAttribute("role", "group"); styles.setAttribute("aria-label", tr("ui.base_map_button", "Base map"));
  const view = el("div", "r-view");
  const rows = el("div", "r-rows"), foot = el("div", "r-foot");
  ob.prepend(styles, view, rows, foot);
  function paintStyles() {
    const B = window.EarthdarBase; if (!B || !B.current) return;
    if (!styles.children.length) ["satellite", "streets", "light", "dark"].forEach((id) => {
      const L = B.list.find((x) => x.id === id) || {}, b = el("button", "", pic(PIC[id]) + "<span>" + esc(L.label || id) + "</span>"); b.type = "button"; b.dataset.v = id; b.onclick = () => Promise.resolve(B.set(id)).then(paintStyles); styles.append(b);
    });
    styles.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === B.current())));
  }
  map.on("earthdar:basemap", paintStyles);

  const ICON = {
    radar: svg('<path d="M12 12L18.5 5.5"/><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7.5a4.5 4.5 0 1 0 4.5 4.5"/>'), warnings: svg('<path d="M12 3.5l9.3 16.2H2.7z"/><path d="M12 9.5v4.6M12 16.4v1"/>'), stormwarn: svg('<path d="M4 4h16M6 8h12M8.5 12h8M10.5 16h5M12 20h2"/>'),
    lightning: svg('<path d="M13.600 2.500L5 13.400h5.700L9.200 21.500 19 9.600h-6.200z"/>'), outlook: svg('<path d="M3.500 20V9M9 20V4.500M14.500 20v-8M20 20V7"/>'), "us-precip-totals": svg('<path d="M12 3.200c3.800 4.700 6 7.800 6 10.600a6 6 0 0 1-12 0c0-2.800 2.200-5.900 6-10.600z"/>'),
  };
  ICON["eu-lightning"] = ICON["canada-lightning"] = ICON.lightning;
  const row = {};   // product key -> its row
  const ORDER = ["radar", "stormwarn", "lightning", "eu-lightning", "canada-lightning", "warnings", "outlook", "us-precip-totals"], at = (k) => (ORDER.indexOf(k) < 0 ? 99 : ORDER.indexOf(k));
  const NAME = { warnings: tr("ui.world_warnings", "World Warnings") };   // beside "Storm Warnings" the plain word said nothing
  E.products().sort((a, b) => at(a.key) - at(b.key)).forEach((p) => {
    const r = el("div", "r-row"); r.dataset.k = p.key;
    const sw = el("button", "r-sw", (ICON[p.key] || svg('<path d="M12 4l9 5-9 5-9-5z"/>')) + "<span>" + esc(NAME[p.key] || p.label) + "</span><i></i>"); sw.type = "button"; sw.title = p.tip; sw.onclick = () => { E.toggleProduct(p.key); paint(); };
    const more = el("button", "r-more", svg('<path d="M6 9l6 6 6-6"/>')); more.type = "button"; more.title = tr("ui.options", "Options"); more.setAttribute("aria-label", p.label + ": " + tr("ui.options", "Options")); more.setAttribute("aria-expanded", "false"); more.hidden = true;
    const set = el("div", "r-set"); set.hidden = true; more.onclick = () => { set.hidden = !set.hidden; more.setAttribute("aria-expanded", String(!set.hidden)); };
    const own = el("div", "r-own"), src = el("label", "r-src"), op = el("label", "r-op", "<span>" + esc(tr("ui.opacity", "Opacity")) + '</span><input type="range" min="10" max="100" step="5"><b></b>');
    src.innerHTML = "<span>" + esc(tr("ui.source", "Source")) + "</span><select></select>"; src.hidden = true;
    src.lastChild.onchange = (e) => E.stack.setSource(p.key, e.target.value);
    const sl = op.querySelector("input"); sl.oninput = () => { op.lastChild.textContent = sl.value + "%"; E.stack.setOpacity(p.key, sl.value / 100, false); }; sl.onchange = () => E.stack.setOpacity(p.key, sl.value / 100, true);
    set.append(own, src, op); r.append(sw, more, set); rows.append(r); row[p.key] = { r, sw, more, set, own, src, op, sl };
  });
  function paint() {
    const items = E.stack.items();
    E.products().forEach((p) => {
      const x = row[p.key], it = items.find((i) => i.key === p.key); if (!x) return;
      x.sw.setAttribute("aria-pressed", String(p.on)); x.more.hidden = !p.on || !it; if (x.more.hidden) { x.set.hidden = true; x.more.setAttribute("aria-expanded", "false"); }
      if (!it) return;
      if (document.activeElement !== x.sl) { x.sl.value = Math.round(it.opacity * 100); x.op.lastChild.textContent = x.sl.value + "%"; }
      const S = it.sources; x.src.hidden = !S;
      if (S) { const sel = x.src.lastChild, h = S.map((o) => '<option value="' + esc(o.id) + '"' + (o.id === it.source ? " selected" : "") + ">" + esc(o.label) + "</option>").join(""); if (sel.dataset.h !== h) { sel.innerHTML = h; sel.dataset.h = h; } }
    });
    const on = BOLTS.some(isOn); bolt.setAttribute("aria-pressed", String(on));
    paintStyles();
  }
  ["earthdar:stack", "earthdar:layers"].forEach((n) => window.addEventListener(n, paint));

  // what a layer puts on the screen (its choices, its colors, its count) goes into its own row; only the radar's color bar stays on the map
  const legend = $("legend"), ctl = opt.querySelector(".slot-ctl");
  function sort() {
    [...ctl.children].forEach((d) => { const x = row[E.keyOf(d.dataset.layer || "")]; if (x) x.own.append(d); });
    [...legend.children].forEach((d) => {
      if (d.dataset.name === "list") return foot.prepend(d);
      const k = E.keyOf(d.dataset.layer || ""); if (k !== "radar" && row[k]) row[k].own.append(d); else if (d.dataset.name === "status" && row[k]) row[k].own.append(d);
    });
    const empty = ![...legend.children].some((c) => !c.hidden); if (legend.hidden !== empty) legend.hidden = empty;   // only on a change: this runs again on every change of the attribute
  }
  new MutationObserver(sort).observe(ctl, { childList: true }); new MutationObserver(sort).observe(legend, { childList: true, attributes: true, attributeFilter: ["hidden"] });
  sort();

  // the controls other files put in the map's corner: zoom above the other map buttons, globe or flat and the notifications in the panel, the order of the layers at its end
  const corner = () => document.querySelector(".maplibregl-ctrl-top-right");
  function gather() {
    const c = corner(); if (!c) return;
    const z = c.querySelector(".maplibregl-ctrl-zoom-in"); if (z) $("r-zoom").append(z.closest(".maplibregl-ctrl"));
    const pr = c.querySelector(".ctrl-proj"); if (pr) { pr.querySelectorAll("button").forEach((b) => { if (!b.querySelector("span")) b.insertAdjacentHTML("beforeend", "<span>" + esc(b.title) + "</span>"); }); view.append(pr); }
    const al = c.querySelector(".ctrl-alerts"); if (al) { const b = al.querySelector("button"); if (!b.querySelector("span")) b.insertAdjacentHTML("beforeend", "<span>" + esc(tr("ui.notifications", "Notifications")) + "</span>"); foot.append(al); }
    const fade = c.querySelector(".ctrl-fade");
    if (fade) { const d = el("details", "r-order", "<summary>" + esc(tr("ui.order", "Order")) + "</summary>"); d.append(fade); d.addEventListener("toggle", () => { if (d.open && fade.querySelector(".lay-pop").hidden) fade.querySelector(".lp-btn").click(); }); foot.append(d); }
  }
  (function wait() { const c = corner(); if (!c) return setTimeout(wait, 30); gather(); new MutationObserver(gather).observe(c, { childList: true }); })();

  /* ---------- the credits of the map: they live in the About sheet, always in sight while it is open ---------- */
  const sheet = $("sheet"), cred = el("div", "r-cred"); sheet.append(cred);
  const credits = () => { const a = document.querySelector(".maplibregl-ctrl-attrib-inner"); if (!a) return; const c = a.cloneNode(true); c.querySelectorAll("[data-about]").forEach((x) => { const s = x.previousSibling; if (s && s.nodeType === 3) s.remove(); x.remove(); }); cred.innerHTML = c.innerHTML; };
  window.addEventListener("earthdar:sheet", credits);
  map.on("sourcedata", () => { if (sheet.classList.contains("open")) credits(); });
  paint();
  window.addEventListener("earthdar:near", near); near();   // last: a place that is already known asks for its alerts at once
})();
