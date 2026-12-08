// A small reader for .zip and .xlsx files (no dependencies): enough for the EIA-860 workbooks used by build-energy.mjs.
//   zipEntries(buffer) -> Map(name -> Buffer)     (stored and deflate entries)
//   readXlsx(buffer)   -> { sheetName: [[cell, ...], ...] }   (rows of strings and numbers, empty cell = "")
import zlib from "node:zlib";

export function zipEntries(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip file");
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = new Map();
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(lh, lh + csize);
    out.set(name, { get: () => (method === 0 ? data : zlib.inflateRawSync(data)) });
    p += 46 + nl + xl + cl;
  }
  return out;
}
const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&");
const colIndex = (ref) => { let n = 0; for (const c of ref.replace(/\d+/g, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

export function readXlsx(buf) {
  const z = zipEntries(buf), get = (n) => (z.has(n) ? z.get(n).get().toString("utf8") : "");
  const shared = [];
  for (const m of get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
  const wb = get("xl/workbook.xml"), rels = get("xl/_rels/workbook.xml.rels");
  const target = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]), t = /Target="([^"]+)"/.exec(m[0]); if (id && t) target[id[1]] = t[1].replace(/^\/?(xl\/)?/, "xl/"); }
  const sheets = {};
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = unesc(/name="([^"]*)"/.exec(m[0])[1]), rid = /r:id="([^"]+)"/.exec(m[0])[1];
    const xml = get(target[rid]), rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+\d+)"/.exec(c[1]), t = /t="(\w+)"/.exec(c[1]), body = c[2] || "";
        const v = /<v>([\s\S]*?)<\/v>/.exec(body);
        let val = "";
        if (t && t[1] === "inlineStr") val = unesc([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
        else if (v) val = t && t[1] === "s" ? shared[+v[1]] : t && t[1] === "str" ? unesc(v[1]) : t && (t[1] === "b" || t[1] === "e") ? v[1] : Number(v[1]);
        if (ref) row[colIndex(ref[1])] = val;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = "";
      rows.push(row);
    }
    sheets[name] = rows;
  }
  return sheets;
}
