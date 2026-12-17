# Claim table: mrms-multi-radar-multi-sensor

Quotes marked (p) are paraphrases returned by the fetch tool for that page; others are verbatim from the paper text.
BAMS = Zhang et al. 2016, https://repository.library.noaa.gov/view/noaa/15285/noaa_15285_DS1.pdf

| claim as written | source URL | supporting quote (max 15 words) |
|---|---|---|
| About 180 radars, US and southern Canada | BAMS | "MRMS currently integrates about 180 operational radars" |
| More than 100 products reach WFOs, RFCs, aviation units, NCEP centers and public | https://www.nssl.noaa.gov/projects/mrms/ | "More than 100 products are available to WFOs, RFCs, CWSUs" (p) |
| FEMA, DOD, FAA, USDA users | https://www.nssl.noaa.gov/projects/mrms/ | "Federal users named: FEMA, DOD, FAA, and USDA" (p) |
| Eastern river forecast centers use radar QPE | BAMS | "radar-based QPE products have been used by several RFCs in the eastern United States" |
| About 146 S-band WSR-88D, about 30 C-band Canadian radars | BAMS | "about 146 S-band... and about 30 C-band single-polarization weather radars" |
| Volume scan 3 to 10 minutes | BAMS | "The volume scan duration from these networks ranges from 3 to 10 min." |
| dpQC removes more than 99% non-weather echoes; hail/melting layer exceptions | BAMS | "The dpQC removes more than 99% of nonhydrometeor echoes" |
| Hurricane Sandy: ratio 1.75 reduced to 1.07 | BAMS | "high Q/G ratio (1.75)... the ratio was reduced to 1.07" |
| Mosaic weights, L = 100 km, H = 2 km | BAMS | "L and H are scaling factors with the default values of 100 and 2 km" |
| Lowest beam no rain means mosaic no rain (virga) | BAMS | "if the lowest (in altitude) SHSR datum shows no precipitation, then the mosaicked SHSR is set to no precipitation" |
| Grid 0.01 degrees, about 1.1 km N-S; 2-minute update | BAMS | "horizontal resolution of 0.01° ... equivalent to about 1.11 km" |
| Seven precipitation types; convective cap 103.8 mm/h | BAMS | "convective rain is capped at 103.8 mm h-1" |
| About 7,000 hourly gauges | BAMS | "MRMS ingests approximately 7,000 hourly rain gauges" |
| Gauge-corrected version about 1.5 h later | BAMS | "at a latency (~1.5 h) because of the gauge data availability" |
| Better than Stage II against CoCoRaHS; Stage II one relation per radar | BAMS | "MRMS radar-only QPE showed consistent improvements over SII radar-only QPE throughout the year" |
| 3D mosaic 31 vertical levels; Alaska, Hawaii, Caribbean, Guam | https://www.nssl.noaa.gov/projects/mrms/ | "3D mosaics at 31 vertical levels" (p) |
| 1973: May 24 Union City tornado, Norman Doppler radar | https://inside.nssl.noaa.gov/nsslnews/2023/05/union-city/ | "Union City Tornado (May 24, 1973)" (p) |
| Rotation signature aloft 15 to 25 minutes before touchdown; forecasters use TVS operationally | https://inside.nssl.noaa.gov/nsslnews/2023/05/union-city/ | "rotation signature that appeared aloft in the storm 15, 20, 25 minutes before" |
| WSR-88D operational early 1990s | https://inside.nssl.noaa.gov/nsslnews/2023/05/union-city/ ; http://www.nssl.noaa.gov/tools/radar/dualpol/ | "became operational in the early 1990s" ; "in the early 1990s" |
| Nearly 30 years of dual-pol development | http://www.nssl.noaa.gov/tools/radar/dualpol/ | "nearly 30 years researching" (p) |
| JPOLE 2002-2003 | http://www.nssl.noaa.gov/tools/radar/dualpol/ | "Joint Polarization Experiment (JPOLE)" 2002-2003 (p) |
| Upgraded to dual-pol during 2012 | https://www.noaa.gov/node/12876 | "During 2012, the network of WSR-88Ds was upgraded to dual polarization." |
| WDSS-II 2007 paper; NMQ 2011 paper | BAMS | "WDSS-II; Lakshmanan et al. 2007... NMQ (Zhang et al. 2011)" |
| Operational at NCEP 2014 | https://www.nssl.noaa.gov/projects/mrms/ | "Deployed operationally in 2014 at the National Centers" (p) |
| 2015 NOAA Silver Medal | https://www.nssl.noaa.gov/projects/mrms/ | "NOAA Silver Medal in 2015" (p) |
| 2016 BAMS paper, Zhang and Howard | BAMS | "by Jian Zhang, Kenneth Howard, Carrie Langston" |
| Univ. of Oklahoma may license commercially; free for government | https://www.nssl.noaa.gov/projects/mrms/ | "free for government use" (p) |
| Warning colors red/orange/green; US picture in world mosaic | content/copy/radar.json (Earthdar) | "tornado warnings outlined in red, severe thunderstorm warnings in orange" |
| HD Radar: newest 1 km, US/Canada/Germany/Japan, no loop | src/layer-info/A.js (Earthdar) | "latest picture only, with no loop" |
| Wet bias summer 2014, tropical misclassification | BAMS | "large errors were related to a wet bias in the MRMS QPE" |
| Horizontal power about 3 dB lower | BAMS | "transmit power of WSR-88D radars is about 3 dB lower" |
| Bright-band correction fails below 0 C | BAMS | "does not work when the surface temperature is below 0°C" |
| No attenuation correction for Canadian radar | BAMS | "Currently no attenuation correction is applied in MRMS." |
