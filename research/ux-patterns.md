# Map page UX: what competitors do, where Earthdar breaks expectations, redesign spec

Date: 2026-12-01. Method: each site opened at 1400x850 and 375x812 and used (layer switching, play, click on the map, menus). Screenshots are in `research/ux/` (`<site>-d.png` desktop, `-m.png` phone, `-click-` = after clicking the map). "Observed" = seen in those screenshots or in the page's controls today; "known" = from product knowledge, not re-checked (marked K). Not testable: MyRadar (the web site is a marketing page, the map is app-only); Flightradar24 and airplanes.live block automated browsers with a human-check page (not bypassed), so FR24 was read in the Browser pane by hand at a narrow and a medium width only (no saved shot); NHC blocks scripted requests (read by hand).

Joe's brief: "make sure a user feels right at home. clicking buttons shouldn't be confusing and the way the interface works should feel familiar."

## 1. Competitors, one table each

### Windy (windy.com) — the benchmark for weather maps
| Part | What it does |
|---|---|
| Layer picker | Vertical list of 10 round-thumbnail chips on the RIGHT edge (Weather radar, Satellite, Wind, Rain/thunder, Temperature, Hurricane tracker, Clouds, Waves, Rain accumulation, Thunderstorms) + "More layers..." + Altitude. Menu button (top right) opens a right-hand panel: categories, thumbnail grid, "Search layers", "Arrange layers", Favorites, Alerts, Settings. One layer at a time; extras (pressure lines, particle animation) are two small toggles above the legend. Phone: round red menu button bottom-right opens the same panel with category chips (All, Wind, Temperature, ...), "Display more layers (49)", an altitude slider, "Display on map" toggles. |
| Time | Bottom edge, big round play button at the far left, day strip (Tue 1 ... W 16) as the scrubber, a "4 PM" pill on the playhead. Radar swaps the strip for 4 segments "24h ago / 6h ago / 1h ago / Next 1h" with a "5:10 PM - 4m ago" label. Phone: play + day names in one bottom row. |
| Legend | Bottom-right, a colored strip with values and the unit (kt); clicking the unit changes it. Model chips (ECMWF 9 km / GFS 22 km / ICON 13 km / 3 more) sit directly above it as connected pills. |
| Click on map | Bottom drawer with the forecast table (hourly rows: temp, feels like, rain, wind, gusts, direction; tabs Basic / Waves & Tides / Meteogram / Wind / Pollen / Airgram; "15 days forecast"; source chip). Search box shows the place name, heart and share. Two small round buttons at left: Nearest weather stations, Webcams in vicinity. X closes. Phone: the same as a bottom sheet with a 5-day strip on top. |
| Search / locate | Top-left box with a locate button inside; shows a mini forecast card for the place under it. |
| Map controls | Bottom-right cluster: + / - / 3D / info / fullscreen; second row: forecast, warnings, altitude, webcams, close-overlays, more. |
| Share / state | Share icon, URL keeps layer, time, zoom. Hotkeys exist (K: not re-checked: Space play, arrows step). |
| What makes it easy | Everything has one fixed home; the active layer name is the picker's highlighted chip; the legend is always in the same corner; clicking is always "what is here". |

### Zoom Earth (zoom.earth)
| Part | What it does |
|---|---|
| Layer picker | Card at the LEFT, grouped under two small headings: LIVE MAPS (Satellite, Radar) and FORECAST MAPS (Precipitation, Wind, Temperature, Humidity, Pressure); active item is a pill; options of the active map open right under it (Satellite: Live / HD; Wind: Wind speed / Gusts). Collapsible. Bottom-right: three round shortcut icons (current overlays) and "...". Phone: round layers button bottom-left opens the same card. |
| Time | Bottom CENTER capsule: play, then day / hour / minute spinners with up and down arrows, a skip-to-latest button. Phone: full-width capsule, "Now 7:14 PM UTC-6" with a tick scrubber. |
| Legend | Bottom-left color bar with words (Rain / Light / Moderate / Heavy / Snow) or numbers (mph 0 ... 80). Phone: full-width bar at the top edge. |
| Click | Card at top-right: coordinates, star (save), 5-day min / max with a bar per day, X. Phone: same card at the top. |
| Right column | Search, settings, info, measure distance, measure area, locate; zoom + / - bottom right; scale bar. Model switch pill (ICON 13 km / GFS 22 km). |
| Note | A welcome modal on first visit ("Show your location / Search") and a "Download App" chip on phones: friction we should not copy. |

### Ventusky (ventusky.com)
| Part | What it does |
|---|---|
| Layer picker | Left vertical list of 14 dark pills with icons (Temperature, Feels like, Precipitation, Radar, Satellite, Clouds, Wind speed, Wind gusts, Air pressure, Thunderstorms, Humidity, Sea, Snow cover, Air quality); active one orange; its options (Altitude, Model: Automatic) right under the list. Phone: one chip bottom-left ("Temperature, F, HRRR" with the altitude pill) opens the list. |
| Time | Full-width bottom bar: Previous, Play, a date pill ("Today, 2026/12/01", opens a calendar), scrubber with hour labels, Next. Phone: two connected rows of tabs: days (Sa Su Mo Tu We ...) over hours (2 PM 3 PM ...), active orange. |
| Legend | Right edge, vertical, the unit on top (F); click changes unit. |
| Click | Coordinate tooltip, then the point forecast panel; popups small. |
| Top | Logo + search pill + locate on the left; share, settings (units and language), login on the right. |
| What makes it easy | One column of names you read once; the time bar is the same on every layer; the phone time rows are big touch targets. |

### earth.nullschool.net
| Part | What it does |
|---|---|
| UI | No chrome at all: "earth" with a menu icon bottom-left toggles ONE card with labeled rows (Date, Data, Source, Scale, Control, Mode, Animate, Height, Overlay, Projection). |
| Time | Row "Control": Now, calendar, << < > >>, Grid, play (K: keyboard arrows step). |
| Click | A green circle on the map + readout at bottom-left ("0.75 N, 120.00 W / Wind 255 @ 13 km/h") with a close X; clicking the unit text cycles units. |
| Legend | The "Scale" row is the color bar; hover on it reads values. |
| What makes it easy | Nothing competes with the globe; one menu, one readout. Phone is the same card. |

### RainViewer (web map)
| Part | What it does |
|---|---|
| Time | Bottom-center dark capsule: back 10 min, play, forward 10 min; above it a red LIVE badge + time ("LIVE 5:10 PM"). |
| Controls | Zoom + / - and locate on the right, share and fullscreen top-right, an eye button hides the whole interface. |
| Note | The web map is deliberately thin; locations and alerts are app-only. Good reference for "minimum viable timeline". |

### Flightradar24 (live map; observed by hand)
| Part | What it does |
|---|---|
| Layout | Logo + big search ("Find flights, airports and more", K: "/" key) top center; "VIEW: Map" menu top-right; zoom +/-, fit, locate in a right column; a floating bottom-center toolbar: Settings, Weather, Filters, Widgets, Playback. Left: stacked cards (Most tracked flights live, Airport disruptions, Bookmarks), each collapsible. Ads sit in a separate right column, never over the map. |
| Click an aircraft | The aircraft gets a name label, its route is drawn, a detail panel slides in from the LEFT, and the address becomes `/UAE242/<id>` (deep link). |
| Phone | Search top, hamburger and login; floating bottom bar Settings / Weather / Filters. |

### USGS Latest Earthquakes (earthquake.usgs.gov/earthquakes/map)
| Part | What it does |
|---|---|
| Layout | Split screen: LIST on the left, map on the right; a connected tab strip **List | Map | Settings** at the top right; on a phone the same three tabs become a bottom tab bar and the list is the default. |
| List | Heading "USGS Magnitude 2.5+ Earthquakes, Past Day / Showing 48 earthquakes", then Filter / Format / Sort selects and an ascending-descending button; rows with a big magnitude number, place, time, depth. |
| Map | + / - top-left, "zoom to region" under it, base maps and overlays button + legend button top-right. Click a row or a dot selects it. |

### NHC / Tropical Tidbits (hurricanes)
NHC: connected pair tabs **Central Pacific | Pacific | Atlantic** and **2-Day | 7-Day Forecast**; a plain empty state inside the map box ("No Disturbances", "Tropical cyclone activity is not expected during the next 7 days"). Tropical Tidbits: top tabs (Current Storms, Aircraft Recon, Satellite Imagery, Forecast Models), a "Select a different storm..." dropdown, and for each storm a plain text block (location, max winds, pressure) beside the satellite picture. Convention: **a storm is something you pick from a list**, and the page says so plainly when there is none.

### Surfline (waves / surf)
Left list of surf spots synced to the map ("Displaying all surf spots in your map view, move the map to see more"), cards with a rating word and wave height; on the map each spot is a value badge ("1-2ft"); connected map-mode pills bottom-left: **Surf spots | Wave buoys | Wind stations | Charts**.

### SpaceWeatherLive, N2YO (space)
SpaceWeatherLive shows aurora as two static OVATION pictures (north, south) with the legend inside the picture and a column of news; no map controls. N2YO: Leaflet map with orbit lines and day / night shading, a **table of the selected satellite** at the right (NORAD id, latitude, longitude, altitude, speed, azimuth, elevation), checkboxes under the map (Draw orbits, Draw footprint, Keep selection centered), "Find a satellite..." search, and a banner "ISS will cross your sky in 0h 13m". Convention: pick a satellite, get a key / value table.

## 2. Conventions to adopt

1. **Layer list = one persistent vertical list at a map edge** (Windy right, Ventusky and Zoom Earth left), 4-10 names, active highlighted, overlays as toggles in a second group. Phone: one chip near the bottom that names the active layer and opens the same list upward (Ventusky, Zoom Earth). Hide it when a page has one layer.
2. **Timeline = one bar on the bottom edge**: play first and largest, then the scrubber, then a time label with a relative age ("4 min ago"), then Now. Skip-back / skip-forward on desktop only. Keys: Space = play / pause, Left / Right = step (Shift = 6), Home = Now.
3. **Legend bottom-right, directly above the timeline, and its unit is a button** (Windy, Ventusky, nullschool): click cycles the unit, remembered. On a phone it is a thin full-width bar above the timeline (Zoom Earth).
4. **Click the map = what is here.** Weather maps always answer with the place forecast (name or coordinates, now, hourly table, units) in ONE side panel; no "Point forecast" mode to switch on first. Windy: bottom drawer; Zoom Earth: top-right card; ours: right panel, bottom sheet on a phone.
5. **Click an item = the same panel with a key / value table** (FR24 and N2YO detail, USGS row): aircraft, quake, storm, station, satellite. Selected item gets a frame on the map; Esc goes back, then closes.
6. **Live feeds get a list synced with the map** (USGS, Surfline, FR24 left cards): sorted list in the panel, count in its header, filter tabs in the bottom bar with the standard words (Hour / Day / Week / Month, All / 2.5+ / 4.5+).
7. **Search always visible on desktop, a magnifier on a phone; Locate beside the zoom buttons** (all competitors). "/" focuses search.
8. **Map controls in one connected column at the right**: + / - (hidden on phones, pinch), Globe | Flat, Locate, Base map (one button that opens a short list, like Zoom Earth's overlay button). Credits and the (i) stay bottom-right above the bar, minimized.
9. **State in the address** (view, layers, time) so a link opens the same picture (FR24, Windy, Surfline); Esc closes panels and menus; panels never cover the legend or the timeline.
10. **Say plainly when there is nothing** ("No active storms", NHC) and never show a first-visit modal (Zoom Earth's welcome box is the one thing not to copy).

## 3. Where Earthdar breaks expectations today

Screens are our live pages, 2026-12-01 (`research/ux/ours-*.png`).

**All map pages**
- The layer strip is a horizontal row under the title bar: 40 px of height on every page, and on a phone it scrolls sideways with cut-off names ("SATEL", "PRESSU": `ours-radar-m.png`, `ours-wind-m.png`). Competitors use a vertical list or one chip.
- "Point Forecast" is a layer you must switch on before clicking does anything (`ours-radar-pointforecast-d.png`); everywhere else clicking IS the forecast. On Wind a click gives only "WIND 14 mph from NE" (`ours-wind-click-d.png`) with no forecast. Forecast text reads "CLEARSKY" / "Partlycloudy".
- Clicks open a floating popup that sits on the data (the forecast popup is about 350 px tall and covers part of the globe) and is hidden behind the dock on a phone.
- Transport buttons are "◀ ▶ ▶▶": the last one looks like fast-forward but steps one frame; there is no Now button, no relative age, no indication of live vs forecast except the word "forecast" after the time, no keyboard. The scrubber is the browser default.
- The base map tabs (Map Light Dark Satellite) float bottom-left on their own, above a dock that is a different width, and the (i) sits alone bottom-right: four unrelated islands at the bottom edge. On a phone the dock can be two or three rows (quakes: two rows of tabs plus the count; wind: transport plus units) and eats a fifth of the screen.
- Whole-Earth views are small: the globe is about 600 px wide on a 1400 x 850 window, in a large empty sky; the layers' own legends vary (radar and quakes have none).
- Unit choices are permanent tab groups (M/S KM/H MPH KT; C F; km/h mph kt m/s) instead of one unit button on the legend.

**Radar (timeline map)** (`ours-radar-d.png`, `ours-radar-london-d.png`): no legend, no "updated X min ago", no Now, 10-minute frames unlabeled, the nowcast frames are not marked on the scrubber, "Rain Soon" and "Satellite Rain" are tabs of the same strip as the layers, so a visitor cannot tell a different map from an option of this one.

**Wind (forecast field)** (`ours-wind-d.png`): legend and units live in the dock after the transport, which makes the dock 970 px wide; the time label reads "Tue 4:00 PM +6 h" for what is "now"; Gusts, Pressure (fields) and Jet Stream (overlay) look identical in the strip although they behave differently.

**Earthquakes (points)** (`ours-earthquakes-d.png`): no list, no sort, no depth legend (colors unexplained), three tab groups plus count in one dock, a popup per dot. USGS gives the list first; the count belongs in a heading.

**Flights (moving points)** (`ours-flights-d.png`, `ours-flights-click-d.png`): only "293 aircraft" in the corner; the 250-nautical-mile circle of data around the map center looks like a bug; the popup has three lines; no selected state; no way to find a callsign.

**Hurricanes** (`ours-hurricanes-d.png`): "1 active storm" and an empty globe: no storm list or picker, no sentence saying what the globe shows; NHC and Tidbits both start from the list of storms.

**Waves, stations, satellites** (`ours-waves-d.png`, `ours-weather-stations-d.png`, `ours-satellites-d.png`): same dock pattern; satellites shows a single dot (the others are on the far side) and "12 satellites" with no list or table of the selected one (N2YO's table).

## 4. Redesign spec (keeps Joe's rules: sky blue, black, green = active, square, connected tabs, nothing cluttering the map, no explainer text, fewest buttons)

Prototype: `proto/` (run `node proto/serve.mjs 8980`, open `/radar`, `/wind`, `/earthquakes`, `/flights`). Screens: `proto/shots/`.

**Layout (desktop, 1400 x 850)**
- Top bar unchanged: brand | H1 | Maps | search. The search box gets a magnifier cell at its left edge; "/" focuses it.
- **Left: layer list**, 184 px wide, flush to the top-left of the map: one connected vertical strip of square tabs, 44 px each, 1 px black rules, active = green. Group 1 = maps that replace each other; a 2 px rule; group 2 = overlays, each with a square check box that fills when on. Hidden when the page has one layer. The old horizontal strip is removed (+40 px of map). "Point Forecast" disappears (click is always forecast).
- **Right: map controls** in one connected column: + / - , Globe | Flat, Locate, Base map (opens a 4-item list to its left: Map, Light, Dark, Satellite). The bottom-left basemap tabs are removed.
- **Bottom: one bar, 48 px, full width**, and the **legend directly above it, right-aligned** (left of the panel when the panel is open). Timeline pages: [skip back][PLAY green, 60 px][skip forward] | scrubber (square green thumb, a triangle marks Now) | time + relative age | [Now]. Live-feed pages: the filter tab groups, left-aligned, a **List** tab first. Nothing else sits at the bottom except the minimized (i).
- **Legend**: color bar with end words or values; the unit cell at its right end is ONE button that cycles units (stored). Radar: Light ... Heavy. Quakes: 0 km ... 700 km (depth).
- **Right: one side panel**, 340 px, flush right, full height down to the bar; header = title cell + X cell (+ a back cell when it came from a list). Contents by mode:
  - *Place*: (name, else coordinates), big temperature + word, key / value block (wind, humidity, pressure, cloud), the layer's own value on top when it has one (wind speed and direction), hourly table (time, temp, wind, rain), footer = two unit cells (C / F, wind unit) + source. Opens on any click of a weather map.
  - *List* (live feeds): header "47 QUAKES"; connected sort tabs (Newest | Largest); rows = colored magnitude cell + place + age and depth. Row click selects.
  - *Detail*: key / value table + one link button; the selected dot gets a square frame, the map eases it into the free area.
- Esc: closes the base-map menu, then goes back from detail to list, then closes the panel. Space / arrows / Home drive the timeline.
- The map is padded for the panel and the bar, so the globe stays centered in the free space and never hides under them.

**Phone (375 x 812)**
- Top bar 44 px as today. Right column: Globe | Flat, Locate, Base map (zoom buttons hidden: pinch).
- Bottom: legend as a thin full-width strip, then ONE 48 px bar: [layer chip that names the active layer, caret up] [PLAY] [scrubber] [time]. Tapping the chip opens the layer list upward (same component as the desktop list). Skip buttons and Now are hidden on a phone (drag the scrubber; the label shows the age).
- The panel is a bottom sheet above the legend (max half the screen); X closes; the list / detail flow is identical.
- Live-feed maps: the filter groups wrap as full-width rows of connected tabs inside the bar, with the List tab on top.

**Per map type**
| Map | Left | Bar | Legend | Click |
|---|---|---|---|---|
| Radar | Radar (+ HD Radar, Rain Soon, Satellite Rain as overlays) | timeline with Now marker and "-10 min / +10 min" | Light ... Heavy | Place panel |
| Wind | Wind, Gusts, Pressure, Jet Stream | forecast timeline, hour label ("+6 h") | speed bar + unit button | Place panel with wind value on top |
| Earthquakes | (one layer, list hidden) | List, Hour/Day/Week/Month, All/2.5+/4.5+, USGS/EMSC | depth bar | List panel; dot or row opens detail |
| Flights | Flights + overlays | count | none | Detail panel (type, registration, altitude, speed, heading) |
| Hurricanes (next) | Storm Tracks + overlays | forecast timeline | wind category bar | List of storms (empty: "No active storms"), detail with track |
| Satellites (next) | satellite groups | count | none | Detail table like N2YO |

**Labels** (short, American English, no explanatory text; tooltips carry the key): "Back (Left arrow)", "Play (Space)", "Forward (Right arrow)", "Now (Home)", "Close (Esc)", "Units", "Base map", "List".

**Still to do before this could go live (not in the prototype)**: put the view, layers and time in the address; hurricanes and satellites lists; filter chips for flights (altitude, callsign search); share button; an "updated X min ago" age on live feeds; apply the same panel to the other ~100 pages by moving the new core, CSS and the three layer changes (wind.js transport markup, quakes.js ctx.setItems, flights.js ctx.detail) into `public/` and rebuilding.

## 5. How the prototype is built

`proto/js/core.js` is a copy of `public/js/core.js` with the same layer API (register, dock, timeline, popup, pointer) plus `ctx.setItems`, `ctx.openItem`, `ctx.detail`; `ctx.dock(name)` is routed by name to the bar, the legend or the unit cell, and `ctx.popup` now adds a section to the place panel, so unmodified layers keep working. `proto/css/proto.css` holds all the new styling on top of `earthdar.css`. Three layer files are copies with small edits (`proto/js/layers/wind.js`: transport markup; `quakes.js`: items for the list; `flights.js`: detail instead of popup); radar and everything else load unchanged from `public/`. `proto/serve.mjs` serves `proto/` first, then `public/`, and fetches `/api/*` and `/data/*` from earthdar.com; analytics and ads scripts are blanked.
