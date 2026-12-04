// The interface strings of the browser code: every tr("key", "English") call in public/js (the helper is t() of public/js/i18n.js; code files alias it as tr
// so that it is not hidden by the (t) => ... callbacks all over the code). The key and the English text must be plain string literals in the call.
// A comment right after the English text becomes the note for the translator:  tr("ui.play", "Play" /* button: starts the animation */).

import fs from "node:fs";
import path from "node:path";
import { ROOT, normalize } from "./core.mjs";

/** notes of the strings whose call has no comment: key -> note */
export const UI_NOTES = {
  "ui.attribution": "Credit line in the corner of the map, followed by links Terms, Privacy, Sources, API.",
  "ui.globe": "Map control: switch to the 3D globe. Tooltip and screen reader label of a small icon button.",
  "ui.flat_map": "Map control: switch to the flat map. Tooltip and screen reader label of a small icon button.",
  "ui.n_items": "Heading of the side panel list: how many things the list holds, {n} is a number (earthquakes, aircraft ...).",
  "ui.items": "Plural noun in the side panel heading after a number (12 items).",
  "ui.sort": "Label of the buttons that choose the sort order of the list.",
  "ui.nothing_to_show": "Shown in the list when it is empty.",
  "ui.list": "Button at the bottom that opens the list of things on the map. Short.",
  "ui.loading": "Shown while the weather forecast of a clicked place loads.",
  "ui.units": "Tooltip of the small button that switches a unit (C/F, km/h/mph).",
  "ui.forecast_unavailable": "Shown when the forecast for a clicked place could not be loaded.",
  "ui.wind": "Weather: wind. Label in a table of the forecast.",
  "ui.humidity": "Weather: relative humidity. Label in a table of the forecast.",
  "ui.pressure": "Weather: air pressure. Label in a table of the forecast.",
  "ui.cloud": "Weather: cloud cover. Label in a table of the forecast.",
  "ui.time": "Column heading of the forecast table; also the screen reader label of the time slider.",
  "ui.temp": "Column heading of the forecast table: temperature. Short.",
  "ui.rain": "Column heading of the forecast table: rain amount. Short.",
  "ui.back_key": "Tooltip of the previous-frame button of the timeline; keep the key name in parentheses.",
  "ui.play_key": "Tooltip of the play button of the timeline; keep the key name in parentheses.",
  "ui.forward_key": "Tooltip of the next-frame button of the timeline; keep the key name in parentheses.",
  "ui.play": "Screen reader label of the play button of the timeline.",
  "ui.pause": "Screen reader label of the pause button of the timeline.",
  "ui.forward": "Screen reader label of the next-frame button of the timeline.",
  "ui.now_key": "Tooltip of the button that jumps the timeline to the present; keep the key name in parentheses.",
  "ui.now": "Button that jumps the timeline to the present moment. One short word.",
  "ui.low": "Left end of a color legend bar: the lowest value.",
  "ui.high": "Right end of a color legend bar: the highest value.",
  "ui.layer_failed": "Message shown when a data layer could not be loaded.",
  "ui.view_of": "Screen reader label of a group of view buttons; {name} is the name of a layer.",
  "ui.source": "Label of the button that chooses the data source of a layer.",
  "ui.auto_now": "Tooltip of the data source button when it is on Auto; {name} is the source Auto picked.",
  "ui.auto": "Data source choice: the site picks the best source for the place in view. One short word.",
  "ui.extras_tip": "Tooltip of the Extras row in the layer list.",
  "ui.extras": "Heading of the row in the layer list that holds the less common layers. One short word.",
  "ui.base_map": "Tab and menu item: the standard street map (base map style). One short word.",
  "ui.base_streets": "Tooltip of the standard street map base map.",
  "ui.base_light": "Base map style: light colors.",
  "ui.base_bright": "Base map style: bright colors.",
  "ui.base_dark": "Base map style: dark colors.",
  "ui.base_satellite": "Base map style: satellite photos.",
  "ui.base_map_button": "Tooltip and screen reader label of the button that opens the base map choice.",
  "ui.sat_slow": "Message shown when the satellite photo server asks for a pause.",
  "ui.alert_storms": "Menu item to switch on push alerts for hurricanes near the visitor.",
  "ui.alert_quakes": "Menu item to switch on push alerts for large earthquakes near the visitor.",
  "ui.alert_aurora": "Menu item to switch on push alerts for aurora tonight.",
  "ui.alerts": "Tooltip, label and menu name of the notification bell.",
  "ui.alerts_blocked": "Message: the browser has blocked notifications.",
  "ui.alerts_full": "Message: the alert list on the server is full.",
  "ui.alerts_not_saved": "Message: the alert choice could not be saved.",
  "ui.about": "Link in the map credits that scrolls to the About section. One word.",
};

const CALL = /\btr\(\s*"([A-Za-z][\w.]*)"\s*,\s*("(?:[^"\\\n]|\\.)*")\s*(?:\/\*\s*([\s\S]*?)\s*\*\/)?\s*[,)]/g;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith(".js")) out.push(p);
  }
  return out;
}

/** { key: { en, ctx } } of the whole browser code (en is normalized the same way as the page strings) */
export function clientStrings(root = path.join(ROOT, "public/js")) {
  const out = {};
  for (const f of walk(root).sort()) {
    const text = fs.readFileSync(f, "utf8"), rel = path.relative(ROOT, f).replace(/\\/g, "/");
    for (const m of text.matchAll(CALL)) {
      const [, key, lit, note] = m, en = JSON.parse(lit), norm = normalize(en).norm;
      const line = text.slice(0, m.index).split("\n").length;
      if (out[key] && out[key].en !== norm) throw new Error(rel + ":" + line + " key " + key + " has two different English texts");
      if (!out[key]) out[key] = { en: norm, ctx: note || UI_NOTES[key] || "interface text in " + rel };
    }
  }
  return out;
}
