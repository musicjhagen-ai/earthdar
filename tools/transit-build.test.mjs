// Test of pipeline/transit/lib.mjs (CSV reader, simplifier, shape picking).   node tools/transit-build.test.mjs
import { splitCsv, readCsv, simplify, roundDedupe, pickShapes, cleanColor, cap } from "../pipeline/transit/lib.mjs";
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok:   " : "FAIL: ") + what); if (!ok) failed++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check(eq(splitCsv('a,"b,c","d ""q"" e",,f'), ["a", "b,c", 'd "q" e', "", "f"]), "splitCsv: quotes, commas, escaped quotes, empty field");

const text = "\ufeffroute_id,route_short_name,route_long_name\r\n1 ,A,\"Long, name\"\r\n2,,\"Two\nlines\"\r\n3,C\r\n";
const rows = [];
async function* chunks(s, n) { for (let i = 0; i < s.length; i += n) yield Buffer.from(s.slice(i, i + n)); }
await readCsv(chunks(text, 5), (r) => rows.push(r));   // tiny chunks split fields and quotes everywhere
check(rows.length === 3, "readCsv: 3 rows (BOM, CRLF, multi-line quoted field): " + rows.length);
check(rows[0].route_id === "1 " && rows[0].route_long_name === "Long, name", "readCsv: quoted comma kept");
check(rows[1].route_short_name === "" && rows[1].route_long_name === "Two\nlines", "readCsv: empty field and embedded newline");
check(rows[2].route_long_name === "", "readCsv: short row padded with empty strings");

const line = [[0, 0], [1, 0.0001], [2, 0], [3, 0.00005], [4, 0]];
check(eq(simplify(line, 0.001), [[0, 0], [4, 0]]), "simplify: drops points within tolerance");
check(eq(simplify([[0, 0], [1, 0], [2, 1], [3, 0]], 0.1), [[0, 0], [1, 0], [2, 1], [3, 0]]), "simplify: keeps real corners");
check(eq(simplify(line, 0), line), "simplify: tolerance 0 keeps everything");
check(eq(simplify([[0, 0], [1, 1]], 5), [[0, 0], [1, 1]]), "simplify: two points stay");
check(eq(roundDedupe([[1.000041, 2.00004], [1.00004, 2.000041], [1.5, 2]]), [[1, 2], [1.5, 2]]), "roundDedupe: 4 decimals, consecutive duplicates dropped");

const trips = [
  { route_id: "R", direction_id: "0", shape_id: "s1" }, { route_id: "R", direction_id: "0", shape_id: "s2" }, { route_id: "R", direction_id: "0", shape_id: "s2" },
  { route_id: "R", direction_id: "1", shape_id: "s3" }, { route_id: "Q", direction_id: "", shape_id: "s4" }, { route_id: "Z", direction_id: "0", shape_id: "" },
];
const p = pickShapes(trips);
check(eq(p.get("R"), ["s2", "s3"]), "pickShapes: most used shape per direction: " + JSON.stringify(p.get("R")));
check(eq(p.get("Q"), ["s4"]) && !p.has("Z"), "pickShapes: no direction ok, no shape skipped");
check(cleanColor("#FF00aa ") === "ff00aa" && cleanColor("xyz") === "" && cleanColor(undefined) === "", "cleanColor");
check(cap("x".repeat(80)).length === 60 && cap(null) === "", "cap names at 60, null -> empty");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
