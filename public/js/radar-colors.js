/* The radar colors, in one place: the page (legend, HD radar) and the smoothing worker read the same table.
     classic   every map page: blended green to purple for rain, blue for snow
     storm     the main radar page (ui: "radar" in src/catalog.js; Joe, 2027-01-01: "much more detail/contrasting colors"): hard steps of 4 dBZ, so every change in strength has an edge.
               Light rain is blue, then green, yellow, orange, red and purple, the order weather radars in the US are usually read in; snow goes from ice blue to white.
   steps: [lowest dBZ of the step, color], lowest first. */
(function (g) {
  "use strict";
  const storm = {
    rain: [[9, 0x6db8ff], [14, 0x2f86f0], [18, 0x1450c4], [22, 0x1df255], [26, 0x0bcb3f], [30, 0x069a30], [34, 0x046a22], [37, 0xfff200], [40, 0xffc800], [43, 0xff9500], [46, 0xff5e00], [50, 0xf01212], [54, 0xbf0000], [58, 0x870000], [63, 0xe32bff], [69, 0x8f00c7]],
    snow: [[9, 0x7fe9ff], [14, 0xa4f0ff], [18, 0xc6f5ff], [22, 0xe2faff], [27, 0xffffff], [33, 0xd9ccff], [39, 0xb7a0ff]],
    alpha: 0.94, alphaLow: 0.8,
  };
  const hex = (c) => "#" + c.toString(16).padStart(6, "0");
  /** a color bar of hard steps, all the same width */
  const bar = (steps) => "linear-gradient(90deg," + steps.map((s, i) => hex(s[1]) + " " + (100 * i / steps.length).toFixed(2) + "% " + (100 * (i + 1) / steps.length).toFixed(2) + "%").join(",") + ")";
  /** r,g,b and opacity per half dBZ, 0 to 95.5 */
  function luts(look) {
    const make = (steps) => { const t = new Uint8ClampedArray(192 * 3); for (let i = 0; i < 192; i++) { let c = steps[0][1]; for (const s of steps) if (i / 2 >= s[0]) c = s[1]; t[i * 3] = c >> 16; t[i * 3 + 1] = (c >> 8) & 255; t[i * 3 + 2] = c & 255; } return t; };
    const a = new Uint8ClampedArray(192); for (let i = 0; i < 192; i++) a[i] = 255 * (i / 2 < 14 ? look.alphaLow : look.alpha);
    return { rain: make(look.rain), snow: make(look.snow), alpha: a };
  }
  g.EarthdarRadarColors = { storm, bar, luts };
})(typeof self !== "undefined" ? self : window);
