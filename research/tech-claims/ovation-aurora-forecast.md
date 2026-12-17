# Claim table: ovation-aurora-forecast

Abbreviations: AUR = https://www.spaceweather.gov/products/aurora-30-minute-forecast ; KP = https://www.spaceweather.gov/products/planetary-k-index ; SOT = https://www.swpc.noaa.gov/sites/default/files/images/u33/SOTIRELIS%20SWW%202010.pdf ; STERN = https://pwg.gsfc.nasa.gov/Education/bh2_6.html ; GFZ = https://kp.gfz.de/en/about-kp ; COPY = C:/Users/JoeHa/Claude Code/earthdar/content/copy/aurora.json

| claim as written | source URL | supporting quote (<=15 words) |
|---|---|---|
| OVATION = Oval Variation, Assessment, Tracking, Intensity, and Online Nowcasting | AUR | "Oval Variation, Assessment, Tracking, Intensity, and Online Nowcasting" |
| Map of likely aurora over next 30 to 90 minutes; green oval turns red when more intense | AUR | "provides a 30 to 90 minute forecast"; "The green ovals turn red when the aurora is forecasted to be more intense." |
| Empirical model; three types of electron precipitation and proton precipitation | AUR | "an empirical model of the intensity of the aurora" |
| 2010 presentation: monoenergetic, broadband, diffuse electron types, each differing in solar wind dependence and seasons; ion aurora fourth | SOT | "There are actually four different types of aurora" ; "There are strong seasonal effects" |
| Input spacecraft at L1, 1.6 million km upstream: speed and field direction | AUR | "at the L1 orbit position at 1.6 million km (1 million miles) upstream" |
| Coupling quantity v^(4/3) B^(2/3) sin^(8/3)(theta/2) | SOT | "dFMP/dt = vSW^4/3 BT^2/3 sin^8/3(qC/2)" |
| 96 magnetic local time bins, 120 latitude bins, 4 types, 46,080 equations; last 3 hours of IMF | SOT | "4 auroral types x 96 MLT bins x 120 MLAT bins = 46,080 regression equations" |
| Lead time = solar wind travel time L1 to Earth | AUR | "The forecast lead time is the time it takes for the solar wind to travel" |
| Fallback to Kp, no lead time | AUR | "there is no forecast lead time" |
| Viewing probability linear in intensity; seen up to 1000 km away | AUR | "can be observed from as much as a 1000 km away" |
| Energy flux ranges: diffuse e- 7-25 GW; mono 1.5-10; broadband 0.6-6; ion 2.4-6 | SOT | "Diffuse e- Aurora Energy Flux 7-25 GW" |
| 1881 Fritz: about 100 nights a year | STERN | "Fritz [1881] estimated that, given clear skies, aurora could be observed about 100 nights a year" |
| 1954: identified as electrons by University of Iowa rocket | STERN | "first observed directly and identified as electrons in 1954" |
| Feldstein 1963: fixed pattern around magnetic pole; Earth rotates beneath | STERN | "forms a fixed pattern around the magnetic pole, known as the auroral oval [Feldshtein, 1963, 1969]" |
| Isis 2 launched April 1, 1971, earliest images | STERN | "The earliest images came from the Canadian Isis 2 spacecraft, launched 1 April 1971" |
| DE-1 launched August 3, 1981, successful imager | STERN | "launched 3 August 1981 ... carried a particularly successful imager" |
| 1938: Bartels introduced K-index | KP | "Julius Bartels introduced the K-index in 1938" |
| 3-hour Kp developed 1949; series back to 1932 | GFZ | "The three-hour Kp index was developed in 1949 by Julius Bartels" ; "go back to 1932" |
| 13 observatories; four operating since 1932: Lerwick, Eskdalemuir, Meanook, Sitka | GFZ | "Four of them, Lerwick, Eskdalemuir, Meanook, and Sitka, have operated since 1932." |
| 2009 Newell and colleagues developed OVATION at JHU APL | AUR | "2009: Newell and co-workers developed the OVATION model" |
| 2011 real-time version by NCEI and SWPC | AUR | "2011: NOAA (NCEI and SWPC) developed a real-time version" |
| 2013: GUVI data added; original reliable only to Kp 7; extended to Kp 8 and 9 | AUR | "was only reliable to Kp of 7" ; "Kp of 8 and 9" |
| 2016: code shared with UK Met Office, converted to Python | AUR | "2016: NOAA SWPC shared the operational IDL code with the UK Met Office" |
| October 28, 2020: version 2.0, Python, Kp up to 9, improved geomagnetic field model | https://www.weather.gov/media/notification/pdf2/scn20-98ovation_2020.pdf | "version 2.0 provides estimates for geomagnetic storms up to the maximum level of Kp = 9" |
| Map: 1 degree grid, reloaded every 5 minutes, Kp bar | COPY | "We reload it every 5 minutes." |
| Blue to red = chance not brightness; slider 3 days; beyond 90 min estimate from forecast Kp | COPY | "The color does not mean brightness to your eyes." |
| Kp 5 = G1, northern Michigan and Maine; G5 = Kp 9, Florida and southern Texas | https://www.spaceweather.gov/noaa-scales-explanation | G1 Kp 5 "Northern Michigan and Maine"; G5 Kp 9 "Florida and southern Texas (about 40 degrees)" |
| Estimated Kp uses eight magnetometers | KP | page lists eight magnetometers: Sitka, Meanook, Ottawa, Fredericksburg, Hartland, Wingst, Niemegk, Canberra |
| ACE data since Feb 16, 1998; DSCOVR since July 27, 2016; SOLAR-1 and IMAP to replace | https://www.spaceweather.gov/products/real-time-solar-wind | "SOLAR-1 and IMAP I-ALiRT will replace the legacy ACE and DSCOVR" |
| Field direction can flip within minutes; only night side visible; summer sky may never get dark | COPY | "the field direction can flip within minutes" |
