# Claim table: wavewatch-iii-ocean-waves

Sources: T02 = https://polar.ncep.noaa.gov/mmab/papers/tn208/OMB208.pdf (Tolman et al. 2002); TPB = https://polar.ncep.noaa.gov/mmab/tpbs/obsolete.tpbs/nww3tpb/nww3tpb.html; WW3 = https://polar.ncep.noaa.gov/waves/wavewatch/; ECMWF = https://www.ecmwf.int/sites/default/files/elibrary/2007/10244-progress-ocean-wave-forecasting.pdf

| claim as written | source URL | supporting quote (<=15 words) |
|---|---|---|
| Significant wave height = average height of highest third of waves | T02 | "defined as the average height of the 33% of the waves that are the highest" |
| Hs equals four times the square root of the spectrum's total energy | T02 | Eq. (1): Hs = 4 [ integral F(f,theta) df dtheta ]^(1/2) |
| Model solves the energy/action balance; sources: wind input, whitecapping, bottom friction, nonlinear interactions; nonlinear term does not change total energy | T02 | "source terms ... wind input, nonlinear interactions, whitecapping dissipation, and bottom friction" |
| Bending of waves by depth and currents | WW3 | "Refraction and straining from depth and current variations" |
| First version: 1 degree lat by 1.25 degree lon grid | T02 | "spatial resolution of 1 x 1.25 in latitude and longitude" |
| 25 frequencies, 0.041 to 0.42 Hz, 10% steps; 24 directions, 15 degrees | T02 | "25 frequencies, ranging from 0.041 to 0.42 Hz with a 10% increment" |
| One-hour global time step | T02 | "The global time step is tg = 3600 s" |
| Garden sprinkler effect; correction used | T02 | "disintegration of a continuous swell field into individual discrete swell fields" (paraphrase); modified equations of Booij and Holthuijsen used |
| Winds adjusted to 10 m from analysis/forecast at 3-hour intervals | TPB | "adjusted to a 10 m height" ; T02: "available at 3-h intervals" |
| Good winds needed for good wave forecasts | T02 | "Without good winds, even the best wave model will have no chance" |
| March 22, 2021 GFS v16: wave model coupled | https://www.emc.ncep.noaa.gov/emc/pages/numerical_forecast_systems/gfs/implementations.php | "The WAVEWATCH III wave model is coupled to the GFS" (v16.0, March 22, 2021) |
| 1944 first operational wave forecasts for Normandy; Sverdrup and Munk 1946, 1947 | T02 | "first operational wave forecasts were made in preparation for the Normandy invasion" |
| Parametric description and empirical wind sea and swell laws | ECMWF | "introduced a parametrical description of the sea state ... empirical windsea and swell laws" |
| 1956-1957 Gelci spectral method | T02 | "After the pioneering work of Gelci et al. (1956, 1957)" |
| July 1956 first computer wave forecasts for the NWS | T02 | "first computer-generated wave forecasts for the NWS were made in July 1956" |
| NOW operational 1985 (second generation) | T02 | "became operational in 1985" |
| SWAMP: nine models, hurricane max wave height 8 to 25 m | ECMWF | "maximum significant wave height ranged between 8 and 25 metres" |
| WAM group formed end of 1984 | ECMWF | "The WAM group was formed at the end of 1984" |
| WAM described 1988; NCEP WAM cycle 4 replaced NOW in 1994 | T02 | "In 1994, an implementation of WAM cycle 4 replaced the global NOW model" |
| Development of WAVEWATCH III started 1993 | T02 | "Development of this model started in 1993" |
| Based on Delft WAVEWATCH and NASA Goddard WAVEWATCH II; Tolman principal author | WW3 | "descends from WAVEWATCH (Delft University of Technology ...) and WAVEWATCH II (NASA Goddard" |
| Operational March 9, 2000, replacing WAM | T02 | "formally became operational at NCEP on 9 March 2000" |
| Bulletin planned late fall 1999 | TPB | "operational implementation in late Fall 1999" |
| v3.14 framework; community on GitHub; partners; 6.07 on March 21, 2019 | WW3 | "The latest version of WAVEWATCH III is 6.07, released on 21 March 2019." |
| GFS-Wave: runs 00/06/12/18 UTC, 3-hour maps to 72 h; 0.25 degree about 28 km thinned to 0.5 | C:/Users/JoeHa/Claude Code/earthdar/content/copy/waves.json | "gives a map every 3 hours up to 72 hours ahead" |
| Wind waves 4-7 s; swell 12 s or longer; three strongest swell trains | C:/Users/JoeHa/Claude Code/earthdar/content/copy/waves.json | "Periods of 12 seconds and longer are swell from distant storms" |
| Buoys: NDBC, updates every 10 minutes | C:/Users/JoeHa/Claude Code/earthdar/content/copy/waves.json | "updates arrive every 10 minutes" |
| About one wave in a hundred nearly twice significant height | C:/Users/JoeHa/Claude Code/earthdar/content/copy/waves.json | "About one wave in a hundred will be nearly twice as high" |
| WAVEWATCH III beat WAM in Tropics and Southern Hemisphere; similar at northern high latitudes | T02 | "NWW3 outperforms WAM in the Tropics and in the Southern Hemisphere" |
