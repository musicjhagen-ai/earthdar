# Data license and paid-data plan (2026-12-07)

Not legal advice. Built from the three terms audits of 2026-12-06 (`commercial-terms-weather.md`, `commercial-terms-upstreams.md`,
`commercial-terms-other.md`) and the `ads` / `noCommercial` flags in `src/catalog.js`, `src/products.js` and `src/warnings-feeds.js`.
Prices marked (unverified) were not read from the provider's own price page.

Joe's rule (2026-12-07): a grey-area source is fine to use if Zoom Earth or a similar paid/ad-supported site uses it.
Zoom Earth's About page (read 2026-12-07) credits: GFS, DWD ICON, GOES, Meteosat, Himawari, NASA GIBS, NHC, JTWC, NRL, IBTrACS,
NIFC, CIFFC, CEMS, EFFIS, GDACS, NASA FIRMS, OpenStreetMap. Its radar providers are not named on that page.

How the site protects itself today: a page carries ads only when every layer on it has `ads: true`; `noCommercial` pages also lose
the Gear links. So "unclear" layers already sit on ad-free pages. The exposure is the layers flagged `ads: true` that the audit
found unclear (group 1), and free public servers that will throttle us as traffic grows (group 2).

## 1. Flagged ad-safe today, but the audit says unclear: fix before AdSense turns on

| Source | Where | Problem | Action | Cost |
|---|---|---|---|---|
| Buienradar (NL stations) | stations.js | "commercial purposes need permission" | Switch the Dutch stations to KNMI Open Data (CC BY 4.0, license page still to read) | free |
| SEDAC landslide risk | niche.js | old listing forbids commercial use; new one says open | Set `ads: false` now; ask SEDAC; else swap to a NASA/USGS open product | free |
| adsb.lol (flights) | worker.js | ODbL, no commercial statement; 500 requests/day without a key | Email info@adsb.lol for a written OK and a sponsor key | sponsor plan (unverified) |
| CelesTrak (satellites, ISS, passes) | worker.js | no license text, only rate rules | Email T.S. Kelso once; keep caching. Every satellite tracker uses it | free |
| Open Charge Map (EV, not live yet) | transport.js | calls itself non-commercial | Do not turn on; build from OSM charging stations instead (ODbL) | free |
| Overpass (surf-spot build script) | pipeline/waves | main server refuses commercial use | Rebuild from Postpass, as the cameras already do | free |

## 2. Free public servers that will not carry our growth (capacity, not license)

| Service | Trigger to move | Paid or self-hosted option | Cost |
|---|---|---|---|
| LibreWXR public radar API | now: terms say "not commercial-scale traffic" | Write the maintainer; self-host LibreWXR (AGPL, publish our changes) on a small server | about $5-20/mo server (unverified) |
| Photon place search (komoot demo server) | first throttling, or about 5,000 searches/day | Geoapify free plan allows commercial use, 3,000/day (unverified); or self-host Photon | free, then paid tier (unverified) |
| Cloudflare Workers free plan | first day we hit the 100,000 requests/day limit; also needed for lightning | Workers Paid | $5/mo |
| OpenFreeMap, VersaTiles, Mapterhorn tiles | if any closes or asks | Self-host tiles on R2 (VersaTiles asks heavy commercial users to donate or self-host; tell the operator) | R2 storage |
| Nominatim (warnings cron) | only if the cron grows | Photon/Geoapify | free |

## 3. Cleared by the audit or by Joe's rule: can be flagged `ads: true`

- GDACS (Zoom Earth uses it; EU legal notice is CC BY 4.0). Credit "GDACS".
- Singapore rain and air (data.gov.sg Open Data Licence: commercial use stated). Show the source notice and license link.
- UK quakes (BGS, Open Government Licence). UK warnings (Met Office warnings licence: commercial use stated, but credit line,
  issue time, link, unmodified, and our delay under 5 minutes on average, never over 10: check the cache time first).
- Seafloor depth (GEBCO: "free to commercially exploit"). Seafloor surveys (NCEI: "no restrictions", provisional).
- Glaciers (RGI 7, CC BY 4.0, provisional).
- Traffic cameras: only TfL and DriveBC, with Digitraffic, Hong Kong and Singapore already OK. The page stays ad-free until the
  unclear cities are split off or removed (group 5).
- Australia fires: NSW, Victoria, Queensland are CC BY. Western Australia is unclear: split it off, then flag the rest.

## 4. Forbidden without a license: keep ad-free, or pay, or drop

| Source | Rule | Options |
|---|---|---|
| Hong Kong Observatory (rain nowcast, warnings) | commercial use needs written authorisation | Ask HKO in writing; until then no ads and no Gear links on those pages (already so) |
| Canada tides (CHS) | non-commercial only | CHS licence, about $25 per station per year (unconfirmed), or WorldTides API from $0.99/mo (unverified), or drop |
| NZTA cameras | no commercial use | Ask NZTA; else remove the New Zealand cameras when the camera page gets ads |

## 5. Unclear: one email each, keep ad-free until answered

MeteoAlarm (34 European warning feeds: EUMETNET Executive Director; this is the biggest one, it decides whether World Warnings
can carry ads), NDMA India alerts, WMO Alert Hub countries (per country), Western Australia fires, PSK Reporter (radio spots),
Launch Library 2 (launches), IGRAC aquifers (2025 edition is CC BY-SA), Caltrans, CHP, Austin and Calgary cameras,
White Christmas outside the US (GHCN-D; CC0 per the AWS registry, no NCEI page says it).

## 6. Paid data we may want later (not a license problem today)

- Lightning: no free ad-safe feed exists. Needs Workers Paid first; a commercial feed is the only route (price not researched).
- Global rain radar beyond what LibreWXR covers, or guaranteed uptime: self-hosted LibreWXR first, a commercial radar API second.
- Open-Meteo: free API is non-commercial. It is used only in a manual test script; never wire it into the site without a paid plan.
- Forecast models: GFS is public domain. ECMWF open data is CC BY 4.0 and DWD ICON is open (Zoom Earth uses ICON): both are free upgrades.

## Order of work

1. Group 1 code fixes (Buienradar to KNMI, landslide flag, surf-spot build): half a day, free.
2. Emails Joe sends (drafts can be written for him): LibreWXR, adsb.lol, EUMETNET/MeteoAlarm, CelesTrak, HKO. Then the rest of group 5.
3. Group 3 flag changes, each with its credit line checked on the page.
4. Workers Paid ($5/mo) on the first day near the free limit, or when lightning is wanted.
5. Self-host LibreWXR and place search when the maintainers' answers or throttling call for it.

Budget if every paid step were taken today: about $10-30 a month (Workers Paid, one small server), plus optional CHS tides.

## Decisions and findings, 2026-12-07 (later the same day)

Joe's calls: satellites (CelesTrak), surf spots and EV chargers: no action. Hong Kong, Canada tides, New Zealand cameras: keep as they are
(ad-free pages), no letters. LibreWXR: Joe wrote the maintainer, no reply yet; self-host when traffic is significant. Photon: stay until it
throttles, then Geoapify. Workers: stay on the free plan.

Done in code: landslide page carries no ads (`noAds: true` on the page; the layer stays usable elsewhere). Flagged ad-safe: GDACS, Singapore
rain and air, UK quakes, seafloor depth, seafloor surveys, glaciers. Flights: `src/quota.js` counts the requests that really reach adsb.lol
per UTC day (R2 `quota/adsb/<day>.json`) and mails the owner once at 400, with the permission letter ready to send.

Research (three agents, pages read 2026-12-07):
- MeteoAlarm: 44 national weather services (government agencies); run for EUMETNET by GeoSphere Austria. Terms section 5: reuse "under terms
  equivalent to" CC BY 4.0, no commercial restriction. Its own consumer list names AccuWeather, Google, Apple, Amazon, Microsoft, The Weather
  Channel, Meteoblue, Foreca. Conditions: credit "EUMETNET - MeteoAlarm" (or the national service), issue time, link to meteoalarm.org,
  under 5 minutes behind on average and never over 10, the unmodified warning shown, and the time-delay disclaimer. Optional: register as a
  redistributor at meteoalarm@geosphere.at. NOT yet flagged ad-safe: the conditions must be checked on the page first.
- KNMI: dataset "10-minute-in-situ-meteorological-observations", CC BY 4.0. The JSON route (EDR API) needs a free registered key
  (1,000 requests an hour); the keyless route is NetCDF files. Waits for Joe's key (Worker secret KNMI_KEY).
- adsb.lol: no key 500 a day per IP; free "adhoc" key 1,000 a day (request form at adsb.lol/mmb); sponsor plans to 360,000 a day, prices
  not published. No statement on commercial use.
- Geoapify free plan: 3,000 requests a day, 5 a second, commercial use allowed, "Powered by Geoapify" credit; first paid tier $59 a month.
- Competitors (Windy, Ventusky, RainViewer, nullschool, Meteoblue, Windfinder, Weather Underground, Xweather, Apple WeatherKit, meteo365,
  AQICN, Zoom Earth): all build on national agencies, NOAA/ECMWF/DWD models, GOES/Meteosat/Himawari and OpenStreetMap. Credited by at least
  one: MeteoAlarm, GDACS, EFFIS, WMO Severe Weather Information Centre, KNMI, FIRMS, CAMS. Credited by none found: Hong Kong Observatory,
  Canadian tides, road-agency cameras, PSK Reporter, Launch Library 2, adsb.lol. Ideas from them: DWD ICON and ECMWF open data as a
  second forecast model; national radars taken directly (what RainViewer, Windy and Ventusky do); xTide-style computed tides for Canada.

## Round 3, 2026-12-07 (evening)

Done: MeteoAlarm (34 feeds) and AEMET flagged ad-safe, World Warnings carries ads; the warning detail shows the national service, "Issued",
the MeteoAlarm source and time-delay notice and the meteoalarm.org link. Open: MeteoAlarm asks for under 5 minutes behind on average and
never over 10; our cron reaches a feed every 8 to 20 minutes (8 feeds a minute on the free Workers plan). Workers Paid ($5 a month) lifts
that limit. Flights: hidden tabs stop asking, and the radius goes in steps of 25 nm so viewers share cached answers.
Search tab: the 7-day prediction is replaced by one next-day guess (newest day plus the average daily change of the last 7 days).

Flights, other free sources: OpenSky, adsb.fi and airplanes.live forbid ad-supported use on their free tiers (earlier audit). The big sites
run their own receiver networks. adsb.lol gives a feeder key (7,200 requests a day, free) to anyone who runs a receiver: a USB radio
dongle and antenna on a Raspberry Pi or an always-on PC.

Forecast models (licenses read 2026-12-07): ECMWF open data is CC BY 4.0, "may be redistributed and used commercially"; 0.25 degrees,
four runs a day, single variables by byte range from the .index file; packed with CCSDS, which our own GRIB reader (pipeline/lib/grib2.mjs)
does not read, so the Action needs ecCodes to repack. DWD ICON: CC BY 4.0 only; new path layout /weather/nwp/v1/m/<model>/p/<VAR>/r/<run>/s/PT###H00M.grib2;
global grid is icosahedral (needs remapping, CLAT/CLON files given), ICON-EU has a regular grid at 6.5 km. Build order: ECMWF first
(same grid as GFS), ICON-EU second, ICON global last. Not started.

Tides: XTide adds up harmonic constituents per station; its US data is public domain, its other stations non-commercial. Open routes for
computed tides anywhere: EOT20 (CC BY 4.0, 1/8 degree, 17 constituents), FES2014/FES2022 (AVISO: "for all purposes (scientific, commercial)"),
TICON-4 tide-gauge constants (mostly CC BY 4.0, a few NC). TPXO needs a commercial license. CHS licence condition 4 does bar commercial
derivative products. Not started.
