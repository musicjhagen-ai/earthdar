// The aurora maths for Node (page builder, data job, push sender, tests). The code itself lives in public/js/aurora-calc.js so that the browser and Node
// run the very same file; it sets globalThis.AuroraCalc.
import "../public/js/aurora-calc.js";
export const AuroraCalc = globalThis.AuroraCalc;
export const { geomagLat, reach, kpNeedRaw, kpNeeded, kpInt, gScale, kpText, DAYS_PER_CYCLE, bearingToPole, dir16, dirShort, sunAlt, darkSpans, tonight, moonIllum, kpRows, cloudAt, outlook, lookAt, LABELS, HOUR, DAY } = AuroraCalc;
