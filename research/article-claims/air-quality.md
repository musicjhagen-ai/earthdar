# air-quality: claims and support

| claim as written | source | short supporting quote |
|---|---|---|
| June 7, 2023, NYC AQI above 480 by evening | 1 | "above 480" (evening, "technically off the chart") |
| Haze began the day before; morning in 151-200 band | 1 | morning began in the "red" 151-200 category |
| 151-200 reached only a handful of times in prior decades | 1 | "only a handful of times" in the previous few decades |
| Upper-level low near Nova Scotia steered smoke; sinking air over Mid-Atlantic | 1 | low over Nova Scotia pushed smoke toward New York and DC |
| After-school outdoor activities canceled for 1.1 million students | 1 | 1.1 million public school students |
| Worst air quality in the world at the peak | 1 | "New York City had the worst air quality in the world" |
| AQI 0-500, highest pollutant is reported | 2 | main pollutant "the pollutant with the highest AQI value" |
| Six categories, colors and ranges | 2 | Table 1: Good 0-50 Green ... Hazardous 301+ Maroon |
| Ozone 8-hour, PM 24-hour, NO2 1-hour | 2 | breakpoint table headers; NO2 "based on 1-hour averages" |
| NowCast = weighted mean of previous 12 hours, approaches 3-hour average | 2 | "average of the previous 12 hours"; weight factor floor 0.5 |
| NowCast needs 2 of last 3 hours valid | 2 | "2 of the last 3 hours of data must be valid" |
| Good band 0.0-12.0 before, 0.0-9.0 after | 3 | previous 0.0 to 12.0, updated 0.0 to 9.0 |
| Feb 7, 2024 final rule; annual standard 9.0; effective May 6, 2024 | 3 | "annual PM2.5 standard at 9.0"; "effective May 6, 2024" |
| 24-hour standard of 35 retained; USG starts at 35.5 | 3 | retained the 24-hour fine PM standard of 35 |
| Unhealthy top 125.4 (was 150.4); Very Unhealthy 225.4 (was 250.4); Hazardous 225.5 (was 250.5) | 3 | table: 55.5 to 150.4 -> 55.5 to 125.4; 250.5 -> 225.5+ |
| 10 µg/m3 was Good, now Moderate | 3 | derived from the table: 0-12.0 old, 9.1-35.4 new |
| WHO 2021: PM2.5 5 annual, 15 24-hour; 2005 10 and 25 | 4 | table: PM2.5 annual 10 -> 5; 24-hour 25 -> 15 |
| PM10 15/45; NO2 10/25; ozone peak season 60 | 4 | table values for PM10, NO2, O3 seasonal peak 60 |
| 99% of people above WHO guidelines in 2019 | 5 | "99% of the world's population" did not meet guideline levels |
| 4.2 million premature deaths from ambient pollution in 2019 | 5 | "4.2 million premature deaths worldwide in 2019" |
| Smoke up to 25% of US PM2.5, up to half in West, under 20% decade earlier | 6 | wildfires "up to 25% of PM2.5"; "up to half" in some Western regions |
| 2007-2014: 11% of smoke from outside US; 60% Northeast; western US 54% | 6 | Figure 2 text: 11%, 60% Northeast, 54% |
| Respiratory admissions +1.3 to 10% vs +0.67 to 1.3% per 10 µg/m3 | 7 | "1.3 to up to 10% ... compared to 0.67 to 1.3%" |
| Dose-response estimates differ by a factor of 3 | 6 | differ "by a factor of 3 across three published" functions |
| HMS: analysts, GOES ~15 min, daylight only | 8 | analysts outline smoke; GOES refreshed about every 15 minutes |
| No vertical info, cloud hides smoke, small fires missed, aged smoke vs haze | 8 | limitations list in the paper |
| Concentration examples 5, 16, 27 µg/m3 | 8 | rough plume concentrations, "such as 5, 16, and 27" |
| No published validation (2018) | 8 | "There is no published validation of the HMS smoke-plume extent data." |
| TROPOMI 824 km, 13:30, swath 2,600 km, daily, up to 7 x 3.5 km | 10 | ESA facts and figures page values |
| TEMPO geostationary, hourly, 2.1 x 4.4 km at 36.5N 100W | 11 | "~2.1 km N/S x 4.4 km E/W at 36.5N, 100W" |
| TROPOMI v1.2 low bias 19-33% near NYC summer 2018 after cloud-affected points removed | 9 | "overall low bias of 19%-33%" |
| Low bias partly from coarse a priori profiles; reflectivity | 9 | "coarse a priori profile input from the TM5-MP model" |
| Raw PurpleAir over-reads about 40% | 12 | "overestimate PM2.5 by about 40% in most of the US" |
| ~12,000 paired 24-h readings; RMSE 8 to 3; 91% category match | 12 | "nearly 12,000" pairs; RMSE "about 8 to 3"; "about 91%" |
| Correction includes relative humidity | 12 | PM2.5 = 0.524 x PA - 0.0862 x RH + 5.75 |
| Smoke advice: clean air room, air cleaner, MERV-13, avoid frying etc., N95 not cloth | 13 | "cloth masks will not protect you from wildfire smoke" |
| Fine particles biggest threat; vulnerable groups; symptoms | 14 | "The biggest health threat from smoke is from fine particles." |
| Closed windows may be dangerous in extreme heat | 14 | closed windows "may be dangerous" in extreme heat; seek shelter |

Map facts (stations hourly, NowCast, 8-hour ozone, Sensor.Community 30 min and outlier drop, no correction, HMS today/yesterday, VIIRS 24 h, TEMPO provisional) come from public/js/layers/air.js, pipeline/air/build-air.mjs and public/js/layers/fire.js.
