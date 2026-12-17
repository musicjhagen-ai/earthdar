# Claim table: librewxr-radar-nowcast

Note: quotes marked (p) are the exact wording of the page as returned by the fetch tool, which was sometimes a summary; those are paraphrases of the page, not verbatim.

| claim as written | source URL | supporting quote (max 15 words) |
|---|---|---|
| Created by Joshua Kimsey | https://librewxr.net | "© 2026 Joshua Kimsey" |
| Stand-in for Rain Viewer v2 API | https://github.com/JoshuaKimsey/LibreWXR | "drop-in replacement for the Rain Viewer API" |
| Public server data CC-BY-4.0 | https://github.com/JoshuaKimsey/LibreWXR | "public server, api.librewxr.net, is listed as CC-BY-4.0" (p) |
| US from MRMS, Iowa Environmental Mesonet NEXRAD fallback | https://librewxr.net | "NCEP MRMS (default), IEM NEXRAD (fallback)" (p) |
| Canada from ECCC GeoMet | https://librewxr.net | "ECCC MSC GeoMet radar" (p) |
| OPERA via MeteoGate, 184 radars, 27 countries | https://librewxr.net | "EUMETNET OPERA via MeteoGate (184 radars, 27 countries)" |
| Italy's composite takes precedence over OPERA | https://github.com/JoshuaKimsey/LibreWXR | "DPC Italy 'wins precedence over OPERA wherever it covers.'" (p) |
| El Salvador, Taiwan, Japan, Malaysia, Philippines radar; Israel in repository | https://librewxr.net ; https://github.com/JoshuaKimsey/LibreWXR | "MARN/SNET El Salvador radar" ; "DPC Italy, IMS Israel: 5-minute cadence" (p) |
| Reflectivity decoded to dBZ, palette working backward | https://github.com/JoshuaKimsey/LibreWXR | "palette reverse-engineering for ECCC" (p) |
| Tiles drawn on request with smoothing, noise floor, speckle removal | https://github.com/JoshuaKimsey/LibreWXR | "zoom-adaptive Gaussian smoothing, a configurable dBZ noise floor, and speckle removal" (p) |
| MRMS every 2 minutes; others 5 or 10 minutes; service 10-minute clock | https://github.com/JoshuaKimsey/LibreWXR ; https://librewxr.net | "MRMS: 2-minute cadence" (p) ; "10-min refresh cadence" |
| Global RRQPE fills pixels no radar claims; 0.04 degrees; 60S-70N; IR-based, not radar-grade | https://github.com/JoshuaKimsey/LibreWXR ; https://librewxr.net | "an IR-based estimate" and not radar-grade (p) ; "NOAA RRQPE observed precipitation (60°S–70°N)" |
| ECMWF base layer, models | https://github.com/JoshuaKimsey/LibreWXR | "chain order is HRRR, HRDPS, DINI, ICON-EU... all over ECMWF IFS" (p) |
| Nowcast 60 min, optical flow, six frames, blends with model, pure model beyond 60 min, experimental | https://github.com/JoshuaKimsey/LibreWXR | "60-minute short-range forecast by extrapolating recent radar forward using optical flow" |
| 1935 Watson-Watt proposed radar and produced equipment same year | https://training.weather.gov/nwstc/NEXRAD/RADAR/Section1-1.html | "went on to produce successful equipment in the same year" |
| WWII precipitation appeared on radar displays | https://training.weather.gov/nwstc/NEXRAD/RADAR/Section1-1.html | "precipitation presented targets on radar displays" |
| 1942 Navy gave 25 surplus radars to the Weather Bureau; start of system | https://www.weather.gov/about/radar | "U.S. Navy gave 25 surplus radars to the Weather Bureau" (p) |
| WSR-57 in service beginning 1959 | https://training.weather.gov/nwstc/NEXRAD/RADAR/Section1-1.html | "placed in service beginning in 1959" |
| 1974 NWS and Air Force began WSR-74 purchase and installation | https://training.weather.gov/nwstc/NEXRAD/RADAR/Section1-1.html | "began the purchase and installation of the WSR-74" |
| MRMS about 180 radars | https://repository.library.noaa.gov/view/noaa/15285/noaa_15285_DS1.pdf | "MRMS currently integrates about 180 operational radars" |
| MRMS operational at NCEP 2014 | https://www.nssl.noaa.gov/projects/mrms/ | "Deployed operationally in 2014 at the National Centers for Environmental Prediction" (p) |
| OPERA data center producing network-wide composites since 2011 | https://www.mdpi.com/2073-4433/10/6/320 | "OPERA Data Centre... was created in 2011" (p) |
| As of Jan 1, 2026 Rain Viewer restricted free API; zoom 7; no satellite/forecast/lightning | https://github.com/JoshuaKimsey/LibreWXR | "recently (as of January 1st, 2026) restricted their free API tier" |
| LibreWXR zoom up to 12 | https://github.com/JoshuaKimsey/LibreWXR | "zoom 12 (configurable)" (p) |
| No launch date stated; 2026 copyright | https://librewxr.net | "Launch date and project history: not stated" (p) |
| Earthdar loop: last 2 hours, 30-minute forecast, ~10 min frames, up to 16 frames | content/copy/radar.json (Earthdar) | "The loop holds up to 16 frames: the recent past plus the forecast frames." |
| Earthdar forecast is 30 min; LibreWXR can forecast 60 | content/copy/radar.json ; https://librewxr.net | "30-minute forecast" ; "60-minute nowcast" |
| Radar exists only in US, Canada, Central America, Europe, Taiwan, Japan, SE Asia, Israel | https://github.com/JoshuaKimsey/LibreWXR | "Radar exists only in the US, Canada, Central America" (p) |
| Satellite imagery hourly, delayed | https://github.com/JoshuaKimsey/LibreWXR | "Satellite is hourly, not real-time, with tens of minutes of latency" (p) |
| Nowcast less reliable for fast-developing storms | https://github.com/JoshuaKimsey/LibreWXR | "less reliable for fast-developing convection" |
