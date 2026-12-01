# Competitor layer and feature inventory (earthdar.com)

Date: 2026-11-30. Sources: live fetches of Zoom Earth, Ventusky, Windy (overlay menu, app listing), nullschool repo; remainder from known public product features (not re-verified page by page). Competitor key:
WN=Windy, ZE=Zoom Earth, VT=Ventusky, NS=earth.nullschool, MR=MyRadar, MB=Meteoblue, FR=Flightradar24, FA=FlightAware, AF=adsb.fi/ADSBx/tar1090, MT=MarineTraffic, VF=VesselFinder.
Priority: P1 = most users expect, P2 = strong differentiator, P3 = niche.

## Weather
| Layer | Offered by | Pri |
|---|---|---|
| Precipitation radar (live loop, past 1-3 h, nowcast) | WN, ZE, VT, MR, MB, RainViewer | P1 |
| Satellite IR / visible / true color (GOES, Meteosat, Himawari) | WN, ZE, VT, NS(limited) | P1 |
| Wind (animated particles) + gusts | WN, VT, NS, ZE(fcst) | P1 |
| Temperature / feels-like | WN, VT, NS, MB | P1 |
| Clouds (cover, low/mid/high, cloud tops) | WN, VT, MB | P1 |
| Pressure (isobars, H/L) | WN, VT, NS, MB | P2 |
| Rain/snow accumulation, precip type | WN, VT, MB | P2 |
| Humidity, dew point | WN, VT, NS | P2 |
| CAPE / thunderstorm index, lifted index | WN, VT, MB | P2 |
| Visibility, fog | WN, MB | P2 |
| Snow cover / snow depth | WN, VT, MB | P2 |
| Freezing level, 0C isotherm | WN, MB | P3 |
| Upper-air winds by altitude (850/500/300/250 hPa), jet stream | WN, NS | P2 |
| Aviation: turbulence, icing, cloud base/tops, METAR/TAF | WN, MB | P3 |
| Severe weather warnings (NWS, MeteoAlarm, etc.) | WN, MR, ZE(limited), MB | P1 |
| Multiple forecast models (ECMWF, GFS, ICON, GEM, NAM, HRRR, AROME) | WN, VT, MB | P2 |
| Weather station observations (METAR, personal stations) | WN, MR, MB | P2 |
| Point forecast (hourly/daily, meteogram, wind rose) | WN, VT, MB, ZE | P1 |
| Hail / tornado / storm-cell tracks | MR, RadarScope, MB | P3 |

## Hazards
| Layer | Offered by | Pri |
|---|---|---|
| Earthquakes (live, magnitude/age filter, shake map, depth) | USGS, EMSC, VolcanoDiscovery, WN(limited) | P1 |
| Tropical cyclones (tracks, cone, forecast, intensity) | ZE, WN, NHC, Cyclocane, Tropical Tidbits | P1 |
| Hurricane model spaghetti plots / ensembles | Cyclocane, Tropical Tidbits, WN | P2 |
| Lightning strikes (live) | Blitzortung, LightningMaps, WN, MR | P1 |
| Wildfire: active fire hotspots (VIIRS/MODIS) | NASA FIRMS, ZE, WN, Watch Duty | P1 |
| Wildfire perimeters, evacuation zones, incident notes | Watch Duty, InciWeb, FireSmoke | P2 |
| Fire danger index | WN, EFFIS, GWIS | P3 |
| Volcano activity / eruptions / ash (VAAC) | VolcanoDiscovery, Smithsonian GVP, USGS | P2 |
| Tsunami alerts/warnings | PTWC, NWS, EMSC | P2 |
| Floods / flood warnings | GloFAS, USGS WaterWatch, NWS, WN | P2 |
| Landslides, hazards feed (GDACS, ReliefWeb, NASA EONET) | GDACS | P3 |
| Drought | WN, US Drought Monitor | P3 |
| Heat index / heat waves / wet bulb | WN, MB | P3 |
| Smoke / dust plumes | WN, FireSmoke | P2 |
| Sea ice / glaciers | NSIDC, Copernicus | P3 |

## Transport
| Layer | Offered by | Pri |
|---|---|---|
| Live flights (ADS-B, aircraft icon rotation, trails) | FR, FA, AF, WN(some) | P1 |
| Flight details (route, type, reg, altitude/speed, photo) | FR, FA, AF | P1 |
| Filters (airline, type, altitude, military, emergency squawk) | FR, AF, FA | P2 |
| Airports (arrivals/departures, delay map) | FR, FA | P2 |
| Playback / history | FR(paid), AF (ADSBx), FA | P3 |
| Military / special aircraft | AF/ADSBx | P2 |
| Ships (AIS live, vessel type color, trails) | MT, VF | P1 |
| Vessel details, ports, port calls | MT, VF | P2 |
| Trains (live positions, per-country) | OpenRailwayMap, RailRadar, Swiss/UK apps | P3 |
| Public transit / buses | Per-city apps | P3 |
| Road traffic | Google/Waze | P3 |

## Space
| Layer | Offered by | Pri |
|---|---|---|
| Day/night terminator, sun/moon sub-points | timeanddate, many | P1 |
| Aurora forecast oval (NOAA OVATION), Kp | SpaceWeatherLive, SWPC | P1 |
| Space weather (solar wind, flares, X-ray, Kp) | SpaceWeatherLive, SWPC | P2 |
| Satellite tracking (ISS, Starlink, TLE-based, passes) | n2yo, Stuff in Space, Heavens-Above | P1 |
| Visible pass predictions for location | Heavens-Above, n2yo | P2 |
| Moon phase / sun-moon rise/set | timeanddate | P2 |
| Meteor showers / fireballs | AMS, NASA | P3 |
| Near-Earth objects / asteroids | NASA CNEOS, Eyes on Asteroids | P3 |
| Space debris, launch schedule | Stuff in Space, NextSpaceflight | P3 |
| Night lights, light pollution | lightpollutionmap | P3 |

## Ocean / Water
| Layer | Offered by | Pri |
|---|---|---|
| Waves (height, period, direction), swell | WN, VT, NS, Surfline, MB | P1 |
| Sea surface temperature | WN, NS, VT | P1 |
| Ocean currents | NS, WN | P2 |
| Tides (stations, charts) | WN, tide sites, NOAA | P2 |
| Surf spots forecast, ratings, cams | Surfline, Magicseaweed, WN | P2 |
| Storm surge | NHC, WN | P3 |
| River gauges (stage/flow) | USGS WaterWatch, NWS AHPS | P2 |
| Flood forecast | GloFAS, NWS | P2 |
| Ocean chlorophyll / ocean color, ice | NS(ocean overlays), NASA Worldview | P3 |
| Buoys (NDBC) | NOAA, WN | P2 |

## Environment / Air
| Layer | Offered by | Pri |
|---|---|---|
| Air quality AQI / PM2.5 (stations + model) | IQAir, AQICN, PurpleAir, WN, NS | P1 |
| Pollutants: NO2, O3, SO2, CO, dust | WN, NS (CAMS) | P2 |
| UV index | WN, VT, MB | P2 |
| Pollen | WN, MB | P2 |
| CO2 / methane / aerosols | NS | P3 |
| Forest cover loss, tree cover | Global Forest Watch | P3 |
| Snow/ski conditions | OnTheSnow, WN | P3 |
| Radiation (Safecast) | Safecast | P3 |

## Other
| Layer | Offered by | Pri |
|---|---|---|
| Live webcams | WN (~67k), Windy Webcams, EarthCam | P1 |
| Search (place names, coordinates) | all | P1 |
| Time zones overlay / world clock | timeanddate | P3 |
| Electricity grid (carbon intensity, generation mix) | Electricity Maps, GridStatus | P3 |
| Power outages (US) | PowerOutage.us | P3 |
| Measure distance/area, coordinates | ZE, WN, VT | P2 |
| Basemaps: satellite imagery, terrain, dark, political | WN, ZE | P1 |
| Globe vs flat map projection (many projections) | NS, WN(3D), ZE | P2 |
| Political borders, city labels | all | P2 |

## UX features users love
- Time scrubbing: timeline slider, play/pause, speed, past radar + forecast hours, jump to now (WN, ZE, VT, MR).
- Click/tap anywhere for point forecast popup with all layer values (WN, NS, VT).
- Animated particle flow for wind/currents (NS, WN) and smooth radar interpolation.
- Fast global search and "my location" button; geolocation default view.
- Shareable deep links: full state (layer, time, zoom, location) in URL hash (NS, WN).
- Units toggle per quantity (C/F, km/h-mph-kt-m/s, hPa-inHg, mm-in), saved.
- Favorites/pins/saved locations and multiple points compared.
- Alerts and push/email notifications (MR, WN, Watch Duty); severe-weather banners.
- Model comparison (side by side or switch ECMWF/GFS/ICON) and ensemble spread.
- Meteogram / cross-section / sounding (skew-T) tools (WN, MB).
- Embeddable widgets and iframes; public API (WN, RainViewer).
- PWA / installable, offline shell, mobile-first touch UI (WN, ZE, MR).
- Keyboard shortcuts (NS arrows, WN hotkeys), URL-driven history/back button.
- Clean dark UI, no ads/popups, color legend with draggable scale, adjustable legend range.
- Layer opacity, multiple layers stacked at once (WN overlay + radar + lightning).
- Auto-refresh with "updated X min ago" and data source credit per layer.
- Filters on live feeds (quake magnitude/age, flight altitude/airline, vessel type).
- Click an object (plane/ship/quake/storm) for detail card with photo/history/link.
- Fullscreen, screenshot/export, GIF or video export of animations (ZE, WN premium).
- Measure tools, coordinate readout, cursor-position value readout (NS).
- Languages and accessibility (color-blind palettes, reduced motion).

## Gaps competitors leave (opportunity)
No single free ad-free site combines weather + live hazards + flights + ships + space in one map with shared timeline; most paywall model comparison, history playback, alerts, and export.
