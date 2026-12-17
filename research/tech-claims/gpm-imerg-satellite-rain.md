# Claim table: gpm-imerg-satellite-rain

Quotes marked (p) are paraphrases returned by the fetch tool for that page.
IM = https://gpm.nasa.gov/data/imerg ; ATBD = https://gpm.nasa.gov/sites/default/files/2023-07/IMERG_V07_ATBD_final_230712.pdf ;
CORE = https://gpm.nasa.gov/missions/GPM/core-observatory ; GPM = https://gpm.nasa.gov/missions/GPM

| claim as written | source URL | supporting quote (max 15 words) |
|---|---|---|
| Records run from 1998 to present | ATBD | "Time domain 1998-present" |
| TRMM operation 1998-2015, GPM 2014-present | IM | "TRMM operation: 1998–2015" (p) |
| Inputs GMI, TMI, NOAA, EUMETSAT, DMSP, AMSR2, SAPHIR | IM | "partner sensors on NOAA, EUMETSAT, DMSP, AMSR2, and SAPHIR" (p) |
| GPROF Bayesian; intercalibrated to CORRA, rolling 45-day | ATBD | "intercalibrated to the CORRA product on a rolling 45-day basis" |
| Kalman filter morphing; motion vectors every half hour | ATBD | "field of motion vectors at 0.1° every half hour" |
| Infrared used only within 60 degrees; PDIR neural network | IM ; ATBD | "IR-based estimates are limited to 60°N–S" (p) ; "Artificial Neural Networks Dynamic Infrared-Rain Rate (PDIR)" |
| Grid 0.1 degree, 30 minutes | ATBD | "Resolution 0.1° ... Time interval 30 min." |
| mm per hour | IM | "Precipitation rates: mm/hr" (p) |
| Phase probability, wet-bulb diagnostic scheme | IM | "diagnostic scheme... based on surface wet bulb temperature" (p) |
| V07 all runs reach 90 N/S | IM | "near-global coverage to 90°N–S for all runs" (p) |
| Early ~4 h, Late ~14 h nominal, Final ~3.5 months (other FAQ entry 2.5) | ATBD ; IM | "'Early' sat. (~4 hr), 'Late' sat. (~14 hr), 'Final' sat.-gauge (~3.5 months" |
| Final calibrated to monthly gauge analyses | IM | "GPCC gauge analyses (Final, and Late in V07)" (p) |
| ATBD 12 July 2023, lead author Huffman | ATBD | "Prepared by: George J. Huffman ... 12 July 2023" |
| Goddard intercalibration, CPC morphing/merged IR, UC Irvine IR estimation | ATBD | "the CPC group had strong experience with quasi-Lagrangian time interpolation" |
| TRMM launched Nov 27, 1997, Tanegashima, H-II F6 | https://science.nasa.gov/mission/trmm/ | "November 27, 1997, from the Tanegashima Space Center in Japan" (p) |
| Japan supplied Precipitation Radar; spacecraft built at Goddard | https://science.nasa.gov/mission/trmm/ | "Precipitation Radar (PR), provided by NASDA" (p) |
| Designed for 3 years, operated 17 | https://science.nasa.gov/mission/trmm/ | "Design life: 3 years. It operated for 17." (p) |
| Aug 22, 2001 orbit raised 350 to 402 km | https://science.nasa.gov/mission/trmm/ | "Orbit boosted from 350 km to 402 km" (p) |
| End April 2015; re-entry South Indian Ocean; still calibrate products | https://gpm.nasa.gov/missions/trmm ; https://science.nasa.gov/mission/trmm/ | "TRMM officially ended on April 15, 2015 after the spacecraft depleted its fuel reserves." |
| GPM Core launched Feb 27, 2014 | CORE | "launched from Tanegashima Space Center, Japan, on February 27th, 2014" |
| First Ku/Ka DPR at 13.6 and 35.5 GHz; GMI 13 channels | GPM | "Ka-band radar at 35.5 GHz and a Ku-band radar at 13.6 GHz" (p) |
| 65-degree inclination, 408 km | CORE | "Inclination: 65 degrees... Altitude: 408 km ± 11 km" (p) |
| Extends to higher latitudes; light rain and snow | GPM | "extends coverage to higher latitudes and measures light rain" (p) |
| May 2018 Ka swath 245 km | CORE | "245 km after May 2018; 120 km before May 2018" (p) |
| V07 extended high latitudes; climatological gauge adjustment to Late | IM | "extends coverage to high latitudes and adds a climatological gauge adjustment" (p) |
| NASA, JAXA lead; CNES, ISRO, NOAA, EUMETSAT | GPM | "including CNES, ISRO, NOAA, and EUMETSAT" (p) |
| Earthdar layer: ~10 km, every 30 min, ~6 h behind, loop of last 6 h | src/layer-info/A.js (Earthdar) | "Pictures every 30 minutes, about 6 hours behind real time." |
| Half-hourly 0.1 deg error estimates remain research topic | ATBD | "remain a topic of research" |
| V06 left out microwave over snow/ice; earlier versions beyond 60 | IM | "Version 06 excluded microwave data over snow/ice surfaces" (p) |
