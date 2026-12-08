# Koppen-Geiger climate classes, present day 1980-2016 (Beck et al. 2018, Scientific Data 5:180214, CC BY 4.0; doi 10.6084/m9.figshare.6396959)
#   downloads Beck_KG_V1.zip (71 MB, cached in ~/.cache/earthdar-build) and uses Beck_KG_V1_present_0p083.tif (4320 x 2160, 1/12 degree, one byte per cell, 0 = no data)
# -> public/data/static/koppen.png   the classes as a paletted PNG in square web-mercator (4096 x 4096, latitude +-85.05), palette index = class number, index 0 = transparent
#    public/data/static/koppen-a.png ... koppen-e.png  the same picture with only the classes of one main group (A tropical, B dry, C temperate, D cold, E polar)
#    public/data/static/koppen.json  { credit, url, doi, size, classes: [{ n, code, name, color, lon, lat, share }] }  share = percent of the land area (area weighted), lon/lat = a cell of the class near its center
#   Needs Python with Pillow and numpy.   python pipeline/static/build-koppen.py
import io, json, math, os, re, urllib.request, zipfile
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(os.path.expanduser("~"), ".cache", "earthdar-build")
os.makedirs(CACHE, exist_ok=True)
ZIP = os.path.join(CACHE, "Beck_KG_V1.zip")
if not os.path.exists(ZIP):
    urllib.request.urlretrieve("https://ndownloader.figshare.com/files/12407516", ZIP)
z = zipfile.ZipFile(ZIP)
legend = z.read("legend.txt").decode("latin1")
im = Image.open(io.BytesIO(z.read("Beck_KG_V1_present_0p083.tif")))
src = np.array(im, dtype=np.uint8)
H, W = src.shape
assert (W, H) == (4320, 2160), (W, H)

classes = []
for m in re.finditer(r"^\s*(\d+):\s+(\w+)\s+(.+?)\s+\[(\d+) (\d+) (\d+)\]\s*$", legend, re.M):
    n, code, name = int(m.group(1)), m.group(2), re.sub(r"\s+", " ", m.group(3))
    classes.append(dict(n=n, code=code, name=name, color="#%02x%02x%02x" % tuple(int(m.group(i)) for i in (4, 5, 6))))
assert len(classes) == 30

# area share and a cell near the center of each class
lat_of = 90 - (np.arange(H) + 0.5) * 180 / H
lon_of = -180 + (np.arange(W) + 0.5) * 360 / W
wt = np.cos(np.radians(lat_of))[:, None] * np.ones((1, W))
land = (src > 0)
total = wt[land].sum()
for c in classes:
    mask = src == c["n"]
    c["share"] = round(float(wt[mask].sum() / total * 100), 2)
    ys, xs = np.nonzero(mask)
    # the densest 6-degree block of the class (a class often has several regions: the average of them would fall in none), then its cell nearest to the block's mean
    bs = 72
    cnt = np.zeros((H // bs + 1, W // bs + 1)); np.add.at(cnt, (ys // bs, xs // bs), wt[ys, xs])
    by, bx = np.unravel_index(int(np.argmax(cnt)), cnt.shape)
    sel = (ys // bs == by) & (xs // bs == bx)
    my_, mx_ = ys[sel].mean(), xs[sel].mean()
    k = int(np.argmin((ys[sel] - my_) ** 2 + (xs[sel] - mx_) ** 2))
    c["lon"], c["lat"] = round(float(lon_of[xs[sel][k]]), 3), round(float(lat_of[ys[sel][k]]), 3)

# reproject to a square web-mercator picture (nearest cell)
N = 4096
L = 85.0511287798
yy = (np.arange(N) + 0.5) / N
lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * yy))))
row = np.clip(((90 - lat) / 180 * H).astype(int), 0, H - 1)
col = np.clip((((np.arange(N) + 0.5) / N * 360) / 360 * W).astype(int), 0, W - 1)
out = src[row][:, col]
pal = [0] * 768
for c in classes:
    pal[c["n"] * 3:c["n"] * 3 + 3] = [int(c["color"][i:i + 2], 16) for i in (1, 3, 5)]
img = Image.fromarray(out, "P"); img.putpalette(pal)
png = os.path.join(ROOT, "public", "data", "static", "koppen.png")
img.save(png, optimize=True, transparency=0)
# one picture per main group (A tropical, B dry, C temperate, D cold, E polar) for the group filter
for g in "ABCDE":
    keep = np.zeros(256, dtype=np.uint8)
    for c in classes:
        if c["code"][0] == g: keep[c["n"]] = c["n"]
    gi = Image.fromarray(keep[out], "P"); gi.putpalette(pal)
    gi.save(os.path.join(ROOT, "public", "data", "static", "koppen-" + g.lower() + ".png"), optimize=True, transparency=0)
with open(os.path.join(ROOT, "public", "data", "static", "koppen.json"), "w") as f:
    json.dump(dict(credit="Beck et al. 2018 (CC BY 4.0)", url="https://doi.org/10.1038/sdata.2018.214", doi="10.6084/m9.figshare.6396959", size=N, period="1980-2016", classes=classes), f, separators=(",", ":"))
print(len(classes), "classes,", os.path.getsize(png) // 1024, "KB png")
