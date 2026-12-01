// Makes the PWA / favicon PNGs from public/favicon.svg:  node tools/make-icons.cjs
// Needs Playwright with a Chromium or Edge (it uses the one in ../webedit/node_modules and the installed Microsoft Edge).
const fs = require("fs"), path = require("path");
const { chromium } = require(path.join(__dirname, "../../webedit/node_modules/playwright"));
const root = path.join(__dirname, ".."), out = path.join(root, "public/icons");
const svg = fs.readFileSync(path.join(root, "public/favicon.svg"), "utf8").replace(/<svg /, '<svg width="100%" height="100%" ');
// name, size, inner scale (the maskable icon keeps the globe inside the safe zone: 60% of the width)
const JOBS = [["icon-192", 192, 1], ["icon-512", 512, 1], ["icon-maskable-512", 512, 0.6], ["apple-touch-icon", 180, 1], ["favicon-32", 32, 1], ["favicon-16", 16, 1]];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: "msedge" });
  for (const [name, size, k] of JOBS) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    const inner = Math.round(size * k);
    await p.setContent('<body style="margin:0;background:#cfe9fb;width:' + size + 'px;height:' + size + 'px;display:flex;align-items:center;justify-content:center"><div style="width:' + inner + "px;height:" + inner + 'px">' + svg + "</div></body>");
    await p.screenshot({ path: path.join(out, name + ".png") });
    await p.close();
  }
  await b.close();
  // favicon.ico: an ICO container with the 16 and 32 px PNGs inside
  const imgs = [16, 32].map((s) => fs.readFileSync(path.join(out, "favicon-" + s + ".png")));
  const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
  let off = head.length;
  imgs.forEach((img, i) => { const s = [16, 32][i], o = 6 + 16 * i; head[o] = s; head[o + 1] = s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(img.length, o + 8); head.writeUInt32LE(off, o + 12); off += img.length; });
  fs.writeFileSync(path.join(root, "public/favicon.ico"), Buffer.concat([head, ...imgs]));
  console.log("icons written to public/icons and public/favicon.ico");
})();
