# Rain soon (nowcast): how it works and how good it is

Files: `public/js/nowcast-math.js` (all math), `public/js/nowcast-worker.js` (Web Worker), `public/js/layers/nowcast.js` (layer, dock, popup).
Written 2026-11-30. The numbers below were measured that day on live LibreWXR tiles.

## 1. What a radar pixel means (verified)

Sources read: LibreWXR `src/librewxr/colors/color_table.csv`, `colors/schemes.py`, `tiles/renderer.py`, `docs/configuration-reference.md`; checked against real tiles (scheme 2 and scheme 255 of the same tile, pixel by pixel).

- LibreWXR keeps one byte per pixel: `v = int((dBZ + 32) * 2)`, so `dBZ = v / 2 - 32`. Under the noise floor (default 10 dBZ, v = 84) the pixel is transparent.
- Scheme 255 ("Raw") paints `R = G = B = v`. Scheme 2 ("Universal Blue") looks `v` up in a table with 1 dBZ rows, but the table only changes color every 5 dBZ from 10 dBZ up:
  - rain: 10 `88ddee`, 15 `0099cc`, 20 `0077aa`, 25 `005588`, 30 `ffee00`, 35 `ffaa00`, 40 `ff7700`, 45 `ff4400`, 50 `ee0000`, 55 `990000`, 60 `ffaaff`, 65 `ff77ff`, 70 `ff44ff`, 75 `ff00ff`, 80 `aa00aa`
  - snow (the `_1` in `1_1`): 10 `bfffff`, 15 `9fdfff`, 20 `7fbfff`, 25 `5f9fff`, 30 `4f8fff`, 35 `3f7fff`, 40 `2f6fff`, 45 `1f5fff`, 50 `0f4fff`, 55 `003fff`, 60 `002fff`, 65 `001fff`, 70 `000fff`, 75 `0000ff`
- The `1_1` smooth flag blurs the colored picture, and the PNG stores colors premultiplied by alpha (a `88ddee` pixel at alpha 206 is stored as `6eb2be`). The decoder un-premultiplies (`c * 255 / a`), matches the nearest table color, and multiplies the rate by `a / 255` (how much of the blur was echo).
- Some tiles are 8-bit RGBA, some are palette PNGs with a transparent index. `decodePNG` reads both (own reader on `DecompressionStream`, so no canvas premultiply loss).
- dBZ to rain rate: Marshall-Palmer `Z = 200 R^1.6`; snow colors use `Z = 1780 R^2.21`. 10 dBZ = 0.15 mm/h, 20 = 0.65, 30 = 2.7, 40 = 11, 50 = 48. Scheme 2 pixels are placed at the middle of their 5 dBZ bin (12, 17, 22 ...).
- Scheme 255 cannot tell snow from rain, so in snow areas its mm/h are rain-equivalent (too high). Scheme 2 does not have that problem. Only scheme 2 tiles are what the Radar layer already has cached.

## 2. Method

1. Tiles: the viewport plus a margin, at the map's zoom capped at 6, lowered until at most 20 tiles (`planDomain`). Same URL as the Radar layer: `host + path + /512/{z}/{x}/{y}/2/1_1.png`, so the browser cache is reused. The newest 4 observed frames (10 min apart) are used.
2. Grid: each tile becomes 256 x 256 cells (2 x 2 radar pixels averaged in rain-rate space). At z5 a cell is about 3.5 to 5 km, at z6 about 1.7 to 2.5 km.
3. Motion: block matching on a 3-level pyramid (blocks of 64 cells every 16 cells, 3 frame pairs summed, level 4x search +-5, level 2x refine +-2, parabola for sub-pixel), outliers dropped against the median of their 5 x 5 neighbours, gaps filled by diffusion (global mean as the last fallback), one smoothing pass. Pure JS, about 1.7 s for 20 tiles in the worker. The task suggested Lucas-Kanade or block matching: block matching was used because rain fields are blobby with sharp edges, where it is more robust than a gradient method.
4. Advection: backward semi-Lagrangian. For each lead time the origin of every point is traced back through the flow in 5 minute steps on the coarse lattice (RK2), then the newest frame is sampled once with bilinear interpolation. One sample, not repeated advection, so peaks are not smeared by accumulated interpolation. Then a lead-dependent box blur (positional uncertainty `1.5 km + 0.10 km per minute of lead`) and a mild decay (`exp(-lead/720 min)`, 15% over 2 h).
5. Frames: 13 steps, now + 0, 10, ... 120 min. "Now" is the newest radar frame moved forward by its age (radar frames are typically 5 to 15 minutes old), so every slider position is a real clock time.
6. Point query: the same flow, integrated per minute from the clicked spot (RK2, 1 minute steps), sampling the newest frame at the origin and on a ring of 8 points of radius `sigma(lead)`. Rain "at a minute" means the share of ring points with at least 0.1 mm/h (after decay) is 50% or more. Output: Rain starts in N min / Raining now, ends in N min / Raining now, no end in the next 2 h / Dry for 2 h+, peak mm/h with a word (light under 2.5, moderate under 7.6, heavy, violent), bars every 5 minutes, drift direction and speed.

## 3. Hindcast: is it better than persistence?

Method: 6 regions (Europe, eastern US, Japan, Brazil, SE Asia, eastern Australia), z5, 4 to 5 tiles wide, the 11 rendered past frames. For every origin with 4 frames behind it the forecast is made from those frames only and compared with the frame that really came 10 ... 60 minutes later, on cells where the forecast had data (not rain advected in from outside the area). "Persistence" = the newest frame unchanged. CSI = hits / (hits + misses + false alarms); thresholds 10 dBZ (0.15 mm/h) and 20 dBZ (0.65 mm/h). Mean over the 6 regions (each region weighs the same). 5 to 9 origins per region, 2 to 10 million cells per lead.

Final configuration, color scheme 2, with blur and decay ("nowcast"), against persistence:

| lead | CSI 10 dBZ nowcast | persistence | CSI 20 dBZ nowcast | persistence | Pearson (dBZ) nowcast | persistence |
|---|---|---|---|---|---|---|
| +10 min | 0.765 | 0.703 | 0.699 | 0.607 | 0.925 | 0.875 |
| +20 min | 0.688 | 0.599 | 0.601 | 0.485 | 0.881 | 0.797 |
| +30 min | 0.632 | 0.536 | 0.527 | 0.416 | 0.840 | 0.740 |
| +40 min | 0.585 | 0.493 | 0.469 | 0.371 | 0.800 | 0.697 |
| +50 min | 0.548 | 0.459 | 0.425 | 0.338 | 0.766 | 0.661 |
| +60 min | 0.518 | 0.431 | 0.393 | 0.310 | 0.740 | 0.629 |

At +30 min: POD 0.80 against 0.70, false alarm ratio 0.25 against 0.31, frequency bias 1.08. Better than persistence in every region at every lead (CSI 10 dBZ, +30 min: Europe 0.641 vs 0.550, eastern US 0.721 vs 0.609, Japan 0.550 vs 0.445, Brazil 0.558 vs 0.470, SE Asia 0.639 vs 0.563, Australia 0.685 vs 0.582).

Findings that shaped the settings:
- Using 3 frame pairs (4 frames) for the motion beat 1 pair or 2 pairs; 5 or 6 frames were worse (the motion changes). Less smoothing of the motion lattice was better. Reaching 0.75 against 0.727 persistence at +10 min needed this; with 2 pairs and heavier smoothing Europe alone was below persistence at +10.
- Rain neither fades nor grows on average in 2 h (rate bias without decay 1.00 to 1.03), so the decay is deliberately weak. A 240 minute decay lowered CSI and put the rate bias at 0.8.
- The lead-dependent blur improves CSI by 0.01 to 0.02 and Pearson by 0.02 at +30 to +60 min.
- Raw scheme 255 gives practically the same skill (CSI 10 dBZ +30 min 0.635 against 0.632; 20 dBZ 0.552 against 0.527). Not worth the extra tile downloads, so scheme 2 stays the default (`NowcastMath.CFG.scheme`).
- Point-level reliability (random dry spots, same 6 regions): a predicted "Dry for 2 h+" stayed dry for the next 60 minutes 99.1% of the time (6,484 cases). A predicted "Rain starts in 10 to 30 min" really had rain at that spot within the prediction plus 25 minutes 61% of the time (150 cases; timing error median 6 min, 80% within 12 min). For 30 to 60 min: 43% (91 cases; median 12, 80% within 24). Observed frames are 10 minutes apart, so timing is only resolved to 10 minutes. These are the numbers behind the confidence line "good to +30 min, fair to +60, low after" and the timing margin `4 min + 0.4 per minute of lead, at most 30`.

Weak spots: new storms that form (nothing to move), storms that die, rain that curves (one translation per area), small cells under one grid cell, convective rain in a 10 minute sampling, and a 5 dBZ-wide color table in scheme 2. Satellite-derived areas (the global fill) are smoother and move less reliably than ground radar. The forecast says nothing about rain the radar does not see.

Reproduce: from the browser, `await Earthdar.nowcast.hindcast()` (runs in the worker on the area on screen, returns the rows). In Node, `require("public/js/nowcast-math.js")` works the same (`hindcast(fields, W, H, opts)`).

## 4. Cost

20 tiles at most per frame, 4 frames, so at most 80 tile requests the first time, none when the Radar layer already has them (same URLs, `max-age=300`). Rebuild only when the view leaves the computed area or changes tile zoom, or a newer radar frame appears (checked every 5 minutes against `/api/radar/maps`, which the Worker caches for 120 s). Build time 1.5 to 3 s with cached tiles (worker), memory about 20 MB for 13 frames.

## 5. Worker (Cloudflare) route: not needed

Everything runs in the browser from the existing `/api/radar/maps` and `/api/radar/tile/...` routes. If the load ever matters, a possible later addition (do not build now): a scheduled job that computes the flow once per radar frame for a few big regions and serves it as a small JSON (`/api/nowcast/flow?z=4`), so phones skip the motion search. The tile proxy already allows scheme 255 paths if the raw input is ever wanted.
