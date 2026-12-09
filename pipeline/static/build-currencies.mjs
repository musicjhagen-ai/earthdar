// Country to currency as one small static file: public/data/static/currencies.json
//   The ISO 4217 list of currency codes and names (a public standard; the codes and names are facts) matched by hand to the countries of
//   public/data/static/atlas-countries.json (key: its ISO 3166-1 alpha-3 code). A country with no ISO 4217 currency of its own is left out of the
//   table (Antarctica, Siachen) or carries a name with no code (Somaliland). The euro area is the 21 members of 2026 (Bulgaria joined 1 Jan 2026) plus
//   the states that use the euro by agreement (Andorra, Monaco, San Marino, Vatican, Montenegro, Kosovo) and the French territories and Aland.
//   `ecb` marks the currencies the European Central Bank publishes a daily reference rate for (the 30 of eurofxref-daily.xml, checked on build).
//   Run:  node pipeline/static/build-currencies.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/currencies.json");

// code: [name, "ISO3 ISO3 ..."]
const T = {
  EUR: ["Euro", "AUT BEL BGR HRV CYP EST FIN FRA DEU GRC IRL ITA LVA LTU LUX MLT NLD PRT SVK SVN ESP AND MCO SMR VAT MNE KOS ALD SPM MAF BLM ATF"],
  USD: ["US dollar", "USA ECU SLV PRI GUM ASM VIR MNP FSM MHL PLW TLS IOT TCA VGB"],
  GBP: ["Pound sterling", "GBR JEY GGY IMN SGS"],
  XOF: ["West African CFA franc", "BEN BFA CIV GNB MLI NER SEN TGO"],
  XAF: ["Central African CFA franc", "CMR CAF TCD COG GNQ GAB"],
  XPF: ["CFP franc", "PYF NCL WLF"],
  XCD: ["East Caribbean dollar", "ATG DMA GRD KNA LCA VCT AIA MSR"],
  AUD: ["Australian dollar", "AUS KIR NRU TUV IOA HMD NFK ATC"],
  NZD: ["New Zealand dollar", "NZL COK NIU PCN"],
  DKK: ["Danish krone", "DNK GRL FRO"],
  NOK: ["Norwegian krone", "NOR"],
  CHF: ["Swiss franc", "CHE LIE"],
  ILS: ["Israeli new shekel", "ISR PSX"],
  MAD: ["Moroccan dirham", "MAR SAH"],
  TRY: ["Turkish lira", "TUR CYN"],
  ANG: ["Netherlands Antillean guilder", "CUW SXM"],
  AFN: ["Afghan afghani", "AFG"], ALL: ["Albanian lek", "ALB"], DZD: ["Algerian dinar", "DZA"], AOA: ["Angolan kwanza", "AGO"],
  ARS: ["Argentine peso", "ARG"], AMD: ["Armenian dram", "ARM"], AWG: ["Aruban florin", "ABW"], AZN: ["Azerbaijani manat", "AZE"],
  BSD: ["Bahamian dollar", "BHS"], BHD: ["Bahraini dinar", "BHR"], BDT: ["Bangladeshi taka", "BGD"], BBD: ["Barbados dollar", "BRB"],
  BYN: ["Belarusian ruble", "BLR"], BZD: ["Belize dollar", "BLZ"], BMD: ["Bermudian dollar", "BMU"], BTN: ["Bhutanese ngultrum", "BTN"],
  BOB: ["Bolivian boliviano", "BOL"], BAM: ["Bosnia and Herzegovina convertible mark", "BIH"], BWP: ["Botswana pula", "BWA"],
  BRL: ["Brazilian real", "BRA"], BND: ["Brunei dollar", "BRN"], BIF: ["Burundi franc", "BDI"], CVE: ["Cabo Verde escudo", "CPV"],
  KHR: ["Cambodian riel", "KHM"], CAD: ["Canadian dollar", "CAN"], KYD: ["Cayman Islands dollar", "CYM"], CLP: ["Chilean peso", "CHL"],
  CNY: ["Chinese yuan renminbi", "CHN"], COP: ["Colombian peso", "COL"], KMF: ["Comorian franc", "COM"], CDF: ["Congolese franc", "COD"],
  CRC: ["Costa Rican colon", "CRI"], CUP: ["Cuban peso", "CUB"], CZK: ["Czech koruna", "CZE"], DJF: ["Djibouti franc", "DJI"],
  DOP: ["Dominican peso", "DOM"], EGP: ["Egyptian pound", "EGY"], ERN: ["Eritrean nakfa", "ERI"], SZL: ["Swazi lilangeni", "SWZ"],
  ETB: ["Ethiopian birr", "ETH"], FKP: ["Falkland Islands pound", "FLK"], FJD: ["Fijian dollar", "FJI"], GMD: ["Gambian dalasi", "GMB"],
  GEL: ["Georgian lari", "GEO"], GHS: ["Ghanaian cedi", "GHA"], GTQ: ["Guatemalan quetzal", "GTM"], GNF: ["Guinean franc", "GIN"],
  GYD: ["Guyanese dollar", "GUY"], HTG: ["Haitian gourde", "HTI"], HNL: ["Honduran lempira", "HND"], HKD: ["Hong Kong dollar", "HKG"],
  HUF: ["Hungarian forint", "HUN"], ISK: ["Icelandic krona", "ISL"], INR: ["Indian rupee", "IND"], IDR: ["Indonesian rupiah", "IDN"],
  IRR: ["Iranian rial", "IRN"], IQD: ["Iraqi dinar", "IRQ"], JMD: ["Jamaican dollar", "JAM"], JPY: ["Japanese yen", "JPN"],
  JOD: ["Jordanian dinar", "JOR"], KZT: ["Kazakhstani tenge", "KAZ"], KES: ["Kenyan shilling", "KEN"], KPW: ["North Korean won", "PRK"],
  KRW: ["South Korean won", "KOR"], KWD: ["Kuwaiti dinar", "KWT"], KGS: ["Kyrgyzstani som", "KGZ"], LAK: ["Lao kip", "LAO"],
  LBP: ["Lebanese pound", "LBN"], LSL: ["Lesotho loti", "LSO"], LRD: ["Liberian dollar", "LBR"], LYD: ["Libyan dinar", "LBY"],
  MOP: ["Macanese pataca", "MAC"], MGA: ["Malagasy ariary", "MDG"], MWK: ["Malawian kwacha", "MWI"], MYR: ["Malaysian ringgit", "MYS"],
  MVR: ["Maldivian rufiyaa", "MDV"], MRU: ["Mauritanian ouguiya", "MRT"], MUR: ["Mauritian rupee", "MUS"], MXN: ["Mexican peso", "MEX"],
  MDL: ["Moldovan leu", "MDA"], MNT: ["Mongolian togrog", "MNG"], MZN: ["Mozambican metical", "MOZ"], MMK: ["Myanmar kyat", "MMR"],
  NAD: ["Namibian dollar", "NAM"], NPR: ["Nepalese rupee", "NPL"], NIO: ["Nicaraguan cordoba", "NIC"], NGN: ["Nigerian naira", "NGA"],
  MKD: ["North Macedonian denar", "MKD"], OMR: ["Omani rial", "OMN"], PKR: ["Pakistani rupee", "PAK"], PAB: ["Panamanian balboa", "PAN"],
  PGK: ["Papua New Guinean kina", "PNG"], PYG: ["Paraguayan guarani", "PRY"], PEN: ["Peruvian sol", "PER"], PHP: ["Philippine peso", "PHL"],
  PLN: ["Polish zloty", "POL"], QAR: ["Qatari riyal", "QAT"], RON: ["Romanian leu", "ROU"], RUB: ["Russian ruble", "RUS"],
  RWF: ["Rwandan franc", "RWA"], SHP: ["Saint Helena pound", "SHN"], WST: ["Samoan tala", "WSM"], STN: ["Sao Tome and Principe dobra", "STP"],
  SAR: ["Saudi riyal", "SAU"], RSD: ["Serbian dinar", "SRB"], SCR: ["Seychelles rupee", "SYC"], SLE: ["Sierra Leonean leone", "SLE"],
  SGD: ["Singapore dollar", "SGP"], SBD: ["Solomon Islands dollar", "SLB"], SOS: ["Somali shilling", "SOM"], ZAR: ["South African rand", "ZAF"],
  SSP: ["South Sudanese pound", "SDS"], LKR: ["Sri Lankan rupee", "LKA"], SDG: ["Sudanese pound", "SDN"], SRD: ["Surinamese dollar", "SUR"],
  SEK: ["Swedish krona", "SWE"], SYP: ["Syrian pound", "SYR"], TWD: ["New Taiwan dollar", "TWN"], TJS: ["Tajikistani somoni", "TJK"],
  TZS: ["Tanzanian shilling", "TZA"], THB: ["Thai baht", "THA"], TOP: ["Tongan pa'anga", "TON"], TTD: ["Trinidad and Tobago dollar", "TTO"],
  TND: ["Tunisian dinar", "TUN"], TMT: ["Turkmenistan manat", "TKM"], UGX: ["Ugandan shilling", "UGA"], UAH: ["Ukrainian hryvnia", "UKR"],
  AED: ["UAE dirham", "ARE"], UYU: ["Uruguayan peso", "URY"], UZS: ["Uzbekistani som", "UZB"], VUV: ["Vanuatu vatu", "VUT"],
  VES: ["Venezuelan bolivar", "VEN"], VND: ["Vietnamese dong", "VNM"], YER: ["Yemeni rial", "YEM"], ZMW: ["Zambian kwacha", "ZMB"],
  ZWG: ["Zimbabwe Gold", "ZWE"],
};
const ECB = "EUR USD JPY CZK DKK GBP HUF PLN RON SEK CHF ISK NOK TRY AUD BRL CAD CNY HKD IDR ILS INR KRW MXN MYR NZD PHP SGD THB ZAR".split(" ");
const NONE = { SOL: "Somaliland shilling (no ISO 4217 code)" };   // used but not an ISO 4217 currency
const SKIP = new Set(["ATA", "KAS"]);                              // no currency

const atlas = JSON.parse(fs.readFileSync(path.join(root, "public/data/static/atlas-countries.json"), "utf8"));
const names = Object.fromEntries(atlas.features.map((f) => [f.properties.iso, f.properties.n]));
const countries = {}, currencies = {};
for (const [code, [name, list]] of Object.entries(T)) {
  currencies[code] = { n: name, ecb: ECB.includes(code) };
  for (const iso of list.split(" ")) {
    if (!names[iso]) throw new Error(code + ": " + iso + " is not on the map");
    if (countries[iso]) throw new Error(iso + " twice: " + countries[iso] + " and " + code);
    countries[iso] = code;
  }
}
const missing = Object.keys(names).filter((i) => !countries[i] && !NONE[i] && !SKIP.has(i));
if (missing.length) throw new Error("no currency for " + missing.join(" "));
for (const [iso, name] of Object.entries(NONE)) countries[iso] = "";
const j = { source: "ISO 4217 (currency codes and names); rates: European Central Bank", none: NONE, currencies, countries };
fs.writeFileSync(out, JSON.stringify(j));
console.log("wrote", out, Object.keys(currencies).length, "currencies,", Object.keys(countries).length, "countries");
