/* Derived weather indices, computed point by point from the GFS fields (SI units in, Celsius for temperatures out).
   Pure functions, no dependencies: used by lib/gfs-core.mjs at build time and by pipeline/validate.mjs for the spot checks.
   Every formula is documented here and again in pipeline/README.md ("Derived products"). */

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };   // 0 at a, 1 at b, smooth between (a may be > b)

/** Saturation vapour pressure over water in hPa (Magnus, Alduchov & Eskridge 1996 constants), T in Celsius. */
export const satVapour = (tc) => 6.1094 * Math.exp((17.625 * tc) / (tc + 243.04));

/** Dew point (Magnus): gamma = ln(RH/100) + a*T/(b+T);  Td = b*gamma / (a - gamma);  a = 17.625, b = 243.04 C. RH is floored at 1 % so the log is finite. */
export function dewpointC(tc, rh) {
  const g = Math.log(Math.max(rh, 1) / 100) + (17.625 * tc) / (243.04 + tc);
  return Math.min(tc, (243.04 * g) / (17.625 - g));
}

/** Wet-bulb temperature, Stull (2011), J. Appl. Meteor. Climatol. 50:2267, valid RH 5..99 %, T -20..50 C (error < 1 C):
    Tw = T*atan(0.151977*sqrt(RH+8.313659)) + atan(T+RH) - atan(RH-1.676331) + 0.00391838*RH^1.5*atan(0.023101*RH) - 4.686035
    RH is limited to 5..99 here and the result never exceeds T. */
export function wetbulbC(tc, rh) {
  const r = clamp(rh, 5, 99);
  const tw = tc * Math.atan(0.151977 * Math.sqrt(r + 8.313659)) + Math.atan(tc + r) - Math.atan(r - 1.676331) + 0.00391838 * Math.pow(r, 1.5) * Math.atan(0.023101 * r) - 4.686035;
  return Math.min(tc, tw);
}

/** NWS heat index (Rothfusz regression with the NWS adjustments), in Celsius. Inputs: T in C, RH in %.
    NWS procedure: the simple Steadman formula HI = 0.5*(T + 61 + (T-68)*1.2 + 0.094*RH) in F is used when the average of it and T is below 80 F, otherwise the
    Rothfusz regression with two adjustments (RH < 13 % at 80..112 F: subtract ((13-RH)/4)*sqrt((17-|T-95|)/17); RH > 85 % at 80..87 F: add ((RH-85)/10)*((87-T)/5)).
    The NWS switches abruptly; here the switch and the adjustments are faded in with a smoothstep (average 79..82 F, adjustments 79..81 F) so the field has no steps. */
export function heatIndexC(tc, rh) {
  const T = tc * 1.8 + 32, R = rh;
  const simple = 0.5 * (T + 61 + (T - 68) * 1.2 + R * 0.094);
  const w = smooth((simple + T) / 2, 79, 82);
  if (w === 0) return (simple - 32) / 1.8;
  let roth = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
  const edge = smooth(T, 79, 81);
  if (R < 13) roth -= edge * ((13 - R) / 4) * Math.sqrt(Math.max(0, (17 - Math.abs(T - 95)) / 17));
  else if (R > 85) roth += edge * ((R - 85) / 10) * Math.max(0, (87 - T) / 5);
  return (simple + w * (roth - simple) - 32) / 1.8;
}

/** NWS / Environment Canada wind chill, in Celsius. T in C, wind in km/h (10 m wind).
    Formula (metric): WC = 13.12 + 0.6215*T - 11.37*V^0.16 + 0.3965*T*V^0.16, valid for T <= 10 C and V >= 4.8 km/h.
    Below 4.8 km/h the cooling fades out linearly to zero at calm (so the field is continuous). */
export function windChillC(tc, vkmh) {
  const wc = (v) => 13.12 + 0.6215 * tc - 11.37 * Math.pow(v, 0.16) + 0.3965 * tc * Math.pow(v, 0.16);
  if (vkmh >= 4.8) return wc(vkmh);
  return tc + (wc(4.8) - tc) * (vkmh / 4.8);
}

/** Steadman apparent temperature as used by the Australian Bureau of Meteorology (shade, no radiation): AT = T + 0.33*e - 0.70*ws - 4.00,
    e = vapour pressure in hPa, ws = 10 m wind in m/s. Used for the mild range between the two NWS formulas. */
export const apparentC = (tc, rh, ms) => tc + 0.33 * (clamp(rh, 0, 100) / 100) * satVapour(tc) - 0.7 * ms - 4;

/** Feels-like (apparent) temperature in C, three regimes blended with smoothsteps:
      T <= 10 C       NWS wind chill (weight 1), fading out up to 15 C
      10 .. 27 C      Steadman apparent temperature (BoM): includes humidity and wind, so it is also meaningful in warm, damp air below the heat-index range
      T >= 27 C       NWS heat index (weight 1), fading in from 21 C
    The fade bands are this project's choice to avoid steps; inside their own validity ranges the NWS formulas are used unchanged. */
export function feelsC(tc, rh, ms) {
  const wcw = smooth(tc, 15, 10), hiw = smooth(tc, 21, 27), mid = 1 - wcw - hiw;
  return (wcw > 0 ? wcw * windChillC(tc, ms * 3.6) : 0) + (mid > 0 ? mid * apparentC(tc, rh, ms) : 0) + (hiw > 0 ? hiw * heatIndexC(tc, rh) : 0);
}

/** Cloud base height above ground in m: (T - Td) * 125 (dry adiabat 9.8 K/km minus dew point lapse 1.8 K/km = about 8 K/km, so 125 m per degree). */
export const cloudBaseM = (tc, td) => Math.max(0, tc - td) * 125;

/** Hot-Dry-Windy index (Srock et al. 2018, NOAA/Atmospheric Science and Forecasting):  HDW = VPD * wind speed.
    VPD (vapour pressure deficit, hPa) = es(T) * (1 - RH/100), wind in m/s. The published index takes the maximum over the lowest 500 m;
    here it is the surface version: 2 m temperature and humidity with the 10 m wind (so it tends to read a little low in the afternoon mixed layer). Unit: hPa m/s. */
export const hdwIndex = (tc, rh, ms) => satVapour(tc) * (1 - clamp(rh, 0, 100) / 100) * ms;

/** WBGT estimate in C, outdoors in sun with light wind: Australian Bureau of Meteorology approximation WBGT = 0.567*T + 0.393*e + 3.94,
    e = actual vapour pressure in hPa = RH/100 * es(T). An estimate only: no radiation or wind term (shade is about 2 to 3 C lower, strong wind with full sun can differ). */
export const wbgtC = (tc, rh) => 0.567 * tc + 0.393 * (clamp(rh, 0, 100) / 100) * satVapour(tc) + 3.94;

/** Fog risk 0..100 (any time of day; night and day are not told apart, so it also fires in the afternoon over cold, damp land):
    spread term  s1 = 1 for T-Td <= 0.5 C, falling linearly to 0 at 3 C
    wind term    s2 = 1 for 10 m wind <= 2 m/s, falling linearly to 0 at 6 m/s (stronger wind mixes the damp layer away)
    humidity     s3 = 0 at RH 90 %, 1 at RH 98 % and above
    index = 100 * s1 * s2 * s3^0.5 .  A risk index, not a forecast of observed fog (the model cannot resolve valley fog). */
export function fogIndex(tc, td, rh, ms) {
  const s1 = clamp((3 - (tc - td)) / 2.5, 0, 1), s2 = clamp((6 - ms) / 4, 0, 1), s3 = clamp((rh - 90) / 8, 0, 1);
  return 100 * s1 * s2 * Math.sqrt(s3);
}

/** Thunderstorm potential 0..100 from surface CAPE (J/kg), CIN (J/kg, negative) and precipitable water (mm):
    c = (CAPE/4000)^0.6 capped at 1;  cin factor = 1 - 0.8*clamp((|CIN|-25)/175, 0, 1)  (no loss up to 25, 80 % loss at 200);
    moisture factor = clamp((PWAT-10)/20, 0.15, 1)   (dry columns rarely sustain storms)
    score = 100 * c * cin factor * moisture factor.  Categories: < 10 none, 10-25 low, 25-50 moderate, 50-75 high, >= 75 extreme (shown in the popup). */
export function thunderScore(cape, cin, pwat) {
  const c = Math.min(1, Math.pow(Math.max(cape, 0) / 4000, 0.6));
  const f1 = 1 - 0.8 * clamp((Math.abs(cin) - 25) / 175, 0, 1), f2 = clamp((pwat - 10) / 20, 0.15, 1);
  return 100 * c * f1 * f2;
}

/** Snow level in m above sea level: the 0 C isotherm height minus 300 m (falling snow keeps going about 300 m below the freezing level before it melts).
    Below 300 m freezing level the answer is 0, which the layer calls "sea level". GFS reports 0 where the whole column is below freezing. */
export const snowLevelM = (fz) => Math.max(0, fz - 300);

/** Snow fraction 0 (rain) .. 1 (snow); about 0.5 is mixed / sleet / freezing rain.
    Three limits, the smallest wins (the warmest layer decides):
      freezing level above the ground fz_agl = fz - terrain:  1 up to 300 m, 0 at 800 m and higher (linear between)   [same 300 m as the snow level]
      2 m temperature:  1 at 0 C and colder, 0 at 3 C and warmer (linear)
      850 hPa temperature (only where the 850 hPa level is above ground, terrain < 1400 m): 1 at 0 C and colder, 0 at 2 C (linear)
    Freezing rain: 2 m below 0 C with 850 hPa above 0 C gives 0.5 (mixed / ice). The fraction is smooth so it can be interpolated on the map. */
export function snowFraction(t2c, t850c, fz, terrain) {
  if (t2c < 0 && t850c > 0 && terrain < 1400) return 0.5;
  const agl = fz - terrain;
  let s = Math.min(clamp((800 - agl) / 500, 0, 1), clamp((3 - t2c) / 3, 0, 1));
  if (terrain < 1400) s = Math.min(s, clamp((2 - t850c) / 2, 0, 1));
  return s;
}

/** Stargazing quality 0..100 before the night and the Moon (those are added in the browser, they change by the minute):
    clear = (1 - low) * (1 - mid) * (1 - 0.6*high)       cloud layers as fractions; thin high cloud blocks stars less (weight 0.6)
    transparency = 1 - 0.3*clamp((PWAT - 5)/45, 0, 1)    moisture: damp air dims and blurs the sky (PWAT 5 mm none, 50 mm minus 30 %)
    seeing = 1 - 0.4*clamp((jet - 20)/60, 0, 1)          jet stream speed at 250 hPa as a seeing proxy (20 m/s none, 80 m/s minus 40 %)
    quality = 100 * clear * transparency * seeing */
export function stargazeQuality(low, mid, high, pwat, jet) {
  const clear = (1 - clamp(low, 0, 100) / 100) * (1 - clamp(mid, 0, 100) / 100) * (1 - 0.6 * clamp(high, 0, 100) / 100);
  return 100 * clear * (1 - 0.3 * clamp((pwat - 5) / 45, 0, 1)) * (1 - 0.4 * clamp((jet - 20) / 60, 0, 1));
}

/** Compute every derived grid from the decoded base fields (all the same 0.5 degree grid, temperatures in K, RH %, wind m/s).
    Returns an object of Float32Arrays named like the products that use them. */
export function deriveAll(f) {
  const n = f.temp.length, out = {};
  for (const k of ["feels", "dewpoint", "wetbulb", "cloudbase", "fog", "hdw", "wbgt", "thunder", "snowlevel", "snowfrac", "stargaze", "thick", "visibility", "rate", "ws"]) out[k] = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tc = f.temp[i] - 273.15, rh = clamp(f.humidity[i], 0, 100), ws = Math.hypot(f.u[i], f.v[i]);
    const td = dewpointC(tc, rh);
    out.ws[i] = ws;
    out.feels[i] = feelsC(tc, rh, ws);
    out.dewpoint[i] = td;
    out.wetbulb[i] = wetbulbC(tc, rh);
    out.cloudbase[i] = cloudBaseM(tc, td);
    out.fog[i] = fogIndex(tc, td, rh, ws);
    out.hdw[i] = hdwIndex(tc, rh, ws);
    out.wbgt[i] = wbgtC(tc, rh);
    out.thunder[i] = thunderScore(f.cape[i], f.cin[i], f.pwat[i]);
    out.snowlevel[i] = snowLevelM(f.fz[i]);
    out.snowfrac[i] = snowFraction(tc, f.t850[i] - 273.15, f.fz[i], f.orog[i]);
    out.stargaze[i] = stargazeQuality(f.lcdc[i], f.mcdc[i], f.hcdc[i], f.pwat[i], Math.hypot(f.u250[i], f.v250[i]));
    out.thick[i] = f.z500[i] - f.z1000[i];
    out.visibility[i] = f.vis[i];
    out.rate[i] = f.prate[i] * 3600;   // kg m-2 s-1 -> mm per hour
  }
  return out;
}
