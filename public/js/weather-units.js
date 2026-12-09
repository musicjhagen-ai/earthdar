/* Earthdar weather unit maths: ONE file for the browser (public/js/weather-converter.js, the Weather Unit Converter) and for Node (tools/timetools.test.mjs).
   Sets window.WeatherUnits (globalThis in Node). No I/O, nothing random.

   Heat index: the NWS Rothfusz regression (NWS Technical Attachment SR 90-23, with the NWS adjustments for low and high humidity). Below a heat index of 80 F the NWS
   uses the simple Steadman formula, 0.5 * (T + 61 + (T - 68) * 1.2 + RH * 0.094), which is what is done here. Air temperature T in F, relative humidity RH in percent.
   Wind chill: the NWS / Environment Canada 2001 formula, 35.74 + 0.6215 T - 35.75 V^0.16 + 0.4275 T V^0.16 (T in F, V in mph at 10 m), defined for T <= 50 F and V > 3 mph.
   Dew point: the Magnus formula with the Alduchov and Eskridge (1996) constants, b = 17.625 and c = 243.04 C: g = ln(RH / 100) + b T / (c + T), Td = c g / (b - g).
   Beaufort: the WMO scale, from the wind speed in m/s (lower bounds 0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7). */
(function (root) {
  "use strict";
  // every unit is its factor to a base unit (temperature has its own functions)
  const FACTORS = {
    wind: { kmh: 1 / 3.6, mph: 0.44704, ms: 1, kn: 1852 / 3600 },                     // base: m/s
    pressure: { hpa: 1, mb: 1, kpa: 10, inhg: 33.863886666667, mmhg: 1.3332236842105 },   // base: hPa (1 mb = 1 hPa)
    precip: { mm: 1, cm: 10, in: 25.4 },                                              // base: mm
    distance: { km: 1, mi: 1.609344, nmi: 1.852 },                                    // base: km
  };
  const toK = { c: (v) => v + 273.15, f: (v) => (v - 32) * 5 / 9 + 273.15, k: (v) => v };
  const fromK = { c: (k) => k - 273.15, f: (k) => (k - 273.15) * 9 / 5 + 32, k: (k) => k };
  /** convert v from one unit to another within a kind: "temperature" (c f k), "wind", "pressure", "precip", "distance" */
  function convert(kind, from, to, v) {
    if (v == null || !isFinite(v)) return NaN;
    if (kind === "temperature") return fromK[to](toK[from](v));
    const F = FACTORS[kind];
    return v * F[from] / F[to];
  }
  const BEAUFORT_MS = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  const BEAUFORT_TEXT = ["Calm", "Light air", "Light breeze", "Gentle breeze", "Moderate breeze", "Fresh breeze", "Strong breeze", "High wind", "Gale", "Strong gale", "Storm", "Violent storm", "Hurricane force"];
  /** the Beaufort number 0 to 12 of a wind speed in m/s (speeds are rounded to 0.1 m/s first, as the WMO table is) */
  function beaufort(ms) {
    const v = Math.round(ms * 10) / 10;
    let n = 0; while (n < 12 && v >= BEAUFORT_MS[n]) n++;
    return n;
  }
  const beaufortText = (n) => BEAUFORT_TEXT[n];
  const cToF = (c) => c * 9 / 5 + 32, fToC = (f) => (f - 32) * 5 / 9;

  /** heat index in F from air temperature in F and relative humidity in percent (0 to 100) */
  function heatIndexF(T, RH) {
    const simple = 0.5 * (T + 61 + (T - 68) * 1.2 + RH * 0.094);
    if ((simple + T) / 2 < 80) return simple;
    let hi = -42.379 + 2.04901523 * T + 10.14333127 * RH - 0.22475541 * T * RH - 0.00683783 * T * T - 0.05481717 * RH * RH + 0.00122874 * T * T * RH + 0.00085282 * T * RH * RH - 0.00000199 * T * T * RH * RH;
    if (RH < 13 && T >= 80 && T <= 112) hi -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    else if (RH > 85 && T >= 80 && T <= 87) hi += ((RH - 85) / 10) * ((87 - T) / 5);
    return hi;
  }
  /** wind chill in F from air temperature in F and wind speed in mph; null outside the formula (above 50 F or a wind of 3 mph or less) */
  function windChillF(T, V) {
    if (T > 50 || V <= 3) return null;
    const p = Math.pow(V, 0.16);
    return 35.74 + 0.6215 * T - 35.75 * p + 0.4275 * T * p;
  }
  /** dew point in C from air temperature in C and relative humidity in percent (above 0 to 100); null for a humidity of 0 or less */
  function dewPointC(T, RH) {
    if (!(RH > 0)) return null;
    const b = 17.625, c = 243.04, g = Math.log(Math.min(RH, 100) / 100) + b * T / (c + T);
    return c * g / (b - g);
  }
  /** a number for a field: up to `digits` decimals, no trailing zeros */
  const num = (v, digits = 2) => (v == null || !isFinite(v) ? "" : String(+v.toFixed(digits)));

  root.WeatherUnits = { convert, beaufort, beaufortText, BEAUFORT_MS, BEAUFORT_TEXT, heatIndexF, windChillF, dewPointC, cToF, fToC, num, FACTORS };
})(typeof window !== "undefined" ? window : globalThis);
