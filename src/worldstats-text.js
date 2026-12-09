// Credits, About text, FAQ and layer cards of the three world statistics pages (Currency Map, Cost of Living by Country, Travel Advisories).
// Pure data, no imports. src/seo.js merges CREDITS, ABOUT and FAQ; src/layer-info/index.js merges LAYER_INFO. The layer file is public/js/layers/worldstats.js, the live feeds are src/worldstats.js.
export const WORLDSTATS = {};

WORLDSTATS.CREDITS = {
  "currency-map": ["European Central Bank (euro foreign exchange reference rates) and ISO 4217", "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html"],
  "cost-of-living-world": ["World Bank, World Development Indicators (CC BY 4.0)", "https://data.worldbank.org/indicator/PA.NUS.PRVT.PLI"],
  "travel-advisories": ["US Department of State, Travel Advisories (public domain)", "https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html"],
};

WORLDSTATS.ABOUT = {
  "currency-map": "A map of the currency of every country and territory. Countries that share a currency share a color: the euro area, the countries that use the US dollar, the two CFA franc zones. Click a country for its currency, its ISO code and the exchange rate against the US dollar and the euro, and use the converter in the card to turn one currency into another. Rates are the European Central Bank's daily reference rates, set around 4 pm Central European Time on working days. The ECB publishes 30 currencies; for every other currency the card says so instead of guessing.",
  "cost-of-living-by-country": "A map of how expensive each country is, with the United States at 100. A country shown as 60 has prices about 40 percent below the US for the things households buy; a country shown as 120 is about 20 percent above. The figures are the World Bank's price level index for household consumption, from the International Comparison Program, and each country is shown with its latest year. It compares price levels, not incomes or the cost of a particular city.",
  "travel-advisories": "A map of the travel advisories the US Department of State gives for other countries, from Level 1, Exercise Normal Precautions, to Level 4, Do Not Travel. This is the advice of the US government for US citizens: other governments give their own, and they often differ. Click a country for the level, the summary, the date it was issued and a link to the official advisory, which names the specific regions and risks. The map reads the State Department's public feed and refreshes about every 6 hours.",
};

WORLDSTATS.FAQ = {
  "currency-map": [
    ["How current are the exchange rates?", "They are the European Central Bank's daily reference rates, published on working days at around 4 pm Central European Time. They are fine for a quick comparison, but they are not the rate a bank or card will give you."],
    ["Why does a country show no exchange rate?", "The ECB publishes rates for 30 currencies. For any other currency the map shows the name and ISO code but no rate, because no figure from the ECB exists."],
    ["Which countries use the euro?", "Twenty-one countries have it as their own currency, and a few more, such as Andorra, Monaco, San Marino, the Vatican, Montenegro and Kosovo, use it without being in the euro area."],
  ],
  "cost-of-living-by-country": [
    ["What does 100 mean?", "The United States. A country at 70 has prices about 30 percent below the US, and a country at 130 has prices about 30 percent above."],
    ["Where does the data come from?", "The World Bank's World Development Indicators, the price level index for household consumption (PA.NUS.PRVT.PLI), which is based on the International Comparison Program. It is shared under the Creative Commons Attribution 4.0 license."],
    ["Why do some countries show an older year?", "Each country is shown with its most recent value. Not every country is measured every year, so a few show a value from 2021 or earlier. The year is in each country's card."],
  ],
  "travel-advisories": [
    ["Whose advice is this?", "It is the United States government's: the Department of State issues one advisory per country for US citizens. Other governments, such as the UK and Canada, publish their own and can reach different conclusions."],
    ["What do the four levels mean?", "Level 1 is Exercise Normal Precautions, Level 2 is Exercise Increased Caution, Level 3 is Reconsider Travel, and Level 4 is Do Not Travel. A country can have higher risk in some areas than the level suggests, so read the official advisory."],
    ["Why is a country gray?", "The State Department has no advisory for it in its feed. That includes the United States itself and a few small territories."],
  ],
};

WORLDSTATS.LAYER_INFO = {
  "currency-map": { what: "Every country and territory colored by its currency: the euro area, the countries that use the US dollar, the CFA franc zones, shared currencies, and countries with a currency of their own.", from: "ISO 4217 currency codes and names; exchange rates from the European Central Bank daily euro reference rates (free to reuse with credit). Shapes are Natural Earth (public domain). The rates refresh every 6 hours.", how: "Click a country for its currency, code and rate against the US dollar and the euro, and use the converter in the card. Pick a group in the bar to bring it forward." },
  "cost-of-living-world": { what: "Every country shaded by how expensive it is for households, with the United States at 100, from pale to dark purple.", from: "World Bank, World Development Indicators, price level index for household consumption (CC BY 4.0), the latest year of each country, divided by the US value. Shapes are Natural Earth (public domain). A fixed map, not a live feed.", how: "Click a country for its index, how far it is from the US, its rank and the data year. Sort the list by rank or name." },
  "travel-advisories": { what: "Every country colored by the US State Department's travel advisory: blue-green for Level 1, yellow for Level 2, orange for Level 3, red for Level 4, gray for none.", from: "US Department of State travel advisories feed (public domain US government work), read every 6 hours. This is the advice of the US government only. Shapes are Natural Earth (public domain).", how: "Click a country for its level, a summary, the date issued and a link to the official advisory. Pick a level in the bar to bring it forward." },
};
