// What each layer shows, where its data is from and how it works: { what, from, how } per layer id. Shown under the map for every layer that is on
// (build-pages.mjs writes the cards, public/js/layer-info.js shows the ones that are on). tools/check-catalog.mjs checks that every layer used on a page has one.
import A from "./A.js";
import B from "./B.js";
import C from "./C.js";
import D from "./D.js";
import E from "./E.js";
import { WORLDSTATS } from "../worldstats-text.js";
export const LAYER_INFO = Object.assign({}, A, B, C, D, E, WORLDSTATS.LAYER_INFO);
