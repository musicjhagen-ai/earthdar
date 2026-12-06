// Fills the four strings of every city radar page (radar/<slug>: name span, forecast heading, page title, meta description) in all languages
// from one template per language plus a list of translated place names (i18n/city-names/<lang>.json: {"cities": {slug: name}, "countries": {English: name}}).
//   node tools/city-i18n.mjs <outdir>     writes <outdir>/<lang>-city.done.json for every language that has a names file; then:
//                                         node tools/i18n.mjs apply <outdir>
// The first run needs i18n/en.json to contain the radar/* strings (SCOPE has "radar/*", `node tools/i18n.mjs extract`).
// The region of a city is left out of the translated description (it would need a translated name for every region).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CITIES } from "../src/cities.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAMES = path.join(ROOT, "i18n", "city-names");
const out = process.argv[2];
if (!out) throw new Error("usage: node tools/city-i18n.mjs <outdir>");
fs.mkdirSync(out, { recursive: true });

// span = the name line over the forecast, h2 = the forecast heading, title = page title, desc = meta description (<= 155 characters in the languages that allow)
const T = {
  ja: { span: "{c}の雨雲レーダー", h2: "{c}の天気予報", title: "{c}の雨雲レーダー：リアルタイム降雨マップ | Earthdar", desc: "{c}の雨雲レーダー：{c}（{k}）の雨と雪をリアルタイムの地図で表示。{n1}分先までの予報と今後{n2}時間の予報つき。" },
  zh: { span: "{c}天气雷达", h2: "{c}天气预报", title: "{c}天气雷达：实时降雨雷达地图 | Earthdar", desc: "{c}天气雷达：{c}（{k}）实时雨雪地图，含{n1}分钟预报和未来{n2}小时预报。" },
  ko: { span: "{c} 기상 레이더", h2: "{c} 날씨 예보", title: "{c} 기상 레이더: 실시간 비구름 지도 | Earthdar", desc: "{c} 기상 레이더: {c}({k})의 비와 눈을 실시간 지도로 보여 주며 {n1}분 예보와 향후 {n2}시간 예보를 제공합니다." },
  es: { span: "Radar meteorológico de {c}", h2: "Pronóstico del tiempo en {c}", title: "Radar meteorológico de {c}: mapa de lluvia en vivo | Earthdar", desc: "Radar meteorológico de {c}: mapa en vivo de lluvia y nieve en {c}, {k}, con pronóstico a {n1} minutos y las próximas {n2} horas." },
  pt: { span: "Radar meteorológico de {c}", h2: "Previsão do tempo em {c}", title: "Radar meteorológico de {c}: mapa de chuva ao vivo | Earthdar", desc: "Radar meteorológico de {c}: mapa ao vivo de chuva e neve em {c}, {k}, com previsão de {n1} minutos e das próximas {n2} horas." },
  de: { span: "Wetterradar {c}", h2: "Wettervorhersage {c}", title: "Wetterradar {c}: Regenradar live | Earthdar", desc: "Wetterradar {c}: Live-Karte mit Regen und Schnee für {c}, {k}, mit {n1}-Minuten-Vorhersage und den nächsten {n2} Stunden." },
  fr: { span: "Radar météo de {c}", h2: "Prévisions météo pour {c}", title: "Radar météo de {c} : carte de pluie en direct | Earthdar", desc: "Radar météo de {c} : carte en direct de la pluie et de la neige à {c} ({k}), avec prévision à {n1} minutes et pour les {n2} prochaines heures." },
  it: { span: "Radar meteo di {c}", h2: "Previsioni meteo {c}", title: "Radar meteo di {c}: mappa della pioggia in tempo reale | Earthdar", desc: "Radar meteo di {c}: mappa in tempo reale di pioggia e neve per {c}, {k}, con previsione a {n1} minuti e per le prossime {n2} ore." },
  id: { span: "Radar Cuaca {c}", h2: "Prakiraan cuaca {c}", title: "Radar Cuaca {c}: Peta Radar Hujan Langsung | Earthdar", desc: "Radar cuaca {c}: peta hujan dan salju langsung untuk {c}, {k}, dengan prakiraan {n1} menit dan {n2} jam ke depan." },
  ru: { span: "Погодный радар {c}", h2: "Прогноз погоды {c}", title: "Погодный радар {c}: карта осадков онлайн | Earthdar", desc: "Погодный радар {c}: карта дождя и снега онлайн для {c}, {k}, с прогнозом на {n1} мин и на ближайшие {n2} ч." },
  th: { span: "เรดาร์ฝน {c}", h2: "พยากรณ์อากาศ {c}", title: "เรดาร์ฝน {c}: แผนที่ฝนสด | Earthdar", desc: "เรดาร์ฝน {c}: แผนที่ฝนและหิมะสดของ {c} {k} พร้อมพยากรณ์ล่วงหน้า {n1} นาทีและ {n2} ชั่วโมงข้างหน้า" },
  hi: { span: "{c} मौसम रडार", h2: "{c} मौसम पूर्वानुमान", title: "{c} मौसम रडार: लाइव बारिश रडार मानचित्र | Earthdar", desc: "{c} मौसम रडार: {c}, {k} का लाइव बारिश और बर्फ़ का मानचित्र, {n1} मिनट के पूर्वानुमान और अगले {n2} घंटों के साथ।" },
  ar: { span: "رادار الطقس في {c}", h2: "توقعات الطقس في {c}", title: "رادار الطقس في {c}: خريطة المطر المباشرة | Earthdar", desc: "رادار الطقس في {c}: خريطة مباشرة للمطر والثلج في {c}، {k}، مع توقعات لـ{n1} دقيقة وللساعات الـ{n2} القادمة." },
};

const en = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "en.json"), "utf8")).strings;
const byslug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
const items = [];
for (const [key, s] of Object.entries(en)) {
  const m = /^(meta description|page title|text of <h2>|text of <span>).*\(radar\/([a-z0-9-]+)\)$/.exec(s.ctx || "");
  if (!m) continue;
  const kind = m[1] === "meta description" ? "desc" : m[1] === "page title" ? "title" : m[1] === "text of <h2>" ? "h2" : "span";
  items.push({ key, slug: m[2], kind, en: s.en });
}

// the hub page radar/cities has one title of its own
const HUB = { ja: "都市別の雨雲レーダー：{n}都市 | Earthdar", zh: "城市天气雷达：{n}个城市 | Earthdar", ko: "도시별 기상 레이더: {n}개 도시 | Earthdar", es: "Radar meteorológico por ciudad: {n} ciudades | Earthdar", pt: "Radar meteorológico por cidade: {n} cidades | Earthdar", de: "Wetterradar nach Stadt: {n} Städte | Earthdar", fr: "Radar météo par ville : {n} villes | Earthdar", it: "Radar meteo per città: {n} città | Earthdar", id: "Radar Cuaca per Kota: {n} Kota | Earthdar", ru: "Погодный радар по городам: {n} городов | Earthdar", th: "เรดาร์ฝนรายเมือง: {n} เมือง | Earthdar", hi: "शहर के अनुसार मौसम रडार: {n} शहर | Earthdar", ar: "رادار الطقس حسب المدينة: {n} مدينة | Earthdar" };
let langs = 0;
for (const [lang, tpl] of Object.entries(T)) {
  const f = path.join(NAMES, lang + ".json");
  if (!fs.existsSync(f)) { console.log(lang + ": no names file, skipped"); continue; }
  const names = JSON.parse(fs.readFileSync(f, "utf8"));
  const strings = {};
  let fallback = 0;
  for (const it of items) {
    if (it.slug === "cities") { strings[it.key] = it.kind === "title" ? HUB[lang] : (names.countries[it.en] || it.en); continue; }
    const city = byslug[it.slug];
    let c = names.cities[it.slug], k = city ? names.countries[city.country] : "";
    if (!c) { c = city ? city.name : it.en.split(/ (?:weather|Weather)/)[0]; fallback++; }
    if (!k) k = city ? city.country : "";
    strings[it.key] = tpl[it.kind].replaceAll("{c}", c).replaceAll("{k}", k).replace(/\{n(?![12\d])\}/g, "{n}");
  }
  fs.writeFileSync(path.join(out, lang + "-city.done.json"), JSON.stringify({ lang, strings }, null, 1));
  console.log(lang + ": " + Object.keys(strings).length + " strings" + (fallback ? ", " + fallback + " names fell back to English" : ""));
  langs++;
}
console.log(langs + " languages");
