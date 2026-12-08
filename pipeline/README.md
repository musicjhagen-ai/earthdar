# GFS forecast layers: the build job

Builds the data for the Wind, Temperature, Pressure, Humidity, Cloud cover and Gusts layers (`public/js/layers/wind.js`) and for the derived layers
(Rain & snow, Feels like, Dew point, Snow level, Snow depth, Visibility, Storm energy, Jet stream, Thickness, Fire weather, Heat stress, Stargazing: `public/js/layers/indices.js`)
from NOAA GFS 0.25 degree. NOAA data is public domain: no key, no attribution duty, ads are fine.

```
node pipeline/build-wind.mjs                  # newest run, 25 frames (f000..f072 every 3 h), into public/data/gfs/
node pipeline/build-wind.mjs --run 2026113012 # a specific run
node pipeline/build-wind.mjs --hours 0-24/3 --out some/folder --keep 2
```

Needs only Node 18+ (no npm install). It takes about 1 minute and downloads about 430 MB.

## What it does

1. Finds the newest run whose f072 file is already published (`noaa-gfs-bdp-pds.s3.amazonaws.com`, falls back up to 4 runs).
2. For each forecast hour reads the `.idx` file and downloads only the 22 needed GRIB2 messages with HTTP byte ranges
   (list below), about 17 MB per hour instead of the 500 MB file.
3. Decodes them with `lib/grib2.mjs` (our own 150-line pure-JS reader, see below), thins the grid and writes PNGs.
4. Writes `{out}/{run}/{product}_fNNN.png`, `{out}/{run}/meta.json` and `{out}/latest.json` (the manifest the browser loads), then prunes old runs.

### Packing, as found on the real files

GFS 0.25 GRIB2 (both the AWS bucket and the NOMADS filter) is **grid template 3.0, data template 5.3** (complex packing with 2nd order
spatial differencing, 12 to 14 bit groups), no bitmap. No JPEG2000 and no PNG packing, so no native code is needed.
`lib/grib2.mjs` reads 5.0, 5.2 and 5.3. It was checked field by field against `@azohra/meteo.grib` (MIT, itself checked against ecCodes):
largest difference 0.003 Pa, i.e. float32 rounding. It decodes a field in about 45 ms.

## Output (run 2026113018, 25 frames f000..f072 every 3 h, 54.2 MB in total)

Rows run north to south from 90, columns west to east from lon 0 (0..360, wraps). Ranges are fixed (same scale in every run), the manifest lists them
(`range`/`quantum` for the older encodings, `comps` = [{range, pow}] for the new `ch8` one, `hours` when a product has fewer frames than the clock).
`ch8` = one 8-bit channel per value (gray PNG for one value, RGB for two), value = lo + (hi - lo) * (q/255)^pow; pow 2 gives fine steps near zero.
Everything is thinned from the 0.5 degree working grid right after decoding (`step` 2 = 0.5 degree, 4 = 1 degree in `PRODUCTS`).

| product | what | grid | frames | per frame | total |
|---|---|---|---|---|---|
| wind | 10 m wind u, v (-50..50 m/s) | 1 deg | 25 | 74 KB | 1.85 MB |
| temp | 2 m temperature, 16 bit, 0.1 K | 0.5 | 25 | 185 KB | 4.63 MB |
| pressure | sea-level pressure, 16 bit, 0.1 hPa | 1 | 25 | 48 KB | 1.20 MB |
| humidity | 2 m RH | 0.5 | 25 | 148 KB | 3.70 MB |
| cloud | total cloud cover | 0.5 | 25 | 136 KB | 3.40 MB |
| gust | surface gust | 0.5 | 25 | 125 KB | 3.14 MB |
| rain | instant precipitation rate (0..80 mm/h, pow 2) + snow fraction | 0.5 | 25 | 135 KB | 3.37 MB |
| rain3 | 3 h precipitation total ending at the time (0..150 mm, pow 2) + snow fraction | 0.5 | 24 (from f003) | 117 KB | 2.80 MB |
| snowdepth | snow depth (0..5 m, pow 2) | 0.5 | 7 (every 12 h) | 42 KB | 0.29 MB |
| snowlevel | snow level (0..6375 m, 25 m steps, 0 = sea level) | 0.5 | 25 | 76 KB | 1.90 MB |
| feels | feels-like temperature (-70..57.5 C, 0.5 C steps) | 0.5 | 25 | 91 KB | 2.26 MB |
| dewpoint | dew point (same scale) | 0.5 | 25 | 86 KB | 2.15 MB |
| wetbulb | wet-bulb temperature (same scale) | 0.5 | 25 | 77 KB | 1.92 MB |
| visibility | VIS (0..24200 m, pow 2) | 0.5 | 25 | 83 KB | 2.08 MB |
| fog | fog risk 0..100 | 0.5 | 25 | 51 KB | 1.28 MB |
| cloudbase | cloud base above ground (0..8000 m, pow 2) | 1 | 25 | 40 KB | 1.00 MB |
| cape | surface CAPE (0..6400 J/kg, pow 2) | 0.5 | 25 | 91 KB | 2.26 MB |
| thunder | thunderstorm potential 0..100 | 0.5 | 25 | 75 KB | 1.88 MB |
| jet | 250 hPa wind u, v (-100..100 m/s) | 1 | 25 | 66 KB | 1.66 MB |
| z500 | 500 hPa height, 16 bit, 1 m | 1 | 25 | 39 KB | 0.97 MB |
| thick | 1000-500 hPa thickness, 16 bit, 1 m | 1 | 25 | 48 KB | 1.21 MB |
| hdw | Hot-Dry-Windy index (0..1000, pow 2) | 0.5 | 25 | 121 KB | 3.04 MB |
| wbgt | WBGT estimate (0..51 C, 0.2 C steps) | 0.5 | 25 | 80 KB | 2.00 MB |
| stargaze | stargazing quality before night and Moon, 0..100 | 0.5 | 25 | 160 KB | 3.99 MB |
| orog | GFS terrain height, 16 bit, 1 m (static, once per run) | 0.5 | 1 | 145 KB | 0.15 MB |
| | | | | | **54.2 MB** |

Budget: under 70 MB per run. If it must shrink: `stargaze`, `hdw`, `temp` and `humidity` are the heaviest; moving them to 1 degree (`step: 4`) saves about 16 MB,
and `when: (h) => h % 6 === 0` (the browser takes the newest frame at or before the clock time) halves any product.

## Fields pulled from GFS (names as in the `.idx`, instantaneous versions only)

`UGRD/VGRD:10 m above ground`, `TMP:2 m above ground`, `RH:2 m above ground`, `PRMSL`, `GUST:surface`, `TCDC:entire atmosphere`, `CAPE:surface`, `CIN:surface`,
`VIS:surface`, `PRATE:surface` (the `N hour fcst` / `anl` one, not the `0-N hour ave`), `APCP:surface`, `SNOD:surface`, `HGT:0C isotherm`,
`PWAT:entire atmosphere (considered as a single layer)`, `LCDC/MCDC/HCDC` (low, middle, high cloud layer), `UGRD/VGRD:250 mb`, `HGT:500 mb`, `HGT:1000 mb`, `TMP:850 mb`,
`HGT:surface` (orography, f000 only). 22 messages, about 17 MB per forecast hour (about 430 MB per run, 1 minute with 4 downloads in parallel).
Neighbouring messages are fetched with one range request.

Things found on the real files that the reader now handles:
* `SNOD` has a **bitmap** (no value over open sea): `lib/grib2.mjs` now reads bitmaps (missing points come back as NaN; snow depth treats them as 0).
* **APCP restarts every 6 h**: f003 holds 0-3 h, f006 holds 0-6 h, f009 6-9 h, f012 6-12 h, and the `.idx` labels both messages "0-6". The GRIB header (template 4.8, length of
  the time range, now read by `lib/grib2.mjs`) gives the real interval. The 3 h total ending at hour h is the field itself when its interval is 3 h long, otherwise
  APCP(h) minus APCP(h-3) (which starts at the same time); `loadHour` fetches the earlier hour's APCP when needed and fails loudly if the intervals do not line up.
* `PRATE` exists as an instantaneous field at every hour including f000, so the rain layer has a frame for every hour; 3 h totals start at f003.
* `HGT:0C isotherm` is 0 where the whole column is below freezing (seen at Reykjavik and Tromso, T2m -4 C and -11 C): the layers read that as "snow all the way down".

## Derived products (all in `lib/derive.mjs`, pointwise on the 0.5 degree grid; T in C, RH in %, wind in m/s)

* **Dew point** (Magnus, a = 17.625, b = 243.04 C): `g = ln(RH/100) + a*T/(b+T)`, `Td = b*g / (a-g)`. RH floored at 1 %. Agrees with the model's own `DPT` to 0.06 C (checked at 11 places).
* **Wet-bulb temperature** (Stull 2011): `Tw = T*atan(0.151977*sqrt(RH+8.313659)) + atan(T+RH) - atan(RH-1.676331) + 0.00391838*RH^1.5*atan(0.023101*RH) - 4.686035`.
  Valid for RH 5..99 % and T -20..50 C (error under 1 C); RH is limited to that range, result never above T.
* **Feels-like (apparent) temperature**, three regimes blended with smoothsteps:
  * wind chill (NWS / Environment Canada, metric) `13.12 + 0.6215*T - 11.37*V^0.16 + 0.3965*T*V^0.16`, V = 10 m wind in km/h, for T <= 10 C and V >= 4.8 km/h
    (below 4.8 km/h the cooling fades to zero at calm). Weight 1 up to 10 C, fading to 0 at 15 C.
  * heat index (NWS: Rothfusz regression with the two NWS adjustments; the simple Steadman form below an average of 80 F; the NWS switch and the adjustments are faded in
    with a smoothstep so the field has no steps). Weight 0 up to 21 C, 1 from 27 C.
  * in between: Steadman apparent temperature as used by the Australian Bureau of Meteorology, `AT = T + 0.33*e - 0.70*V - 4.00` (e = vapour pressure in hPa, V in m/s, shade, no radiation).
    This is the project's choice for the mild range: a pure "T" there would ignore humid tropical air (Singapore at 25 C and 90 % feels like about 29 C, the heat index is not defined that low).
  The fade bands are ours; the NWS formulas are unchanged inside their own ranges. The result has no steps (largest change 0.16 C per 0.05 C of air temperature in -30..33 C, RH <= 70 %).
* **Cloud base** above ground: `(T - Td) * 125 m` (dry adiabat 9.8 K/km minus the dew point lapse 1.8 K/km = about 8 K/km).
* **Hot-Dry-Windy index** (Srock et al. 2018, NOAA): `HDW = VPD * wind`, `VPD = es(T) * (1 - RH/100)` in hPa, `es = 6.1094*exp(17.625*T/(T+243.04))`, wind in m/s.
  The published index is the maximum over the lowest 500 m; this is the surface version (2 m T and RH, 10 m wind), which reads low in a deep afternoon mixed layer. hPa m/s.
* **WBGT estimate** (outdoors, in sun, light wind): Australian Bureau of Meteorology approximation `WBGT = 0.567*T + 0.393*e + 3.94`, e = RH/100 * es(T) in hPa.
  An estimate: no radiation or wind term, shade is about 2 to 3 C lower. The layer is labelled "estimate".
* **Fog risk index** 0..100 (night and day are not told apart on purpose, it also fires in the afternoon over damp, cold land):
  `100 * s1 * s2 * sqrt(s3)`, `s1` = 1 for T-Td <= 0.5 C falling to 0 at 3 C, `s2` = 1 for 10 m wind <= 2 m/s falling to 0 at 6 m/s, `s3` = 0 at RH 90 % rising to 1 at 98 %.
  A risk index, not a forecast of observed fog (the model cannot resolve valley fog).
* **Thunderstorm potential** 0..100 from CAPE (J/kg), CIN (J/kg, negative) and PWAT (mm): `100 * min(1, (CAPE/4000)^0.6) * (1 - 0.8*clamp((|CIN|-25)/175, 0, 1)) * clamp((PWAT-10)/20, 0.15, 1)`.
  Categories in the popup: under 10 none, 10-25 low, 25-50 moderate, 50-75 high, 75 and above extreme.
* **Snow level** = `max(0, freezing level - 300 m)` (falling snow keeps going about 300 m below the 0 C isotherm before it melts); 0 is shown as "sea level".
* **Rain / snow / mixed** (the `snow fraction` channel of `rain` and `rain3`, 0 = rain, 1 = snow, around 0.5 = mixed, sleet or freezing rain): the smallest of
  freezing level above the ground (1 up to 300 m, 0 from 800 m), 2 m temperature (1 at 0 C, 0 at 3 C) and, where 850 hPa is above ground (terrain < 1400 m), 850 hPa temperature (1 at 0 C, 0 at 2 C);
  2 m below 0 C with 850 hPa above 0 C gives 0.5. Compared with the model's own categorical `CRAIN/CSNOW/CFRZR/CICEP` at f006 where it was raining or snowing:
  when the model says rain I say rain 99 % of the time (12076 points); when it says snow I say snow 81 %, mixed 14 %, rain 6 % (5375 points).
  Snowfall in the popup uses 10 mm of snow per mm of water.
* **Thickness** `HGT:500 mb - HGT:1000 mb` (the 540 dam line is the classic rain/snow guide); the 1000 hPa height is extrapolated below ground over high terrain.
* **Stargazing quality** 0..100 before the night and the Moon (those change by the minute, the browser adds them): `100 * clear * transparency * seeing`,
  `clear = (1-low) * (1-mid) * (1 - 0.6*high)` (thin high cloud blocks stars less, weight 0.6 is a judgement), `transparency = 1 - 0.3*clamp((PWAT-5)/45, 0, 1)`,
  `seeing = 1 - 0.4*clamp((jet-20)/60, 0, 1)` with the 250 hPa wind speed as a seeing proxy. In the browser: darkness from the Sun's height (0 at -6 degrees and above, 1 at -18 degrees, smoothstep;
  the same Sun math as `space.js`), and the Moon (low-precision lunar series, Meeus ch. 47 truncated; illuminated fraction `(1 - cos elongation)/2`; checked against the 2026-03-03 total lunar eclipse = 1.00
  and the 2026-08-12 total solar eclipse = 0.00) takes up to 65 % off when full and high: `score = quality * (1 - 0.65 * illum * clamp(sin(moon height)/0.34, 0, 1))`.

### Point popups and terrain

The popups of Temperature, Feels like, Dew point (and wet bulb), Snow level also fetch one AWS Terrarium DEM tile (zoom 10, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/x/y.png`,
CORS is open: `Access-Control-Allow-Origin: *`; `h = R*256 + G + B/256 - 32768`, bilinear) and the model terrain from `orog.png`, and show the real height, the air temperature there
(`T + 6.5 K/km * (h_model - h_real)`; the dew point uses 1.8 K/km) and, for Snow level, whether the point is above or below the snow level. At 150 m pixels the DEM rounds off sharp peaks (Zugspitze: 2730 m read, 2962 m real).

## Checks (`node pipeline/validate.mjs`, 48 checks, nothing is written)

1. Formulas against published values: heat index (NWS chart: 90 F/60 % = 100 F, 100 F/40 % = 109 F; 95 F/50 % = 105.2 F by hand from the regression), wind chill (Environment Canada chart: -10 C/20 km/h = -18, -20 C/30 km/h = -33),
   dew point (20 C/50 % = 9.3), Stull's own example (20 C/50 % = 13.7), saturation vapour pressure, continuity of the feels-like field, and so on.
2. PNG round trip: the PNGs written by the build are decoded again and compared with the values they were made from; every error is within half a quantisation step.
3. Cities (11 places, f006 = 2026-12-01 00:00 UTC, nearest 0.5 degree node) against Open-Meteo's GFS and MET Norway locationforecast (neither key nor account needed; the script sends a generic User-Agent):
   mean difference T -1.4 C against Open-Meteo (max 5.4 C at Tromso, mountains and fjord inside one 0.5 degree cell; Denver 7.2 against 11.7), dew point -0.7 C (max 5.4, same places),
   freezing level -7 m (max 79 m), CAPE +65 J/kg (max 594, Miami: convection varies a lot between neighbouring nodes), visibility differs in fog (Reykjavik 132 m against 4800 m: the 0.25 degree
   interpolation and the node differ), MET Norway T -0.9 C (max 10.9, Tromso). My Magnus dew point on Open-Meteo's own T and RH differs from its dew point by at most 0.06 C;
   my feels-like on its own inputs differs from its `apparent_temperature` by -0.2 C on average (max 2.9, in hot or damp air where the formulas differ: Steadman against NWS heat index).
4. Rain/snow guess against the model's categorical fields (numbers above).

Known differences: the layers use a 0.5 degree grid (the temperature layer always did), so mountain towns and fjords can be several degrees off; the popup lines with the real elevation are there for that.

## Trying a build before it goes live

```
node pipeline/build-wind.mjs --out pipeline/out/gfs-next --keep 1     # about 1 minute
node pipeline/validate.mjs                                              # the checks above
node pipeline/dev-server.mjs                                            # http://localhost:8962: /data/gfs/* from pipeline/out/gfs-next, everything else from wrangler dev on 8960,
                                                                        # and <script src="/js/layers/indices.js"> added after wind.js in the page
```

## Running it on a schedule

GFS runs at 00, 06, 12 and 18 UTC and is complete about 3.5 h later. Run the job at about 04:35, 10:35, 16:35 and 22:35 UTC.

### A. GitHub Action + R2 (recommended: free, no CPU or memory limits)

```yaml
# .github/workflows/gfs.yml
name: GFS layers
on:
  schedule: [{ cron: "40 4,10,16,22 * * *" }]
  workflow_dispatch: {}
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: node pipeline/build-wind.mjs --out gfs-out --keep 1
      - name: Upload to R2
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          RUN=$(node -p "require('./gfs-out/latest.json').runId")
          for f in gfs-out/$RUN/*.png; do
            npx wrangler r2 object put earthdar-gfs/$RUN/$(basename $f) --file $f --content-type image/png --cache-control "public, max-age=31536000, immutable" --remote
          done
          npx wrangler r2 object put earthdar-gfs/latest.json --file gfs-out/latest.json --content-type application/json --cache-control "public, max-age=300" --remote
```

The manifest is uploaded last, so the site never sees a half-built run. Old runs in R2 can be removed with an R2 lifecycle rule (delete after 2 days).
Then the Worker only has to serve `/data/gfs/*` from the bucket (`serveGfs` in `src/gfs.js`, see below).

### B. Worker cron writing to R2 (`src/gfs.js`)

`updateGfs(env)` in `src/gfs.js` does the same job inside a scheduled Worker, using the same `lib/` code (the PNG deflate goes through `CompressionStream`).
Tested in Node against a fake R2 object: 13 s CPU, 44 s wall time, 18 MB written. Not proven: the 128 MB memory limit and the subrequest count
(about 200 fetches plus 150 R2 writes), and it needs the Workers Paid plan with `cpu_ms` raised. That is why A is the recommendation;
B works if you prefer one moving part.

### C. No R2: commit the PNGs into `public/data/gfs/` and redeploy

Works as is (this is what the dev server does), but it means a deploy of 18 MB four times a day. Not recommended.

## What the site has to add (nothing here touches `worker.js`, `index.html` or `core.js`)

1. `public/index.html`: the script tags after the other layers, `<script src="/js/layers/wind.js"></script>` and, new, right after it `<script src="/js/layers/indices.js"></script>`
   (indices.js needs wind.js first; without the new data it shows the notice "This layer needs the newer forecast data" and the old layers keep working).
2. For options A and B, a bucket and a route:
   ```toml
   # wrangler.toml
   [[r2_buckets]]
   binding = "GFS"
   bucket_name = "earthdar-gfs"
   ```
   ```js
   // src/worker.js
   import { serveGfs } from "./gfs.js";
   // in fetch(request, env), before the 404:
   if (url.pathname.startsWith("/data/gfs/")) return serveGfs(request, env);
   ```
   `public/data/gfs/` must not exist in the deployed assets, otherwise the static file wins over the Worker (the assets binding answers first).
   For option B also add the `[triggers]` cron, `[limits] cpu_ms` and `scheduled()` shown at the top of `src/gfs.js`.
3. Footer / sources page credit: "Weather models: NOAA GFS".

## Updating to the new run format (no wrangler or worker change)

`serveGfs` serves any key under `/data/gfs/`, `latest.json` still carries the manifest, the old six products keep their encodings, so the old and the new site both work with the new data.
1. Build: `node pipeline/build-wind.mjs --out pipeline/out/gfs-next --keep 1` (about 1 minute, 54 MB, 25 frames per product, 570 files).
2. Upload: `node pipeline/upload-r2.mjs pipeline/out/gfs-next` (6 uploads in parallel, manifest last). Each run is now about 570 objects instead of 150; for the GitHub Action the per-file
   `wrangler r2 object put` loop takes correspondingly longer, so call `node pipeline/upload-r2.mjs gfs-out` there instead (it does the same in parallel).
3. Add the `indices.js` script tag to `public/index.html`, deploy the site.
4. Option B (the in-Worker cron, `src/gfs.js`) still runs the same code but there is much more of it (22 fields and about 15 derived grids per hour at 0.5 degree, 17 MB downloaded per hour, 570 R2 writes per run);
   CPU, memory and subrequest counts were not re-measured and the option was never proven, so use the GitHub Action.

## Event pages data (storms and earthquakes)

`.github/workflows/events.yml`, hourly at :23 (storms on hours divisible by 3 and on manual runs; a manual run can re-read everything with "full"):
`node pipeline/events/build-events.mjs [--only storms,quakes] [--out dir] [--upload] [--full]`. Without `--upload` it is a dry run that reads and writes `--out` only.
R2 keys (bucket earthdar-gfs, no expiry rule matches `events/`): `events/storms/index.json`, `events/storms/<year>/<slug>.json` (track `[[lon, lat, kt, mb, time]]`),
`events/quakes/index.json` (with `aliases`, old slug -> new), `events/quakes/e/<slug>.json`. Served only as pages by `src/events-route.js`, never as raw data.
Sources (public domain): NOAA NCEI IBTrACS (ACTIVE every run, last3years when its Last-Modified changes), NOAA NHC ATCF best tracks (`ftp.nhc.noaa.gov/atcf/btk`, files changed in the last 20 days)
and `CurrentStorms.json`, the JTWC RSS and warning texts (active West Pacific, Indian Ocean and Southern Hemisphere storms and their latest position), and USGS FDSN
(`minmagnitude=6` and `minsig=600`, since 2024). A storm record is replaced only by a source that reaches further in time (NHC wins a tie); a storm or quake, once listed, is never removed.


## ECMWF and ICON (the other model sources)

`node pipeline/build-model.mjs ecmwf|icon [--out dir] [--run 2026120712] [--hours 0-72/3] [--keep 2]` writes the same `{run}/{product}_fNNN.png` + `latest.json` as `build-wind.mjs`
(same products, encodings, 0.5 degree working grid, longitude 0..360, north first). `.github/workflows/ecmwf.yml` and `icon.yml` upload them to R2 under `ecmwf/` and `icon/`
(`node pipeline/upload-r2.mjs <out> <prefix>`), the Worker serves `/data/ecmwf/*` and `/data/icon/*`, and the Source cell of the forecast products (`src/products.js`, `MODEL_VIEWS`) lets the visitor choose.
A product a model cannot make is not in its manifest and its view has no such source.

- **ECMWF IFS open data** (CC BY 4.0), 0.25 degree, `ecmwf-forecasts.s3.eu-central-1.amazonaws.com/{date}/{hh}z/ifs/0p25/oper/{date}{hh}0000-{step}h-oper-fc.grib2` + `.index` (JSON lines with `_offset`, `_length`):
  single fields by Range request, about 5 MB per hour. On the server 6.5 to 7 h after the run (+72 h file; the 144 h of the 00 and 12 runs about 7.5 h). Fields: 10u 10v 10fg 2t 2d msl tcc lcc mcc hcc tprate tp ptype sd rsn mucape tcwv,
  and u v 250 hPa, gh 500 and 1000 hPa. Grid 1440 x 721 starting at 180 W (rolled to 0..360 in `ecmwf-core.mjs`). Made: wind, temp, pressure, humidity (from 2t and 2d), cloud, gust (not at +0: the field is empty), rain (tprate), rain3 (tp(h) - tp(h-3)),
  snowdepth (sd * 1000 / rsn), cape (most unstable CAPE, not surface based), jet, z500, thick, feels, dewpoint, wetbulb, cloudbase, fog, hdw, wbgt, stargaze. Snow fraction comes from the precipitation type code. Not made: thunder (no CIN), snowlevel, visibility, orog.
- **CCSDS / AEC** (GRIB2 template 5.42): `lib/aec.mjs`, a pure-JS decoder written from CCSDS 121.0-B-3 (split options, zero blocks, second extension, uncompressed, reference samples, unsigned MSB, block 32, RSI 128). Checked bit for bit against ecCodes 2.50 (Python wheel in a scratch venv):
  70 messages each at +6 h and +72 h (all of 2t, tp, tcc, 10u, 10v, sd, mucape, msl, tprate, ptype, the pressure levels ...) decode to identical float32 values; only the four ocean fields with a bitmap differ, where ecCodes writes 9999 and the reader writes NaN. About 50 ms per 1M-point field.
- **DWD ICON global** (CC BY 4.0), 13 km icosahedral grid (2,949,120 cells, grid template 3.101, also CCSDS), `opendata.dwd.de/weather/nwp/v1/m/icon/p/<VAR>/r/<YYYY-MM-DDTHH:00>/s/PT<hhh>H00M.grib2`, one 3 MB file per variable and hour, on the server about 3 h after the run.
  Cell centres from `CLAT` / `CLON` (`PT000H00M`); `icon-core.mjs` maps them to the 0.5 degree grid by nearest cell (bins of 0.5 degree, 1 s). Variables: U_10M V_10M VMAX_10M (not at +0) T_2M TD_2M RELHUM_2M PMSL CLCT CAPE_ML TOT_PREC H_SNOW (every 12 h).
  Rain rate = TOT_PREC(h) - TOT_PREC(h-1), 3 h total = TOT_PREC(h) - TOT_PREC(h-3); the snow fraction uses the 2 m part of the GFS rule (no freezing level in the surface files). No jet, z500, thick, thunder, snowlevel, stargaze, visibility, orog.
- R2 keeps every run uploaded (the upload script never deletes), as for GFS.
