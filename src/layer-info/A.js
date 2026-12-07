export default {
  "cape": {
    what: "How much energy the air has to build thunderstorms. Two views: CAPE in J/kg (yellow is weak, deep red and purple are extreme) and a thunder risk score from 0 to 100.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Use the time slider or play button to step through the next days. Click a spot to read its value and a plain word such as weak, moderate or strong."
  },
  "cloudcover": {
    what: "How much of the sky the model expects to be covered by cloud, from 0% (clear) to 100% (fully overcast).",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours. This is a forecast, not a satellite picture.",
    how: "Step or play through the next days with the time bar. Click a spot to see the percent of sky covered there."
  },
  "clouds": {
    what: "Cloud the satellites actually measured, shown as the fraction of the sky covered. The color bar on the map gives the scale.",
    from: "NASA GIBS: the AIRS instrument by day, or MODIS on the Terra satellite at night. One new picture per day.",
    how: "Pick AIRS or MODIS night in the Source tabs. The time bar steps through the last 14 days."
  },
  "dewpoint": {
    what: "How muggy the air is. A higher dew point feels stickier. Colors run from dry tan to green, blue and purple. A second view shows wet-bulb temperature, a measure of heat stress.",
    from: "NOAA GFS weather model forecast at 2 m above ground, rebuilt about every 6 hours.",
    how: "Switch between Dew point and Wet bulb with the tabs. Click a spot for the value and a word such as comfortable or oppressive. A button changes the unit."
  },
  "extremes": {
    what: "A top 10 list of the most extreme places right now: hottest, coldest, windiest, rainiest, snowiest, highest waves and biggest earthquakes. Numbered dots mark each place, number 1 first.",
    from: "NOAA GFS weather and wave models, airport and station reports, and the USGS earthquake feed. The list is rebuilt every hour.",
    how: "Click a dot or a row for details such as gusts, depth or station name. Temperature and wind can be switched between model and real stations. Units switch between metric and US."
  },
  "feels": {
    what: "What the air feels like on your skin: wind chill when it is cold, heat index when it is hot. Blues are cold, reds are hot.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Use the time bar to see the next days. Click a spot for the value, and use the unit button to switch between °C and °F."
  },
  "forecast": {
    what: "A forecast for any place you click, covering the next 24 hours.",
    from: "MET Norway.",
    how: "This is not a layer you switch on. Click anywhere on a weather map and the place forecast opens in the side panel."
  },
  "gusts": {
    what: "The strongest short bursts of wind near the ground, which is what a gale feels like. Colors go from gray for calm to stronger colors for stronger gusts.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Step or play through the next days with the time bar. Click a spot for the speed, and use the unit button for km/h, mph, knots or m/s."
  },
  "hdradar": {
    what: "The newest 1 km radar picture of each country, from light rain (green) to heavy (red, pink and purple): the same colors as the world radar.",
    from: "NOAA and the National Weather Service for the United States, Environment Canada, Germany's DWD and Japan's JMA.",
    how: "It covers the United States, Canada, Germany and Japan, and shows the latest picture only, with no loop. Choose it in Layers, under Source; Auto is the world radar with the loop."
  },
  "hk-rain": {
    what: "Rain expected over Hong Kong and the Pearl River Delta, in 1 km squares. Colors go from gray-blue for a little rain to deep purple for 25 mm or more.",
    from: "Hong Kong Observatory rainfall forecast for the next 2 hours, refreshed here every 5 minutes.",
    how: "Choose how far ahead to look: 30 minutes, 1 hour, 1.5 hours or 2 hours. Click a square for the rain amount and the time it is expected by. Only this region has data."
  },
  "humidity": {
    what: "Relative humidity at 2 m above ground, from 0% (very dry) to 100% (the air is full of moisture).",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Use the time bar to step through the next days. Click a spot to read the percent."
  },
  "infrared": {
    what: "Heat given off by clouds and the ground, seen from space. Colder cloud tops are higher and often mean stronger storms. It works day and night.",
    from: "Satellites GOES-East, GOES-West and Himawari, through NASA GIBS. New pictures about every 10 minutes, about an hour behind real time.",
    how: "Pick Americas, Pacific or Asia in the Source tabs. A loop plays the last 2 hours, and the color bar shows the scale."
  },
  "jet": {
    what: "Fast winds about 10 km up, where planes fly, drawn as moving particles. Purple is slower and red is the fastest air.",
    from: "NOAA GFS weather model, wind at 250 hPa, rebuilt about every 6 hours.",
    how: "Particles flow with the wind. Use the time bar to step through the next days, and the unit button to change the speed unit."
  },
  "nowcast": {
    what: "Will it rain in the next 2 hours? The map shows where the radar rain is heading, in 10 minute steps.",
    from: "Built here from the live radar of LibreWXR. It follows how the rain moved over the last 30 minutes and checks for a new radar picture every 5 minutes.",
    how: "Choose Next 2 hours beside the color bar, then slide or play from Now to +120 minutes. Click a spot for its timeline, such as when rain starts or ends. Trust it most for the first 30 minutes."
  },
  "pressure": {
    what: "Air pressure at sea level in hPa. Lines called isobars join places with equal pressure. Close lines mean strong wind, and lows often bring clouds and rain.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Step through the next days with the time bar. Switch the isobar lines on or off, and click a spot for its value. A button changes between hPa and inHg."
  },
  "radar": {
    what: "Where rain and snow are falling. Greens are light rain, yellow and orange heavier, red and purple very heavy. Snow is shown in blues.",
    from: "LibreWXR, which combines national ground radars with satellite estimates where radar is missing. A new picture about every 10 minutes.",
    how: "Plays the last 2 hours and a 30 minute forecast, marked as forecast."
  },
  "rain": {
    what: "Forecast rain and snow. Greens, yellows and reds are rain, and blues and purples are snow, with mixed areas between. Darker means heavier.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Choose Rate (per hour) or 3 h total. Step through the next days with the time bar. Click a spot to read the amount and whether it is rain, snow or mixed."
  },
  "satellite": {
    what: "Live pictures of clouds from space, in natural color. White is cloud, and you see the Earth below.",
    from: "Satellites GOES-East, GOES-West and Himawari, through NASA GIBS. New pictures about every 10 minutes, about an hour behind real time.",
    how: "Pick Americas, Pacific or Asia in the Source tabs. A loop plays the last 2 hours."
  },
  "satrain": {
    what: "Rain rate seen from space worldwide, at about 10 km detail. It covers places with no radar. The color bar on the map gives the scale.",
    from: "NASA IMERG rain rate, through NASA GIBS. Pictures every 30 minutes, about 6 hours behind real time.",
    how: "A time bar loops the last 6 hours. It is coarser and older than radar, so use it where radar is not available."
  },
  "sg-rain": {
    what: "Rain in Singapore. Gauges show rain from the last 5 minutes, colored from gray-blue to purple. The forecast view colors each area from fair (yellow) through showers to thunder (purple).",
    from: "National Environment Agency through data.gov.sg, refreshed every 5 minutes.",
    how: "Switch between Gauges and the 2-Hour Forecast with the tabs. Click a gauge or an area for its details. Only Singapore has data."
  },
  "snow": {
    what: "Where snow lies on the ground, seen by a satellite. The color bar on the map gives the scale.",
    from: "MODIS on the Terra satellite, through NASA GIBS. One new picture per day, about a day behind.",
    how: "The time bar steps through the last 14 days."
  },
  "snowdepth": {
    what: "How deep the snow is forecast to lie on the ground. Pale lavender is a thin layer, and deep purple is a very deep one.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours, with a new picture every 12 hours.",
    how: "Step through the next days with the time bar. Click a spot to read the depth, and use the unit button to switch between cm and inches."
  },
  "snowfall": {
    what: "How much new snow is forecast to fall. Pale blue is a dusting, and deep purple is a very large amount.",
    from: "NOAA GFS weather model, rebuilt every 6 hours. Snow is counted at 10 inches of snow per inch of water.",
    how: "Choose the next 24 hours, 3 days or 7 days. Click a spot to see all three amounts, and use the unit button to switch between cm and inches."
  },
  "snowlevel": {
    what: "The height above sea level where falling snow turns to rain. Purple means snow all the way down, and orange and red mean the snow line is very high.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours. Snow level is the freezing level minus 300 m.",
    how: "Step through the next days with the time bar. Click a spot to see if it sits above or below the snow level. Lines mark heights and can be switched off."
  },
  "stations": {
    what: "What weather stations measure right now, drawn as colored numbers. Pick Temp, Wind, Gusts, Pressure, Humidity or Visibility. Wind also shows barbs pointing to where the wind comes from.",
    from: "Airport reports, buoys and national networks such as Japan, Poland, Austria, Switzerland, Sweden, the Netherlands and Canada. Updated every 10 minutes.",
    how: "More stations appear as you zoom in. Stations near the middle of the map are listed in the side panel, and a click opens its readings. A button changes the unit."
  },
  "temp": {
    what: "Air temperature 2 m above the ground. Purple and blue are cold, green and yellow mild, and orange and red hot.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Step or play through the next days with the time bar. Click a spot for the temperature and the air at the real height of your point. A button switches between °C and °F."
  },
  "thickness": {
    what: "Two upper-air views. Thickness is how deep the air between 1000 and 500 hPa is. Below 540 dam it is cold enough for snow and above that it is rain-prone. The other view shows 500 hPa height.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Switch views with the tabs, and step through the next days with the time bar. Contour lines can be switched on or off, and a click reads the value in dam."
  },
  "visibility": {
    what: "How far you can see, plus fog risk and cloud base. Visibility is shaded from pink (fog) to clear. Fog risk is a score from 0 to 100. Cloud base is the height of the lowest cloud.",
    from: "NOAA GFS weather model forecast, rebuilt about every 6 hours.",
    how: "Choose Visibility, Fog risk or Cloud base with the tabs, then step through the next days. Click a spot for the value and a word such as mist or haze."
  },
  "wind": {
    what: "Wind speed and direction near the ground, drawn as moving particles. Faster wind is shown in stronger colors.",
    from: "NOAA GFS weather model, wind at 10 m, rebuilt about every 6 hours.",
    how: "Particles flow the way the wind blows. Use the time bar to step or play through the next days, and the unit button for km/h, mph, knots or m/s."
  },
  "xmas": {
    what: "The chance of at least 1 inch (2.5 cm) of snow on the ground on December 25, shown as a dot for each city. Pale is a low chance and deep blue is almost sure.",
    from: "Normal odds from NOAA climate normals for 1991 to 2020 in the US, and station records or an estimate elsewhere. The forecast uses 31 NOAA GEFS model runs, starting December 9.",
    how: "Once the forecast is out, switch the dots between Forecast and Normal. Click a city for both numbers side by side and the last white Christmas."
  }
};
