| claim as written | source | short supporting quote |
|---|---|---|
| 86 passes, 4-14 Dec 2026, six places; fit 0.09 mag rms | code | public/js/sat-engine.js magnitude() comment; tools/sat-engine.test.mjs |
| visible only when lit and observer dark, a few hours after sunset / before sunrise | 2 | "only visible a few hours after sunset, or before sunrise" |
| HA cut-off -6 degrees Sun altitude | 2 | "cut-off of -6° sun altitude" |
| civil twilight = Sun 6 degrees below; artificial light needed after | 1 | "6 degrees below the horizon" |
| shadow entry at 19.8 deg Sun depression for overhead 400 km | calc | arccos(6378.137/6778.137) = 19.78 deg |
| ~55 min to cross that range at equator | calc | 13.8 deg at 15 deg per hour |
| high-latitude summer, satellites visible all night | 2 | "seen the whole night through" |
| inverse-square, phase angle, flat-panel orientation | 8 | "brightness varies in accordance with its inverse square" |
| 400 km overhead vs about 1,440 km at 10 deg; 2.8 mag, factor 13 | calc | spherical Earth, R = 6378.137 + 400 |
| Venus max visual magnitude -4.8 | 9 | "Maximum visual magnitude -4.8" |
| ISS brighter than Venus and Sirius | 12 | "brighter than both the brightest planet, Venus" |
| ISS std -1.75, Tiangong 0.05, Hubble 2.27, slope -0.74 | code | pipeline/sats/build-orbits.mjs; sat-engine.js |
| ~0.2 mag good for ISS/Tiangong/Hubble, 1-2 mag Starlink | code | sat-engine.js header comment |
| attitude unknown, estimates a rough guide | 2 | "only be treated as a rough guide" |
| tumbling, peaks several per second to once a minute | 2 | "several per second, to once every minute" |
| 830 Starlink magnitudes, mean 4.63 at 550 km; flares 10,000x | 8 | "mean of 830 visual magnitudes ... is 4.63" |
| ISS speed five miles per second (~8 km/s) | 10 | "speed of five miles per second" |
| overhead pass about 6 min above 10 deg | calc | half-angle 12.1 deg, period 92.6 min |
| ISS west to east | 11 | "west to east on an orbital inclination" |
| elements fitted from SSN observations; refresh after 2 h; updates few times a day | 6 | "more than 2 hours old" |
| mean elements made with SGP4; other models give errors | 3 | "SGP4 must be used to generate accurate predictions" |
| public SGP4 diverged from DoD code; 2006 reconciled version | 4 | "no longer matches the code used by DoD" |
| 100 m/day, ten-fold better than SGP4 | 5 | "increases at a typical rate of 100 meters per day" |
| ~1 km a day for SGP4 (inference); 1 km = 0.13 s | 5 / calc | tenfold gain; 1 km / 7.7 km/s |
| visual observers: binoculars to mag 8, 0.2 accuracy; 50 mm 7x | 7 | "accuracy of 0.2 magnitudes" |
| Meeus Sun 0.01 deg; shadow 12 s; cylinder; 2 s; 10 deg / 15 deg cutoffs | code | sat-engine.js lines 6, 62-63; sat-view.js 109-112 |
