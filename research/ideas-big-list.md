# Earthdar: big list of new map ideas (2026-12-07)

Read first: `src/catalog.js` (123 page slugs: weather, radar, satellite, hazards, quakes, fires, space, ocean, air quality, transport, cameras, garden zones, tap water, time zones, terrain, land cover, night lights, glaciers, coral bleaching ...) and `research/seo-keywords.md`. Nothing below repeats an existing slug. Where an idea is a sharper page on something the site already shows (for example light pollution on the night-lights layer), it is marked "(extends existing)".

## How to read this
Line format: `# Map name | main search phrases | DEMAND (evidence) | best open source (license) | cadence | effort`.

Evidence codes (these are NOT search volumes; no paid keyword tool was used):
- **AC10** = on 2026-12-07 Google autocomplete returned a full set of 10 suggestions for "<phrase> map", including place, "near me", "usa", year or "live" variants. It shows people really type the phrase, in several variants (each variant is a possible page). Fetched by me.
- **AC-noisy** = autocomplete full but dominated by games, place names or other meanings (e.g. "dam map" = game maps); real demand is lower than it looks.
- **EX:name** = a well-known single-purpose site lives on the query (from memory, not re-fetched): lightpollutionmap.info, flightradar24, marinetraffic, submarinecablemap.com, windy, thetruesize.com, etc.
- **K** = my own judgment from how the topic is searched; no direct check. Treat as a guess.
- Rating scale: very high / high / medium / low.

License shorthand: PD = public domain / US-government work; CC0; CC BY (credit); ODbL (OpenStreetMap-style: credit, share changes to the data); CC BY-SA; NC = non-commercial only (NOT usable on an ad site); unk = license unknown, check first.
`*` = data open for commercial use AND demand high or very high. Cadence: Live / Daily / Static. Effort: S (one layer, ready file or API), M (join and clean data, some per-place pages), L (heavy processing, tiles, many pages).

Verified on the web this session: TeleGeography submarine-cable data is sold as an annual commercial license (only its published maps/screenshots are CC BY-SA), so it is not free to use on an ad site; the Global Power Plant Database is CC BY 4.0 but unmaintained since v1.3.0 (2022); Global Fishing Watch is CC BY-NC (not for an ad site). Every other license cell is from memory and must be re-checked at the source before building.

---
## 1. People and society
1. World Population Density Map | population density map, world population map | high (K) | WorldPop / GHSL (CC BY 4.0) | static | M *
2. Population Growth Map by Country | population growth rate map | medium (K) | World Bank (CC BY 4.0) | static | S
3. Median Age Map | median age by country map | medium (K) | UN WPP (CC BY 3.0 IGO) | static | S
4. Life Expectancy Map | life expectancy map world | high (K) | World Bank / OWID (CC BY 4.0) | static | S *
5. Birth Rate Map | fertility rate map | medium (K) | World Bank (CC BY 4.0) | static | S
6. Literacy Rate Map | literacy rate map of the world | medium (K) | World Bank (CC BY 4.0) | static | S
7. Urbanization Map | urban population map | low (K) | World Bank (CC BY 4.0) | static | S
8. Largest Cities Map | biggest cities in the world map | high (K) | GeoNames (CC BY 4.0) / Natural Earth (PD) | static | S *
9. Megacities Map | megacities map | medium (K) | UN WUP (CC BY 3.0 IGO) | static | S
10. US Population by County Map | us population map by county | high (K) | Census (PD) | static | M *
11. US Median Household Income by County | median income map by county | high (K) | Census ACS (PD) | static | M *
12. US Racial Dot Map | us demographics map, racial dot map | high (K; EX:Cooper Center dot map) | Census (PD) | static | L *
13. US Median Age by County | median age by county | low (K) | Census ACS (PD) | static | M
14. US Education Level Map | educational attainment map | medium (K) | Census ACS (PD) | static | M
15. US Commute Time Map | average commute time by county | medium (K) | Census ACS (PD) | static | M
16. US Veterans Map | veteran population by county | low (K) | Census ACS (PD) | static | M
17. US Broadband Map | broadband map by address | medium (K) | FCC National Broadband Map (PD) | static | M
18. Internet Speed by Country Map | internet speed map world | medium (AC10: usa/world/europe) | Ookla Open Data (CC BY-NC-SA: NC) | static | M
19. Human Development Index Map | hdi map | medium (K) | UNDP (CC BY 3.0 IGO) | static | S
20. Happiest Countries Map | happiness map world | medium (K) | World Happiness Report (check) | static | S
21. Gender Gap Map | gender gap index map | low (K) | World Bank (CC BY 4.0) | static | S
22. Refugee Map | refugees by country map | low (K) | UNHCR (CC BY 4.0) | daily | M
23. Migration Map | migration map world | medium (K) | UN DESA / OWID (CC BY) | static | M
24. US State-to-State Migration Map | where people are moving map | medium (K) | Census / IRS SOI (PD) | static | M
25. Internet Users Map | internet penetration map | low (K) | World Bank (CC BY 4.0) | static | S

## 2. Health
26. COVID Map (current) | covid map now, covid map today | medium (AC10: 2026/now/today, fading) | CDC (PD); WHO = NC | daily | M
27. Flu Activity Map | flu map today, flu map usa | high (AC10: 2026/today/usa) | CDC FluView (PD) | daily | M *
28. Measles Outbreak Map | measles map usa 2026 | high (AC10: 2026/usa/state) | CDC (PD) | daily | S *
29. Wastewater Virus Map | wastewater covid map | medium (K) | CDC NWSS (PD) | daily | M
30. Tick Map | tick map usa, tick map california | high (AC10) | CDC tick surveillance (PD) | static | S *
31. Mosquito Map | mosquito map usa, of the world | medium (AC10) | CDC / ECDC (PD / CC BY) | static | M
32. West Nile Virus Map | west nile virus map | medium (K) | CDC / USGS (PD) | daily | S
33. Lyme Disease Map | lyme disease map | medium (K) | CDC (PD) | static | S
34. Malaria Risk Map | malaria map | low (K) | Malaria Atlas Project (CC BY 3.0) | static | M
35. Obesity Rate Map | obesity map by state | medium (AC10) | CDC BRFSS (PD) | static | S
36. Cancer Rates Map | cancer map us | medium (AC10) | CDC / NCI (PD) | static | M
37. Hospitals Map | hospitals near me map | medium (AC-noisy) | CMS (PD) / OSM (ODbL) | static | M
38. Pharmacy Map | pharmacy near me map | low (K) | OSM (ODbL) | static | M
39. Trauma Centers Map | trauma center map | low (K) | OSM (ODbL) | static | S
40. Health Professional Shortage Map | HPSA map | low (K) | HRSA (PD) | static | S
41. Smoking Rates Map | smoking rate by state | low (K) | CDC (PD) | static | S
42. Vaccination Rates Map | vaccination rate map | medium (K) | CDC (PD) | static | M
43. Rip Current Risk Map | rip current map | medium (K) | NWS (PD) | daily | M
44. UV Index Map | uv index map world | high (K; EX:temis and weather sites) | NASA OMI / Copernicus CAMS (PD / free incl. commercial) | daily | M *
45. How Long to Sunburn Map | sunburn time map | low (K) | same as UV | daily | S
46. Nursing Home Quality Map | nursing homes map | medium (K) | CMS Care Compare (PD) | static | M
47. Urgent Care / ER Wait Map | urgent care near me map | medium (K) | CMS / OSM | static | M

## 3. Money and housing
48. Cost of Living Map | cost of living map usa | high (AC10: usa 2026) | BEA regional price parities (PD) | static | S *
49. Home Prices Map | home prices map usa | high (AC10) | Census ACS (PD); Zillow ZHVI (unk) | static | M
50. Rent Prices Map | rent map usa, rent map nyc | high (AC10) | HUD Fair Market Rents (PD) | static | M *
51. Median Home Value by County | home value map county | medium (K) | Census ACS (PD) | static | M
52. Property Tax Rate Map | property tax map by county / by state | high (AC10) | Census ACS (PD) | static | M *
53. State Income Tax Map | state income tax map | medium (K) | state sites (PD, hand-collected) | static | S
54. Sales Tax Rate Map | sales tax map by state | medium (K) | state sites (PD, scrape) | static | M
55. Gas Prices Map | gas prices map usa | very high (AC10: usa/near me/today) | EIA state averages (PD); station level restricted | daily | M *
56. Electricity Prices Map | electricity rates by state map | medium (K) | EIA (PD) | static | S
57. Minimum Wage Map | minimum wage map usa 2026 | high (AC10: 2026) | US DOL (PD) | static | S *
58. Unemployment Rate Map | unemployment map by state / county | medium (K) | BLS (PD) | daily | S
59. GDP by Country Map | gdp map of the world | high (AC10: world/europe/usa) | World Bank (CC BY 4.0) | static | S *
60. GDP per Capita Map | gdp per capita map | high (K) | World Bank (CC BY 4.0) | static | S *
61. Poverty Rate Map | poverty map usa / by county | medium (AC10) | Census SAIPE (PD) | static | S
62. Inflation by Country Map | inflation map world | medium (K) | World Bank (CC BY 4.0) | static | S
63. Debt to GDP Map | national debt map | low (K) | World Bank / IMF (check) | static | S
64. Average Salary by Country Map | average salary map | medium (K) | OECD (CC BY 4.0) | static | S
65. Big Mac Index Map | big mac index map | low (K) | The Economist GitHub (CC BY 4.0) | static | S
66. Currency Map | currency by country map | low (K) | Natural Earth + ISO list (PD) | static | S
67. Billionaires Map | billionaires by country map | low (K) | Forbes (restricted) | static | M
68. Company Headquarters Map | fortune 500 headquarters map | low (K) | Wikidata (CC0) | static | M
69. Opportunity Zones Map | opportunity zones map | low (K) | HUD / CDFI (PD) | static | S
70. Food Desert Map | food desert map | medium (K) | USDA Food Access Atlas (PD) | static | S
71. Rent Burden Map | rent burden map | low (K) | Census ACS (PD) | static | M
72. Egg / Grocery Prices Map | egg prices map | medium (K) | BLS average prices (PD) | daily | S

## 4. Politics and borders
73. Time Zone Map (city pages; layer exists) | time zone map usa, time zone map world | very high (K; EX:timeanddate) | OSM tz boundaries (ODbL) | static | S *
74. Area Code Map | area code map usa | high (K) | NANPA / Census (PD) | static | M *
75. ZIP Code Map | zip code map, zip code lookup | very high (K) | Census ZCTA (PD) | static | M *
76. Congressional District Map | congressional district map by address | high (K) | Census TIGER (PD) | static | M *
77. State Legislative District Map | state senate district map | medium (K) | Census TIGER (PD) | static | M
78. US Election Results Map | election map 2026 / results | very high (AC10: 2026/2024/results) | MIT Election Lab (CC0); AP restricted | live in season | L *
79. Presidential Election Map by County | county election map | high (AC10) | MIT Election Lab (CC0) | static | M *
80. Electoral College Map | electoral college map | high (K) | MIT (CC0) | static | S *
81. Red States Blue States Map | red state blue state map | medium (K) | MIT (CC0) | static | S
82. World Elections Map | elections around the world map | low (K) | Wikidata (CC0) | static | M
83. Countries of the World Map (clickable) | world map with countries | very high (K) | Natural Earth (PD) | static | S *
84. Capital Cities Map | capitals of the world map | high (K) | Natural Earth (PD) | static | S *
85. Flags of the World Map | flags map of the world | medium (AC10) | Wikimedia Commons (PD / varies) | static | M
86. Driving Side Map | which side of the road map | high (AC10: world/geoguessr/europe) | OSM driving_side (ODbL) | static | S *
87. Plug Types Map | plug types map world | high (AC10) | Wikipedia (CC BY-SA) | static | S
88. Voltage and Frequency Map | voltage by country map | medium (K) | Wikipedia (CC BY-SA) | static | S
89. Languages Map | languages map of the world | high (AC10) | Glottolog (CC BY 4.0) | static | M *
90. Official Languages Map | official language by country | medium (K) | CIA Factbook (PD) | static | S
91. Religions Map | religions map of the world | high (AC10) | CIA Factbook (PD) | static | S *
92. Visa-Free Travel Map | visa map for us citizens | high (AC10) | Wikipedia (CC BY-SA); Passport Index restricted | static | M
93. Strongest Passports Map | passport index map | medium (K) | Wikipedia (CC BY-SA) | static | S
94. Age of Consent Map | age of consent map | medium (AC10; sensitive, ad-unsafe) | Wikipedia (CC BY-SA) | static | S (owner decision)
95. Legal Drinking Age Map | drinking age map | medium (K) | Wikipedia (CC BY-SA) | static | S
96. Marijuana Legalization Map | weed legal states map | high (K) | NCSL / Wikipedia (CC BY-SA) | static | S
97. Death Penalty Map | death penalty by state / country | medium (K) | Wikipedia (CC BY-SA) | static | S
98. Gun Laws by State Map | open carry map | medium (K) | state codes (PD) | static | M
99. Abortion Laws Map | abortion laws map | medium (K; ad-sensitive) | KFF / Guttmacher (unk) | static | S (owner decision)
100. Same-Sex Marriage Legal Map | same sex marriage map world | medium (K) | Wikipedia (CC BY-SA) | static | S
101. Empire Maps (British, Soviet, Ottoman) | british empire map | medium (K) | Natural Earth + historical (CC BY) | static | M
102. Disputed Territories Map | disputed borders map | low (K) | Natural Earth (PD) | static | S
103. NATO and EU Members Map | nato members map, eu countries map | high (K) | Natural Earth + Wikidata (PD / CC0) | static | S *
104. Schengen Area Map | schengen map | high (K) | Wikidata (CC0) | static | S *
105. Eurozone Map | eurozone countries map | medium (K) | Wikidata (CC0) | static | S
106. BRICS / G7 / G20 Map | brics countries map | medium (K) | Wikidata (CC0) | static | S
107. UN Members Map | un members map | low (K) | Wikidata (CC0) | static | S
108. Country Calling Codes Map | country codes map | medium (K) | ITU / Wikidata (CC0) | static | S
109. Country Domain (TLD) Map | country domains map | low (K) | IANA (PD) | static | S
110. Embassies Map | embassy near me map | medium (AC-noisy) | OSM (ODbL) | static | M
111. Military Bases Map | military bases map us / world | high (AC10) | DoD site list (PD) / OSM (ODbL) | static | M *
112. Nuclear Weapons States Map | nuclear powers map | medium (K) | SIPRI / FAS (check) | static | S
113. Prisons Map | prisons map us | low-medium (AC-noisy) | HIFLD (withdrawn 2025?) / OSM (ODbL) | static | M
114. Island Nations Map | island countries map | medium (K) | Natural Earth (PD) | static | S
115. Landlocked Countries Map | landlocked countries map | medium (K) | Natural Earth (PD) | static | S
116. US Counties Map | us county map | high (K) | Census (PD) | static | S *
117. US States and Capitals Map | us states and capitals map | very high (K; school traffic) | Census (PD) | static | S *
118. Canada Provinces Map | canada map provinces | high (K) | Statistics Canada (OGL) | static | S
119. UK Counties Map | uk counties map | high (K) | ONS (OGL) | static | S
120. European Countries Map | europe map countries | very high (K) | Natural Earth (PD) | static | S *
121. Africa / Asia / South America Country Maps | africa map countries | very high (K) | Natural Earth (PD) | static | S *
122. Indian States Map | india map with states | very high (K) | Natural Earth (PD; border caveats) | static | S *

## 5. Travel
123. US National Parks Map | national parks map usa | very high (AC10: usa/california/checklist) | NPS API (PD) | static | S *
124. National Parks Checklist Map | national parks checklist | high (AC10) | NPS (PD) | static | S *
125. National Forests Map | national forest map | medium (K) | USFS (PD) | static | M
126. National Monuments Map | national monuments map | medium (K) | NPS / BLM (PD) | static | S
127. State Parks Map | state parks near me map | high (K) | PAD-US (PD) | static | M *
128. UNESCO World Heritage Sites Map | unesco world heritage map | high (K) | UNESCO list (unk); Wikidata (CC0) | static | S
129. Airports of the World Map | airport map usa | high (AC10) | OurAirports (PD) | static | S *
130. Airport Terminal Maps | airport map lax | high (AC10) | OSM (ODbL) | static | L
131. Railway Map of the World | railway map usa / india / california | high (AC10) | OSM (ODbL) | static | L
132. Amtrak Routes Map | amtrak map | high (K) | BTS (PD) | static | S *
133. Europe Rail Map | rail map europe 2026 | high (AC10) | OSM (ODbL) | static | M
134. High-Speed Rail Map | high speed rail map | medium (K) | OSM (ODbL) | static | M
135. Subway Maps of the World | subway map new york / los angeles | very high (AC10) | agency GTFS (mixed) | static | L
136. Hiking Trails Map | hiking trails map near me | very high (AC10) | OSM (ODbL) / USGS (PD) | static | L *
137. Appalachian / Pacific Crest Trail Map | appalachian trail map | high (K) | NPS / USFS (PD) | static | S *
138. Long-Distance Trails Map | thru hike map | medium (K) | OSM (ODbL) | static | M
139. Bike Trails Map | bike map near me | high (AC10) | OSM (ODbL) | static | L
140. Rail Trails Map | rail trail map | medium (K) | OSM (ODbL) | static | M
141. Ski Resorts Map | ski resorts map usa / colorado / europe | very high (AC10) | OSM / OpenSkiMap (ODbL) | static | M *
142. Ski Conditions Map | ski conditions map | high (K) | resort feeds (restricted) + snow layer | daily | L
143. Beaches Map | beaches map near me | high (AC10) | OSM (ODbL) | static | M *
144. Best Beaches by Country | best beaches map | medium (K) | Wikidata (CC0) | static | M
145. Surf Spots Map | surf spots map bali / tenerife | high (AC10) | OSM / Wikidata (ODbL / CC0) | static | M
146. Scuba Dive Sites Map | dive sites map cozumel / bonaire | high (AC10) | OSM (ODbL) | static | M
147. Wreck Diving Map | wreck dive map | low (K) | NOAA (PD) | static | S
148. Lighthouses Map | lighthouse map | high (AC10, game noise) | OSM (ODbL) / Wikidata (CC0) | static | M *
149. Castles Map | castles map uk / europe / scotland | high (AC10) | OSM (ODbL) / Wikidata (CC0) | static | M *
150. Palaces Map | palaces of europe map | low (K) | Wikidata (CC0) | static | S
151. Cathedrals Map | cathedrals map | low (K) | Wikidata (CC0) | static | S
152. Breweries Map | brewery map near me / vermont | high (AC10) | OSM (ODbL); OpenBreweryDB | static | M *
153. Distilleries / Whisky Map | whisky distilleries map scotland | medium (K) | OSM (ODbL) | static | S
154. Wineries Map | wineries near me map | high (K) | OSM (ODbL) | static | M
155. Golf Courses Map | golf courses map near me / usa | high (AC10) | OSM (ODbL) | static | M *
156. Campgrounds Map | campgrounds map | high (AC10) | RIDB recreation.gov (PD) / OSM | static | M *
157. RV Parks Map | rv parks map usa | medium (AC10) | OSM (ODbL) | static | M
158. Dispersed / Free Camping Map | free camping map, blm camping | medium (K) | BLM (PD) | static | M
159. Waterfalls Map | waterfalls map near me | high (AC10) | OSM (ODbL) / Wikidata | static | M *
160. Hot Springs Map | hot springs map usa / idaho | high (AC10) | NOAA NGDC (PD) / OSM | static | S *
161. Caves Map | caves near me map | medium (AC-noisy) | NPS (PD) / OSM | static | S
162. Scenic Byways Map | scenic drives map | medium (K) | FHWA (PD) | static | S
163. Route 66 / Historic Highways Map | route 66 map | high (K) | NPS (PD) / OSM | static | S *
164. Theme Parks Map | theme park map | medium (K) | OSM (ODbL) | static | S
165. Zoos Map | zoos near me map | medium (K) | OSM (ODbL) | static | S
166. Aquariums Map | aquariums map | low (K) | OSM (ODbL) | static | S
167. Museums Map | museums near me map | medium (K) | OSM / Wikidata | static | M
168. Cemeteries Map | cemetery map near me | medium (AC10) | OSM (ODbL) | static | M
169. Ferry Routes Map | ferry map | medium (K) | OSM (ODbL) | static | M
170. Cruise Ports Map | cruise ports map | medium (K) | UN LOCODE (PD) / Wikidata | static | S
171. Toll Roads Map | toll roads map california / usa | high (AC10) | OSM (ODbL) | static | M
172. Heritage Railways Map | steam railway map | low (K) | OSM (ODbL) | static | S
173. Highest Peaks / 14ers Map | highest peaks map, 14ers colorado | high (K) | USGS GNIS (PD) / Wikidata | static | S *

## 6. Nature and animals
174. Bird Migration Map | bird migration map live / 2026 | high (AC10) | BirdCast (check); eBird = NC | daily in season | L
175. Bird Migration Forecast (radar-based) | migration forecast tonight | medium (K) | NEXRAD (PD), own derivation | daily | L
176. Bird Range Maps | range map of <bird> | medium (K) | GBIF (CC0 / CC BY per record) | static | L
177. Shark Attack Map | shark attack map usa / 2026 | high (AC10) | Global Shark Attack File (unk) | static | M
178. Shark Tracker Map | shark tracker live | high (K; EX:OCEARCH) | OCEARCH (restricted) | live | blocked
179. Whale Watching Map | whale watching map australia / vancouver | medium (AC10) | OBIS / GBIF (CC BY) + OSM | static | M
180. Whale Sightings Map | whale sightings today | medium (K) | OBIS-SEAMAP (mixed, check) | daily | M
181. Sea Turtle Nesting Map | sea turtle nesting map | low (K) | OBIS-SEAMAP (check) | static | S
182. Black Bear Range Map | black bear range map | medium (K) | state agencies / IUCN (check) | static | S
183. Wolf Range Map | wolf population map | medium (K) | USFWS (PD) | static | S
184. Mountain Lion Sightings Map | cougar sightings map | low (K) | state data (varies) | static | M
185. Alligator / Crocodile Range Map | alligator range map | medium (K) | GBIF (CC BY) | static | S
186. Venomous Snakes Map | venomous snakes by state | medium (K) | GBIF (CC BY) | static | M
187. Brown Recluse Spider Map | brown recluse range map | medium (K) | GBIF (CC BY) | static | S
188. Fall Foliage Map | fall foliage map, fall colors map | very high (K; seasonal; EX:smokymountains.com) | NOAA temp + NASA NDVI (PD) own model | daily in season | M *
189. Wildflower Bloom Map | wildflower bloom map | high (K; seasonal) | iNaturalist (CC BY / CC0 per obs) | daily | M *
190. Cherry Blossom Forecast Map | cherry blossom forecast map | high (K; seasonal) | USA-NPN (PD) + own model | daily | M *
191. Spring Leaf-Out Map | spring leaf out map | medium (K) | USA-NPN (PD) | daily | S
192. Bioluminescent Bays Map | bioluminescence map | medium (K) | Wikidata (CC0) + moon phase | static | S
193. Morel Mushroom Map | morel map, morel forecast | high (K; seasonal) | iNaturalist (CC BY) + NOAA soil temp | daily | M *
194. Fishing Map (lakes, ramps) | fishing map app / near me | high (AC10) | OSM / state data (ODbL / varies) | static | L
195. Fishing Forecast (SST, chlorophyll) | fishing forecast map | medium (K) | NOAA CoastWatch (PD) | daily | M
196. Boat Ramps Map | boat ramp near me | medium (K) | OSM (ODbL) | static | M
197. Hunting Units / WMA Map | hunting unit map | medium (K) | PAD-US (PD) | static | M
198. Invasive Species Map | invasive species map | medium (K) | USGS NAS (PD); EDDMapS (check) | static | M
199. Spotted Lanternfly Map | spotted lanternfly map | medium (K) | USDA (PD) | static | S
200. Zebra Mussel Map | zebra mussel map | low (K) | USGS NAS (PD) | static | S
201. Lionfish Map | lionfish map | low (K) | USGS NAS (PD) | static | S
202. Asian Hornet Map | hornet sightings | low (K) | WSDA (PD) | static | S
203. Endangered Species Map | endangered species map | medium (K) | USFWS (PD) | static | M
204. Biodiversity Hotspots Map | biodiversity hotspots map | medium (K) | Conservation Intl (CC BY 4.0) | static | S
205. Protected Areas Map (World) | protected areas map | medium (K) | WDPA (NC without license) | static | M
206. Wildlife Refuges Map | wildlife refuge map | medium (AC10) | USFWS (PD) | static | S *
207. Wild Horse Herds Map | wild horse map | low (K) | BLM (PD) | static | S
208. Monarch Butterfly Migration Map | monarch migration map | high (K; seasonal) | Journey North (unk) | daily | M
209. Hummingbird Migration Map | hummingbird migration map | high (K) | Journey North (unk) | daily | M
210. Salmon Run Map | salmon run map | low (K) | state (varies) | static | S
211. Deer Density Map | deer population map | low (K) | state (varies) | static | M
212. Dog Parks Map | dog parks near me map | medium (K) | OSM (ODbL) | static | M
213. Pollinator / Bee Map | pollinator map | low (K) | GBIF (CC BY) | static | S
214. Bat Colonies Map | bat map | low (K) | USGS (PD) | static | S

## 7. Sky and space (beyond existing)
215. Light Pollution Map (extends night lights) | light pollution map usa / california / 2026 | very high (AC10; EX:lightpollutionmap.info) | VIIRS (PD) + Falchi atlas (CC BY 4.0) | static (yearly) | M *
216. Bortle Scale Map | bortle scale map by state | high (AC10) | Falchi atlas (CC BY 4.0) | static | S *
217. Dark Sky Map | dark sky map near me | high (AC10) | VIIRS + atlas (PD / CC BY) | static | S *
218. Dark Sky Parks Map | dark sky parks map usa / michigan | high (AC10) | DarkSky list (unk); Wikidata (CC0) | static | S
219. Milky Way Visibility Forecast | milky way tonight | high (K) | NOAA clouds + sun/moon calc (PD) | daily | M *
220. Total Solar Eclipse Path Maps (2026, 2027, 2028, 2045) | solar eclipse path map | very high (K; 2026-08-12 Spain/Iceland, 2027-08-02) | NASA / Espenak (PD) | static | S (partly in src/eclipse2027*) *
221. Lunar Eclipse Map | lunar eclipse visibility map | high (K) | NASA (PD) | static | S *
222. Annular Eclipse Map | ring of fire eclipse map | medium (K) | NASA (PD) | static | S
223. Next Eclipse Near Me | next eclipse by city | high (K) | NASA (PD) | static | M *
224. Star Visibility Map | how many stars can I see | medium (K) | Falchi atlas (CC BY) | static | S
225. Planets Visible Tonight | planets visible tonight | high (K) | own astronomy calc | daily | M *
226. Comet Tracker Map | comet map | medium (K) | JPL (PD) | daily | M
227. Near-Earth Asteroids Map | asteroids near earth | medium (K) | JPL CNEOS (PD) | daily | M
228. Meteorite Landings Map | meteorite map | medium (AC10) | NASA (PD) | static | S
229. Impact Craters Map | impact craters map | medium (K) | Earth Impact Database (unk); Wikidata | static | S
230. Fireball / Bolide Map | fireballs map | medium (K) | NASA CNEOS (PD) | daily | S
231. UFO Sightings Map | ufo sightings map live / usa / worldwide | very high (AC10) | NUFORC (unk) | static | M
232. Rocket Launch Visibility Map | can I see the launch | high (K) | own geometry + Launch Library 2 (check) | live | M
233. Space Debris Map | space debris map | medium (K) | CelesTrak (check) | daily | M
234. Starlink Coverage Map | starlink map coverage | high (AC10) | own from CelesTrak (check) | daily | M
235. Mars Map | mars map 3d | medium (AC-noisy) | NASA MOLA (PD) | static | L
236. Moon Map | moon map 3d | medium (AC-noisy) | NASA LRO (PD) | static | L
237. Moon Landing Sites Map | apollo landing sites map | medium (K) | NASA (PD) | static | M
238. Day Length Map | length of day, daylight hours | high (K) | own calc | static | M *
239. Midnight Sun / Polar Night Map | midnight sun map | medium (K) | own calc | daily | M
240. Sun Path Map | sun path | medium (K; EX:suncalc) | own calc | live | S

## 8. Energy and infrastructure
241. Power Plants Map | power plants map usa | high (AC10) | EIA-860 (PD) / GPPD (CC BY 4.0, 2022) | static | M *
242. Nuclear Power Plants Map | nuclear power plants map | high (K) | NRC (PD) / Wikidata (CC0) | static | S *
243. Wind Farms Map | wind farms map uk / europe | high (AC10) | USGS wind DB (PD) / OSM | static | M *
244. Solar Farms Map | solar farms map usa / australia / uk | high (AC10) | USGS PV DB (PD) / OSM | static | M *
245. Dams Map | dams map usa | medium (AC-noisy) | USACE NID (PD) / GRanD (CC BY 4.0) | static | M
246. Coal Plants Map | coal plants map | medium (K) | EIA (PD) / GEM (CC BY 4.0) | static | S
247. LNG Terminals Map | lng terminals map | medium (K) | EIA / GEM | static | S
248. Oil Refineries Map | refineries map | medium (K) | EIA (PD) | static | S
249. Pipeline Map | pipeline map usa / texas | high (AC10) | EIA / PHMSA (PD) | static | M
250. Power Grid Map | power grid map usa | high (K) | OSM (ODbL); HIFLD withdrawn 2025? | static | L
251. Substations Map | substations map | low (K) | OSM (ODbL) | static | M
252. Electric Utility Territory Map | who is my electric company | high (K) | EIA 861 (PD) | static | M *
253. Grid Carbon Intensity Map | electricity map, carbon intensity | medium (K; EX:electricitymaps) | ISO feeds (varies) | live | L
254. Submarine Cables Map | submarine cable map | very high (EX:submarinecablemap.com) | TeleGeography = paid license (verified); OSM weak | static | M (data blocker)
255. Data Centers Map | data center map usa / 2026 | high (AC10) | OSM (ODbL, patchy) | static | M
256. Cell Tower Map | cell tower map near me / by zip | very high (AC10) | FCC ASR (PD) / OpenCellID (CC BY-SA) | static | M *
257. Cell Coverage Map | cell coverage map verizon | very high (AC10) | FCC BDC (PD) | static | L *
258. 5G Coverage Map | 5g coverage map att / verizon | very high (AC10) | FCC BDC (PD) | static | L *
259. Fiber Internet Map | fiber internet map | high (K) | FCC National Broadband Map (PD) | static | L *
260. Radio Station Map (AM / FM) | radio stations near me map | medium (K) | FCC (PD) | static | M
261. TV Antenna / OTA Reception Map | tv antenna map | high (K) | FCC (PD) | static | M *
262. Hydrogen Stations Map | hydrogen fueling map | low (K) | AFDC (PD) | static | S
263. Gas Stations Map | gas stations near me map | medium (AC-noisy) | OSM (ODbL) | static | M
264. Bridge Condition Map | bridge map | medium (K) | FHWA NBI (PD) | static | M
265. Tunnels Map | longest tunnels map | low (K) | OSM / Wikidata | static | S
266. Skyscrapers Map | tallest buildings map | medium (K) | OSM / Wikidata | static | M
267. Canals Map | canal map | low (K) | OSM (ODbL) | static | S
268. Water Towers Map | water towers map | low (K) | OSM (ODbL) | static | M
269. High Hazard Dams Map | high hazard dams map | medium (K) | USACE NID (PD) | static | S
270. Landfills Map | landfill map | low (K) | EPA (PD) | static | S
271. Wastewater Plants Map | sewage treatment plants map | low (K) | EPA (PD) | static | S
272. Highway Speed Limit Map | speed limit map usa | high (AC10) | OSM maxspeed (ODbL) | static | L
273. Interstate Highway Map | interstate map | high (K) | FHWA (PD) | static | S *
274. Mountain Pass Conditions Map | mountain pass conditions | high (K) | state 511 feeds (varies) | live | L
275. Railroad Crossings Map | railroad crossing map | low (K) | FRA (PD) | static | S
276. Spaceports Map | spaceports map | low (K) | Wikidata (CC0) | static | S
277. Weather Radar Sites Map | nexrad sites | low (K) | NOAA (PD) | static | S

## 9. Environment and climate
278. Sea Level Rise Map | sea level rise map simulator / los angeles | very high (AC10; EX:Climate Central) | NOAA SLR viewer data (PD) | static | L *
279. Cities Underwater Map | what cities go underwater | high (K) | NOAA (PD) | static | L *
280. Climate Projection Map | climate change map 2050 | high (K) | Copernicus CMIP6 (free incl. commercial) | static | L *
281. Future Climate Twin City Map | future climate of my city | high (K) | CMIP6 (CC BY) | static | L
282. Global Temperature Anomaly Map | global warming map | high (K) | NASA GISTEMP (PD) | monthly | S *
283. Record Temperatures Map | record high map | medium (K) | NOAA (PD) | daily | M
284. Deforestation Map | deforestation map world / indonesia | high (AC10) | Global Forest Watch Hansen (CC BY 4.0) | static | L *
285. Deforestation Alerts Map | amazon deforestation live | medium (K) | GLAD (CC BY 4.0) | daily | M
286. Forest Cover Map | forest cover map | medium (K) | Hansen (CC BY 4.0) | static | M
287. World Drought Map | drought map world | medium (AC10 national forms) | SPEI / NASA (CC BY / PD) | daily | M
288. State Drought Pages (CA, TX, FL; extends existing) | drought map california | high (AC10) | USDM (PD) | daily | S *
289. Reservoir Levels Map | reservoir levels california | high (AC10) | USBR / CDEC (PD) | daily | M *
290. Lake Levels Map | lake levels map texas / oklahoma | high (AC10) | USACE / TWDB (PD) | daily | M *
291. Great Lakes Temperature and Ice Map | great lakes temperature map | high (K) | NOAA GLERL (PD) | daily | S *
292. Snow Depth Map (check overlap with existing snow) | snow depth map usa / california | high (AC10) | NOHRSC (PD) | daily | S *
293. Snowpack / SWE Map | snowpack map | medium (K) | NRCS SNOTEL (PD) | daily | M
294. Permafrost Map | permafrost map alaska | medium (AC-noisy) | NSIDC (CC BY / PD) | static | S
295. Ice Sheet Melt Map | greenland ice sheet map | medium (K) | NSIDC / NASA (PD) | daily | M
296. Ice Age Map | ice age map | high (K) | Natural Earth + Ehlers (CC BY) | static | M *
297. CO2 Emissions by Country Map | co2 emissions map world | high (AC10) | OWID / Global Carbon Project (CC BY 4.0) | static | S *
298. Facility Emissions Map (US) | emissions map facilities | medium (K) | EPA GHGRP (PD) | static | M
299. Methane Map | methane map | low (K) | NASA / Copernicus | daily | M
300. Ocean Plastic Map | ocean plastic map, garbage patch map | medium (AC10) | Lebreton model (CC BY) | static | S
301. Noise Map | noise map by address | high (AC10) | BTS National Noise Map (PD) | static | M *
302. Air Pollution Deaths Map | pollution deaths map | low (K) | OWID / IHME (CC BY 4.0) | static | S
303. Superfund Sites Map | superfund sites map | medium (AC10) | EPA (PD) | static | S
304. Toxic Release Map | toxic release map near me | medium (K) | EPA TRI (PD) | static | M
305. Oil Spills Map | oil spill map | medium (AC10) | NOAA IncidentNews (PD) | static | S
306. Radon Zones Map | radon map usa / by zip | high (AC10) | EPA (PD) | static | S *
307. Wildfire Risk Map (by address) | wildfire risk map | high (K) | USFS Wildfire Risk to Communities (PD) | static | L *
308. Urban Heat Island Map | urban heat island map | medium (K) | Landsat (PD) | static | M
309. Tree Canopy Map | tree canopy map by city | medium (K) | NLCD / USFS (PD) | static | M
310. Park Access Map | green space map | low (K) | OSM (ODbL) | static | M
311. Mangroves Map | mangrove map | low (K) | GMW (CC BY 4.0) | static | S
312. Wetlands Map | wetlands map | medium (K) | USFWS NWI (PD) | static | M
313. Wind Resource Map | wind resource map | medium (K) | Global Wind Atlas (CC BY 4.0) | static | M
314. Solar Irradiance / Solar Potential Map | solar irradiance map | high (K) | Global Solar Atlas (CC BY 4.0) / NREL (PD) | static | M *
315. Geothermal Potential Map | geothermal map | low (K) | NREL (PD) | static | S
316. Average Rainfall Map | average rainfall map | high (K) | WorldClim (CC BY 4.0) | static | M *
317. Climate Zones Map (Koppen) | koppen climate map | high (K) | Beck et al. (CC BY 4.0) | static | S *
318. Average Temperature by Month Map | average temperature map | high (K) | WorldClim (CC BY 4.0) | static | M *
319. Best Time to Visit Map | best time to visit by month | high (K) | WorldClim (CC BY 4.0) | static | M *
320. Sunniest Places Map | sunshine hours map | high (K) | Global Solar Atlas (CC BY 4.0) | static | S *
321. Humid Places Map | humidity climate map | low (K) | WorldClim (CC BY 4.0) | static | S
322. Tornado History Map | tornado map by state | very high (AC10) | NOAA SPC (PD) | daily | M *
323. Hail Map | hail map | medium (K) | NOAA SPC (PD) | daily | S
324. Hurricane History Map | hurricane history map | high (K) | NOAA IBTrACS (PD) | static | M *
325. Storm Reports Map | storm reports today | high (K) | NOAA SPC (PD) | live | S *
326. Coral Reef Map (extends coral bleaching) | coral reef map | medium (K) | UNEP-WCMC (check) | static | S

## 10. History
327. Historical Maps Collection | historical maps online | high (AC10) | Library of Congress (PD); Rumsey = NC | static | L
328. World Borders by Year Map | world map in 1914 / 1800 | high (K) | CShapes / historical-basemaps (check) | static | L
329. Roman Empire Map | roman empire map | very high (K) | Pleiades / DARE (CC BY) | static | M *
330. Roman Roads Map | roman roads map uk / italy | high (AC10) | Itiner-e / DARMC (CC BY) | static | M *
331. Mongol Empire / Alexander Map | mongol empire map | high (K) | historical-basemaps (check) | static | M
332. Viking Routes Map | viking map | medium (K) | Pleiades / OSM | static | S
333. Silk Road Map | silk road map | high (K) | Pleiades / Wikidata (CC BY / CC0) | static | S *
334. Seven Wonders Map | seven wonders map | medium (K) | Wikidata (CC0) | static | S
335. Ancient Sites / Ruins Map | ancient sites map uk, ruins map | high (AC10) | Pleiades (CC BY) / OSM | static | M *
336. Pyramids Map | pyramids of the world map | medium (K) | Wikidata (CC0) | static | S
337. Megaliths Map | megalithic sites map uk | medium (AC10) | Historic England (OGL) / OSM | static | S
338. Native Lands / Tribal Lands Map | native land map | high (K) | Census AIANNH (PD); native-land.ca NC | static | S *
339. Battlefields Map | battlefield map gettysburg | medium (AC-noisy) | NPS ABPP (PD) | static | M
340. Civil War Map | civil war map union confederate | high (K) | Natural Earth + NPS (PD) | static | S *
341. WW2 Map | ww2 map europe | high (K) | historical-basemaps (check) | static | L
342. WW1 Map | ww1 map | medium (K) | same | static | M
343. Shipwrecks Map | shipwreck map great lakes | medium (AC10) | NOAA wrecks (PD) | static | M *
344. Titanic Route Map | titanic route map | medium (K) | Wikidata (CC0) | static | S
345. Oregon Trail Map | oregon trail map | medium (K) | NPS (PD) | static | S
346. Historic Places (NRHP) Map | historic places near me | medium (K) | NPS NRHP (PD) | static | M *
347. Pangaea / Continental Drift Map | pangaea map | high (K; school) | GPlates / Scotese (CC BY) | static | M *
348. Paleogeography Map | earth millions of years ago | medium (K) | Scotese (CC BY) | static | M
349. Dinosaur Fossil Sites Map | where dinosaurs lived map | high (K) | Paleobiology DB (CC BY) | static | M *
350. Revolutionary War Map | revolutionary war map | low (K) | NPS (PD) | static | S
351. Ghost Towns Map | ghost towns map usa | high (K) | OSM / GNIS (ODbL / PD) | static | M *
352. Presidential Sites Map | presidents map | low (K) | Wikidata (CC0) | static | S
353. Bunkers Map | bunkers map | low (K) | OSM (ODbL) | static | S

## 11. Geology and resources (names only; two other researchers cover these in depth)
354. Volcano Map of the World | volcano map usa / california | high (AC10) | USGS (PD) / Smithsonian GVP (check) | static | S
355. Fault Lines Map | fault lines map | high (K) | USGS (PD) | static | S
356. Geologic Map | geologic map | medium (K) | USGS (PD) | static | M
357. Gold Map | gold prospecting map | high (K) | USGS MRDS (PD) | static | M
358. Oil and Gas Fields Map | oil fields map | medium (K) | USGS / EIA (PD) | static | M
359. Mineral Deposits Map | mineral map | medium (K) | USGS (PD) | static | M
360. Lithium / Rare Earth Map | lithium deposits map | medium (K) | USGS (PD) | static | S
361. Fossil Locations Map | where to find fossils | high (K) | PBDB (CC BY) | static | M
362. Rockhounding Map | rockhounding map | high (K) | USGS / BLM (PD) | static | M
363. Gem Mines Map | gem mines map | low (K) | USGS (PD) | static | S
364. Geologic Landmarks Map | geologic landmarks | low (K) | Wikidata (CC0) | static | S
365. Sinkholes Map | sinkhole map florida | medium (K) | state surveys (varies) | static | M
366. Soil Map | soil type map | medium (K) | USDA SSURGO (PD) | static | L
367. Groundwater Levels Map | groundwater map | medium (K) | USGS (PD) | daily | M

## 12. Food and farming
368. US Crop Map | crop map usa, corn belt map | high (AC10) | USDA CropScape (PD) | static | M *
369. India Crop Map | crop map of india | high (AC10) | FAO GAEZ (NC); gov data (varies) | static | M
370. Wheat / Corn / Rice Production Map | wheat production map world | medium (K) | FAOSTAT (CC BY 4.0) | static | S *
371. Wine Regions Map | wine regions map france / world | high (AC10) | OSM / Wikidata; INAO (Etalab OL) | static | M *
372. Vineyards Map | vineyard map france | medium (AC10) | OSM (ODbL) | static | M
373. Coffee Growing Regions Map | coffee map | medium (K) | FAOSTAT (CC BY 4.0) | static | S
374. Tea / Cocoa Growing Map | cocoa producing countries map | medium (K) | FAOSTAT (CC BY 4.0) | static | S
375. Cheese / Food Regions Map | cheese map of france | low (K) | Wikidata (CC0) | static | S
376. Farmers Markets Map | farmers market near me | high (K) | USDA directory (PD) | static | S *
377. U-Pick Farms Map | pick your own farms | medium (K) | OSM (ODbL) | static | S
378. Apple Orchards Map | apple picking near me | medium (K) | OSM (ODbL) | static | S
379. FAO Fishing Areas Map | fao fishing areas map | low (K) | FAO (CC BY 4.0) | static | S
380. Hunger / Food Insecurity Map | hunger map world | medium (K) | FEWS NET / WFP (PD / CC BY) | daily | M
381. Livestock Density Map | cattle density map | low (K) | FAO GLW (CC BY 4.0) | static | S
382. Soil Moisture Map | soil moisture map | medium (K) | NASA SMAP (PD) | daily | S
383. Growing Degree Days Map | growing degree days map | medium (K) | PRISM / NOAA (PD) | daily | M

## 13. Fun and odd
384. Antipodes Map | antipode map, other side of the earth | high (AC10: interactive/world) | own math + Natural Earth (PD) | static | S *
385. True Size of Countries Map | true size of countries | very high (EX:thetruesize.com) | Natural Earth (PD) | static | M *
386. Country Size Comparison Map | compare country sizes | high (K) | Natural Earth (PD) | static | S *
387. Distance Between Cities Map | distance between two cities | very high (K) | GeoNames (CC BY 4.0) + math | static | S *
388. Great Circle / Flight Path Map | great circle mapper | high (K; EX:gcmap) | OurAirports (PD) | static | S *
389. Geographic Center Map | geographic center of the us | medium (K) | USGS (PD) | static | S
390. Highest and Lowest Points Map | highest point in each state | high (K) | USGS (PD) | static | S *
391. Bigfoot Sightings Map | bigfoot sightings map | high (K; EX:BFRO map) | BFRO (unk) | static | M
392. Haunted Places Map | haunted places map usa / uk | high (AC10) | Shadowlands dataset (unk) | static | M
393. Cryptid Sightings Map | cryptids map | low (K) | unk | static | -
394. Roadside Attractions Map | roadside attractions map | medium (K) | OSM tourism (ODbL) | static | M
395. World's Largest Things Map | worlds largest things map | medium (K) | Wikidata (CC0) | static | S
396. Bermuda Triangle Map | bermuda triangle map | medium (K) | Natural Earth (PD) | static | S
397. Where Is the Sun Right Now | subsolar point map | medium (K) | own calc | live | S
398. Where Is the Moon Right Now | moon position map | medium (K) | own calc | live | S
399. Most Remote Places Map | most remote place on earth | low (K) | Weiss et al. travel time (CC BY 4.0) | static | M
400. Where Everyone Lives Map | half of humanity lives here | medium (K) | GHSL / WorldPop (CC BY 4.0) | static | M
401. What Is My Elevation Map | what is my elevation | high (K) | Copernicus DEM / SRTM (free) | static | S *
402. Latitude Longitude Finder | latitude longitude finder | very high (K; EX:latlong.net) | none needed | static | S *
403. Longest Rivers / Biggest Lakes Map | longest rivers map | medium (K) | Natural Earth (PD) | static | S
404. Largest Islands / Deserts Map | largest deserts map | medium (K) | Natural Earth (PD) | static | S
405. Mountain Ranges Map | mountain ranges map | medium (K) | Natural Earth (PD) | static | S
406. Continents and Oceans Map | continents and oceans map | high (K; school) | Natural Earth (PD) | static | S *
407. Equator / Tropics / Arctic Circle Map | equator map, latitude lines | high (K) | own (PD) | static | S *
408. Longitude / Prime Meridian Map | longitude map | medium (K) | own | static | S
409. Map Projections Comparison | map projections comparison | medium (K) | Natural Earth (PD) | static | S

## 14. Sports and events
410. World Cup Host Cities / Stadium Map | world cup map 2026 | very high (AC10: 2026/final/schedule; the tournament has passed, reusable for 2030) | Wikidata / OSM (CC0 / ODbL) | static | S
411. NFL Stadiums Map | nfl stadium map | very high (K) | Wikidata (CC0) | static | S *
412. MLB Ballparks Map | mlb stadiums map | very high (K) | Wikidata (CC0) | static | S *
413. NBA / NHL Arenas Map | nba arenas map | high (K) | Wikidata (CC0) | static | S *
414. College Football Stadiums Map | college football stadium map | high (K) | Wikidata (CC0) | static | S *
415. European Football Stadiums Map | football stadiums map europe | very high (K) | Wikidata / OSM | static | M *
416. Olympic Host Cities Map | olympic host cities map | high (K) | Wikidata (CC0) | static | S *
417. Formula 1 Circuits Map | f1 calendar map | high (K) | Wikidata / OSM | static | S *
418. Marathon Courses Map | marathon map | medium (AC-noisy) | OSM (ODbL) | static | M
419. Tour de France Route Map | tour de france map | high (K; seasonal) | Wikidata; GPX (unk) | static | S
420. Race Tracks Map | race tracks map usa | medium (K) | OSM (ODbL) | static | S
421. Pickleball Courts Map | pickleball courts near me | high (K; fast-growing) | OSM sport=pickleball (ODbL) | static | M *
422. Skate Parks / Courts Map | skate park map | medium (K) | OSM (ODbL) | static | M
423. Climbing Crags Map | climbing map | medium (K) | OSM / OpenBeta (ODbL / CC0) | static | M
424. Marinas Map | marinas map | medium (K) | OSM (ODbL) | static | M

## 15. Maritime and aviation (extends existing flights, ships)
425. Shipping Lanes Map | shipping lanes map | high (K; EX:marinetraffic density) | NOAA / EMODnet vessel density (PD / CC BY) | static | M *
426. Busiest Ports Map | busiest ports map | medium (K) | NGA World Port Index (PD) | static | S
427. Suez / Panama Canal Traffic Map | suez canal traffic map | medium (K; news spikes) | AIS (restricted) | live | L
428. Chokepoints Map (Hormuz, Malacca) | strait of hormuz map | medium (K; news spikes) | Natural Earth (PD) | static | S
429. Cruise Ship Tracker | cruise ship tracker | high (K; EX:cruisemapper) | AIS (paid) | live | M (data blocker)
430. Private Jet Tracker | private jet tracker | very high (K; news-driven) | ADS-B Exchange (paid), OpenSky (NC) | live | M (data blocker)
431. Military Aircraft Tracker | military flights map | high (K; news) | ADS-B Exchange (paid) | live | M (blocker)
432. Airport Delays Map | airport delays map | high (K) | FAA NAS status (PD) | live | S *
433. Airline Route Maps | airline route map | medium (K) | OpenFlights (ODbL) | static | M
434. Flight Duration Map | how long is the flight | high (K) | OurAirports (PD) + math | static | S *
435. TFR / No-Fly Zones Map | tfr map | medium (K) | FAA (PD) | daily | M
436. Drone No-Fly Zones Map | can I fly my drone here | high (K; EX:b4ufly) | FAA UAS facility maps (PD) | static | M *
437. EEZ / Maritime Boundaries Map | eez map | medium (K) | Marine Regions (CC BY 4.0) | static | S
438. Ocean Currents Map (check overlap) | ocean currents map | high (K) | NOAA OSCAR (PD) | daily | M *
439. Gulf Stream Map | gulf stream map | medium (K) | NOAA (PD) | daily | S
440. El Nino / La Nina Map | el nino map | high (K) | NOAA CPC (PD) | daily | S *
441. Piracy Incidents Map | piracy map | low (K) | NGA ASAM (PD) | daily | S
442. Marine Protected Areas Map | marine protected areas map | low (K) | WDPA (NC) | static | S
443. Heliports Map | heliport map | low (K) | OurAirports (PD) | static | S

## 16. US local, per-city and per-county pages
444. Crime Map (per city) | crime map los angeles / long beach / near me | very high (AC10) | city open-data portals (mostly CC0 / PD); FBI CDE (PD) | daily | L *
445. Crime Rate by State / County Map | crime rate map by state | high (K) | FBI UCR (PD) | static | M *
446. School Ratings Map | school ratings map texas / florida / michigan | very high (AC10) | NCES / state report cards (PD); GreatSchools restricted | static | L *
447. School District Boundaries Map | school district map by address | very high (K) | Census TIGER / NCES EDGE (PD) | static | M *
448. Colleges and Universities Map | universities map usa | high (AC10) | IPEDS (PD) | static | M *
449. Flood Zone Map (by address) | flood zone map by address / orange county / california | very high (AC10) | FEMA NFHL (PD) | static | L *
450. Flood Risk by County | flood risk map | high (K) | FEMA (PD) | static | L
451. Liquefaction / Earthquake Hazard Zones | liquefaction map california | medium (K) | USGS / CGS (PD) | static | M
452. Tornado Shelters / Risk Map | tornado risk map | medium (K) | NOAA (PD) | static | S
453. Hurricane Evacuation Zones Map | evacuation zone map florida | high (K; seasonal) | county GIS (PD, varies) | static | L
454. Power Outage Map (per utility) | power outage map los angeles / edison / us today | very high (AC10) | utility feeds (restricted) | live | L
455. Power Outage Map by State / County | power outage map by state | high (AC10) | DOE EAGLE-I (PD) | live | M *
456. Zoning Map (per city) | zoning map by address | high (K) | city open data (mostly CC0 / PD) | static | L
457. Building Permits Map | building permits map | low (K) | city open data (CC0) | daily | M
458. Property Lines / Parcel Map | property lines map by address | very high (K; EX:regrid) | county GIS (varies); Regrid restricted | static | L
459. Walkability Map | walkability map | high (K) | EPA National Walkability Index (PD) | static | M *
460. City Bus Maps | bus map los angeles | high (AC10) | agency GTFS (mixed) | static | L
461. Bike Lanes Map by City | bike lanes map | medium (K) | city open data / OSM | static | M
462. Fatal Crashes Map | fatal car crashes map | medium (K) | NHTSA FARS (PD) | static | M *
463. Street Sweeping Map | street cleaning map | medium (K) | city open data (CC0) | daily | L
464. Polling Place Map | polling place map near me | very high in election season (K) | state / VIP (check) | live in season | L
465. Voter Registration Deadlines Map | voter registration map | high (K; seasonal) | Vote.gov (PD) | static | S
466. Cannabis Dispensaries Map | dispensary map | medium (K) | OSM / state lists (varies) | static | M
467. Libraries Map | public libraries map | medium (K) | IMLS (PD) | static | S
468. Post Offices Map | post office near me | medium (K) | OSM (ODbL) | static | S
469. Public Restrooms Map | public toilets map | medium (K) | OSM (ODbL) | static | M
470. Water Fountains Map | water fountain map | low (K) | OSM (ODbL) | static | M
471. Gas Prices by City / ZIP | gas prices near me | very high (AC10) | EIA state only; city restricted | daily | M
472. Snowfall Totals Map | snowfall totals map | very high in winter (K) | NWS / NOHRSC (PD) | daily | S *
473. Rainfall Totals Map | rainfall totals map | high (K) | NWS QPE (PD) | daily | S *
474. Freeze / Frost Tonight Map | freeze map tonight | high (K) | NWS (PD) | daily | S *
475. Brownfield Sites Map | brownfield map | low (K) | EPA (PD) | static | S
476. Census Tract Map | census tract map | medium (K) | Census (PD) | static | M
477. Neighborhood Boundaries Map | neighborhood map by city | medium (K) | city open data (varies) | static | L
478. City Council District Map | city council district map | medium (K) | city open data | static | M
479. Fire Stations Map | fire station map | low (K) | OSM (ODbL) | static | S
480. School Closings Map | school closings map | high in winter (K) | local TV feeds (restricted) | live | blocked
481. Sex Offender Registry Map | sex offender map | high (K; reuse restricted, ad-unsafe) | state (restricted) | - | skip
482. Active 911 Incidents Map | active 911 calls map | high (K; EX:pulsepoint) | agency feeds (restricted) | live | skip

---
## Count
482 numbered ideas. About 20 are blocked or "owner decision" (data not licensable, ad-unsafe or sensitive: submarine cables, private jet, cruise, military aircraft, shark tracker, school closings, sex offender, 911, age of consent, abortion); about 460 are buildable. Of these, roughly 170 carry the star (open for commercial use and demand high or very high).

## Top 50 to build first
Ordered by demand (high/very high), then effort (S before M before L), then license clarity (PD / CC0 / CC BY before ODbL before unk). Numbers refer to the lines above.
1. Countries of the World Map (#83)
2. US States and Capitals Map (#117)
3. Time Zone Map city pages (#73; layer exists)
4. Continents and Oceans Map (#406)
5. Latitude Longitude Finder (#402)
6. Distance Between Cities (#387)
7. True Size of Countries (#385)
8. Antipodes Map (#384)
9. European Countries Map (#120)
10. Africa / Asia / South America Country Maps (#121)
11. Indian States Map (#122)
12. US National Parks Map (#123) and Checklist (#124)
13. Airports of the World Map (#129)
14. Flight Duration Map (#434)
15. Great Circle / Flight Path Map (#388)
16. ZIP Code Map (#75)
17. Area Code Map (#74)
18. Congressional District Map (#76)
19. Gas Prices Map (#55)
20. Minimum Wage Map (#57)
21. Cost of Living Map (#48)
22. Property Tax Rate Map (#52)
23. Rent Prices Map (#50)
24. Light Pollution Map (#215) and Bortle Scale Map (#216)
25. Dark Sky Map (#217) and Milky Way Forecast (#219)
26. Total Solar Eclipse Path Maps (#220) and Next Eclipse Near Me (#223)
27. Measles Outbreak Map (#28)
28. Flu Activity Map (#27)
29. Tick Map (#30)
30. UV Index Map (#44)
31. Radon Zones Map (#306)
32. Noise Map (#301)
33. Sea Level Rise Map (#278)
34. Global Temperature Anomaly Map (#282)
35. CO2 Emissions Map (#297)
36. Climate Zones (#317), Average Rainfall (#316), Average Temperature (#318), Best Time to Visit (#319)
37. Storm Reports (#325) and Tornado History (#322)
38. Reservoir Levels (#289) and Lake Levels (#290)
39. Roman Empire Map (#329) and Roman Roads Map (#330)
40. Pangaea / Continental Drift Map (#347)
41. Ghost Towns Map (#351)
42. Fall Foliage Map (#188)
43. Cherry Blossom (#190) and Wildflower Bloom (#189) Maps
44. Highest Peaks / 14ers (#173) and Highest Points by State (#390)
45. NFL / MLB / NBA / College Stadium Maps (#411-414)
46. Cell Tower Map (#256), then Cell Coverage and 5G Coverage (#257, #258)
47. Power Plants (#241), Nuclear Plants (#242), Wind Farms (#243), Solar Farms (#244)
48. Ski Resorts Map (#141) and Hot Springs Map (#160)
49. Flood Zone Map by address (#449) and Wildfire Risk by address (#307)
50. Crime Map per city (#444) and School Ratings Map (#446); large effort but top demand, and per-city pages scale

## What could not be verified
- No real search volume anywhere: ratings come from Google autocomplete shape (checked for about 130 head phrases on 2026-12-07; raw output was kept only in the session scratchpad, not in the repo), from known single-purpose sites, and from my judgment (K). Re-rank in Search Console or a keyword tool before committing weeks of work.
- Licenses: only TeleGeography, Global Power Plant Database and Global Fishing Watch were checked on the web. All other license cells are from memory and must be re-read at the source before use (especially UNESCO list, NUFORC, BFRO, Global Shark Attack File, eBird / BirdCast, Journey North, WDPA, Ookla, WHO, Zillow, historical-basemaps, FAO GAEZ, native-land.ca).
- I recall that HIFLD downloads (power lines, prisons, fire stations) and EPA EJScreen were withdrawn in 2025; check the current state.
- Overlap with existing pages (snow depth, ocean currents, night lights, drought, EV charging, aurora, time zones, eclipses) was judged from slugs and file names only, not from the layers' content.
