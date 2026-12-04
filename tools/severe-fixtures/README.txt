Severe weather test fixtures (real public-domain data of NOAA / NWS, nothing invented)

outbreak-2023-03-31/spc.json
  The file the data job writes (pipeline/severe/build-severe.mjs, schema in its header), for the tornado outbreak and High Risk day of 31 March 2023,
  at the sample time 31 March 2023 23:30Z (6:30 PM CDT; "t" is that time in unix seconds).
  - days 1 to 3: the SPC archive https://www.spc.noaa.gov/products/outlook/archive/2023/ : Day 1 issued 1630Z (the High Risk, tornado/hail/wind
    probabilities, hatched significant areas), Day 2 issued 1730Z, Day 3 issued 0730Z (the Day 3 of 1930Z is not in the archive). The .kmz files give the polygons,
    the .html pages the forecaster. At 23:30Z the Day 1 of 2000Z was the current one; the 1630Z product is used because it is the one with the High Risk named in the brief.
  - watches in effect at that time (93, 94, 95, 96, 97; three of them PDS): the list of the Iowa Environmental Mesonet (IEM)
    https://mesonet.agron.iastate.edu/json/spcwatch.py?ts=202303312330&fmt=geojson, each watch read from its SPC page
    (https://www.spc.noaa.gov/products/watch/2023/ww0097.html ...) with the data job's own parser.
  - mesoscale discussions in effect at that time (the four issued last: 410, 411 with "Watch likely" 80 percent, 412, 413): the IEM AFOS archive
    https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?pil=SWOMCD gives the numbers, the SPC pages (https://www.spc.noaa.gov/products/md/2023/md0411.html ...) the text.

outbreak-2023-03-31/nws-alerts.json
  A GeoJSON FeatureCollection in the shape of https://api.weather.gov/alerts/active : 250 NWS Tornado, Severe Thunderstorm, Flash Flood and Special Marine Warnings
  (no Extreme Wind Warning was issued that evening) whose polygons began between 22:00Z on 31 March and 05:00Z on 1 April 2023 (the first 250 by start time,
  22:00Z to 03:13Z; about 25 of them are in force at any one moment, 25 at the sample time of spc.json, so it is a stress sample for drawing, not a snapshot of one moment).
  One feature per warning event (its first polygon in that window; 20 are statements that updated an earlier warning: messageType "Update"; cancellations are left out).
  Polygons and tags (tornado detection, damage threat, hail size, wind gust ...): IEM storm-based warnings https://mesonet.agron.iastate.edu/geojson/sbw.py?ts=...
  sampled every 5 minutes. Text of each product (description, instruction, areas, office, time zone, VTEC): https://mesonet.agron.iastate.edu/api/1/nwstext/<product id>.
  The headline is built like the NWS API's from the event's issue time and end time in the office's own time zone. areaDesc is "County, ST; ..." from the product's
  county line, or from its area bullets for new warnings (an office's own words where they could not be turned into a county name, and the marine areas).

raw/
  Small saved samples for tools/severe.test.mjs (live SPC files of 4 December 2026: ActiveWW.kmz, ActiveMD.kmz without MDs, WW0707_SAW.kmz, ww0707.html and md2484.html
  trimmed to their <pre> blocks, a few outlook GeoJSON files incl. empty products; archive KMZ of 31 March 2023; two NWS texts and one IEM record of the Memphis
  tornado warning of that night). `node pipeline/severe/build-severe.mjs --fixture tools/severe-fixtures/raw --dry` runs the whole job offline on them.

Rebuild:  node tools/severe-fixtures/build-fixture.mjs [--cache <folder>]     (about 400 requests, one at a time, 200 ms apart; a few minutes; the same files come out)
Test:     node tools/severe.test.mjs
