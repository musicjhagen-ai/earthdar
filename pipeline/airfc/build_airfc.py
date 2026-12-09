"""Air-quality and pollen forecasts from Copernicus CAMS -> browser frames in the same format as the GFS layers (public/js/layers/wind.js).

    python pipeline/airfc/build_airfc.py aq     --out airfc-out/aq     [--skip-if-run 2026120700]
    python pipeline/airfc/build_airfc.py pollen --out airfc-out/pollen [--skip-if-run 2026120700]

Needs CAMS_API_KEY (the Atmosphere Data Store key; the licence of both datasets is accepted on that account).
Runs daily in .github/workflows/airfc.yml; pipeline/upload-r2.mjs then puts <out>/<runId>/*.png and <out>/latest.json in R2 under airfc/aq/ or airfc/pollen/,
served as /data/airfc/... by the Worker.

Sources (both CC BY 4.0, "Generated using Copernicus Atmosphere Monitoring Service information [year]"; licence accepted 2026-12-07):
  aq      cams-global-atmospheric-composition-forecasts (ECMWF, 0.4 degree, 00 UTC run, out to 5 days): PM2.5, PM10, dust optical depth (single level),
          ozone and NO2 at the lowest model level (137, about 10 m above ground).
  pollen  cams-europe-air-quality-forecasts (ensemble of the regional models, 0.1 degree, Europe 25W-45E, 30N-72N, out to 4 days): alder, birch, grass,
          mugwort, olive and ragweed pollen at the surface, grains per cubic metre.
A request may cost at most 5,000 "units" (fields); every request here is far below that (at most 6 variables x 33 lead times).

Frames: one PNG per product and lead time, every 3 hours from 0 to 96 h, on a whole-world grid (rows from 90N to 90S, columns from 0E eastward)
so the GFS field code can read them unchanged; "ch8" encoding: value = lo + (hi - lo) * (q / 255) ** pow, one 8-bit channel per value.
Outside the Europe domain the pollen frames are 0 (no pollen shown)."""
import argparse, datetime as dt, glob, json, os, re, shutil, sys, tempfile, zipfile
import numpy as np
import xarray as xr
from PIL import Image
from scipy.interpolate import RegularGridInterpolator

URL = "https://ads.atmosphere.copernicus.eu/api"
STEPS = list(range(0, 97, 3))
CREDIT = "Generated using Copernicus Atmosphere Monitoring Service information"

AIR = 28.9644   # g/mol, dry air
KINDS = {
    "aq": {
        "grid": 0.5, "model": "CAMS global atmospheric composition forecasts (ECMWF)",
        "requests": [
            ("cams-global-atmospheric-composition-forecasts", {"variable": ["particulate_matter_2.5um", "particulate_matter_10um", "dust_aerosol_optical_depth_550nm"]}),
            ("cams-global-atmospheric-composition-forecasts", {"variable": ["nitrogen_dioxide", "ozone"], "model_level": ["137"]}),
        ],
        "base_req": {"type": ["forecast"], "time": ["00:00"], "data_format": "netcdf_zip"},
        # key: (names to look for, factor to the unit)
        "fields": {
            "pm25": (["pm2p5", "particulate_matter_2.5um"], 1e9),            # kg/m3 -> ug/m3
            "pm10": (["pm10", "particulate_matter_10um"], 1e9),
            "dust": (["duaod550", "dust_aerosol_optical_depth"], 1.0),
            "no2": (["no2", "nitrogen_dioxide"], AIR / 46.0055 * 1e9),      # kg/kg -> ppb
            "o3": (["go3", "o3", "ozone"], AIR / 47.9982 * 1e9),
        },
        "products": {
            "aq": {"unit": "ug/m3, ppb", "comps": [{"key": "pm25", "range": [0, 500], "pow": 2}, {"key": "pm10", "range": [0, 1000], "pow": 2}, {"key": "o3", "range": [0, 200]}],
                   "label": "PM2.5 (ug/m3), PM10 (ug/m3), ozone (ppb) near the ground"},
            "aq2": {"unit": "ppb, AOD", "comps": [{"key": "no2", "range": [0, 200], "pow": 2}, {"key": "dust", "range": [0, 4], "pow": 2}],
                    "label": "NO2 (ppb) near the ground, dust optical depth at 550 nm"},
        },
    },
    "pollen": {
        "grid": 0.2, "model": "CAMS European air quality forecasts (ensemble of the regional models)",
        "requests": [
            ("cams-europe-air-quality-forecasts", {"variable": ["alder_pollen", "birch_pollen", "grass_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen"],
                                                   "model": ["ensemble"], "level": ["0"]}),
        ],
        "base_req": {"type": ["forecast"], "time": ["00:00"], "data_format": "netcdf_zip"},
        "fields": {
            "alder": (["apg", "alder"], 1.0), "birch": (["bpg", "birch"], 1.0), "grass": (["gpg", "grass"], 1.0),
            "mugwort": (["mpg", "mugwort"], 1.0), "olive": (["opg", "olive"], 1.0), "ragweed": (["rwpg", "ragweed"], 1.0),
        },
        "products": {
            "pollen1": {"unit": "grains/m3", "comps": [{"key": "alder", "range": [0, 5000], "pow": 3}, {"key": "birch", "range": [0, 5000], "pow": 3},
                                                       {"key": "grass", "range": [0, 5000], "pow": 3}], "label": "Alder, birch and grass pollen"},
            "pollen2": {"unit": "grains/m3", "comps": [{"key": "mugwort", "range": [0, 5000], "pow": 3}, {"key": "olive", "range": [0, 5000], "pow": 3},
                                                       {"key": "ragweed", "range": [0, 5000], "pow": 3}], "label": "Mugwort, olive and ragweed pollen"},
            "pollenlvl": {"unit": "level", "comps": [{"key": "level", "range": [0, 4]}], "label": "Pollen level, the highest of the six (0 none, 1 low, 2 moderate, 3 high, 4 very high)"},
        },
        # grains per m3 where low, moderate, high and very high begin; a rough guide in the spirit of the European pollen services (levels differ by country).
        # The same numbers are in public/js/layers/airfc.js.
        "levels": {"alder": [1, 10, 50, 200], "birch": [1, 10, 50, 200], "olive": [1, 10, 50, 200], "grass": [1, 10, 30, 150], "mugwort": [1, 5, 20, 50], "ragweed": [1, 5, 20, 50]},
    },
}


def api_key():
    """the personal access token (a UUID) out of whatever was stored: the bare token, or the whole "url: ... key: ..." block from the ADS page"""
    raw = os.environ.get("CAMS_API_KEY", "")
    m = re.search(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}", raw)
    if m:
        key = m.group(0)
    else:
        m = re.search(r"key:\s*(\S+)", raw)
        key = (m.group(1) if m else raw).strip()
    # never the key itself: only its shape, so a wrongly pasted secret can be told apart from a bad key
    print("CAMS_API_KEY shape: %d chars stored, %d lines, %d colons, has url %s, has 'key' %s; using %d chars with %d colons, uuid-like %s" % (
        len(raw), raw.count("\n") + 1, raw.count(":"), "http" in raw, "key" in raw.lower(), len(key), key.count(":"),
        bool(re.fullmatch(r"[0-9a-fA-F-]{36}", key))))
    return key


def retrieve(dataset, req, work):
    import cdsapi
    c = cdsapi.Client(url=URL, key=api_key(), quiet=True, progress=False)
    path = tempfile.mktemp(suffix=".download", dir=work)
    c.retrieve(dataset, req, path)
    if zipfile.is_zipfile(path):
        d = path + "_x"
        zipfile.ZipFile(path).extractall(d)
        return sorted(glob.glob(os.path.join(d, "**", "*.nc"), recursive=True))
    return [path]


def combine(dss):
    """one dataset from the downloaded files: CAMS splits a long request by lead time (0-48 h and 51-96 h come as two files with the same
    variables), so files with the same variables are joined along their time dimension in time order, then different variables are merged"""
    groups = {}
    for x in dss:
        groups.setdefault(tuple(sorted(x.data_vars)), []).append(x)
    parts = []
    for g in groups.values():
        if len(g) == 1:
            parts.append(g[0]); continue
        v0 = g[0][next(iter(g[0].data_vars))]
        tdim = next((d for d in v0.dims if not d.startswith("lat") and not d.startswith("lon") and d != "level"), None)
        if tdim is None:
            parts.extend(g); continue
        g = sorted(g, key=lambda x: x[tdim].values[0] if tdim in x.coords else 0)
        parts.append(xr.concat(g, dim=tdim, data_vars="minimal", coords="minimal", compat="override", join="override"))
    return parts[0] if len(parts) == 1 else xr.merge(parts, compat="override", join="override")


def find_var(ds, names):
    for v in ds.data_vars:
        text = (v + " " + str(ds[v].attrs.get("long_name", "")) + " " + str(ds[v].attrs.get("species", ""))).lower()
        if any(n.lower() == v.lower() for n in names):
            return v
    for v in ds.data_vars:
        text = (v + " " + str(ds[v].attrs.get("long_name", "")) + " " + str(ds[v].attrs.get("species", ""))).lower()
        if any(n.lower() in text for n in names):
            return v
    return None


def frames_of(da, t0):
    """the field as (steps, lat, lon) numpy + its lat and lon, whatever the file calls its time dimension"""
    latn = next(d for d in da.dims if d.startswith("lat"))
    lonn = next(d for d in da.dims if d.startswith("lon"))
    other = [d for d in da.dims if d not in (latn, lonn)]
    for d in list(other):
        if da.sizes[d] == 1:
            da = da.isel({d: 0}); other.remove(d)
    if len(other) != 1:
        raise SystemExit("unexpected dimensions %s for %s" % (dict(da.sizes), da.name))
    tn = other[0]
    da = da.transpose(tn, latn, lonn)
    return da.values.astype(np.float32), da[latn].values.astype(np.float64), da[lonn].values.astype(np.float64), lead_hours(da, tn, t0)


def lead_hours(da, tn, t0):
    """the lead time in hours of each frame, from the file's own time coordinate (lead times, valid times or plain hours)"""
    n = da.sizes[tn]
    if tn in da.coords:
        t = da[tn].values
        if np.issubdtype(t.dtype, np.timedelta64):
            return (t / np.timedelta64(1, "h")).astype(np.float64)
        if np.issubdtype(t.dtype, np.datetime64):
            return ((t - np.datetime64(t0.replace(tzinfo=None))) / np.timedelta64(1, "h")).astype(np.float64)
        t = np.asarray(t, np.float64)
        if n and t.min() >= 0 and t.max() <= 120:
            return t
    return np.asarray(STEPS[:n], np.float64)


def to_steps(arr, hours, steps):
    """the frames at the given lead hours, interpolated in time between the file's frames (the pollen forecast can be coarser than 3-hourly)"""
    order = np.argsort(hours)
    hours, arr = hours[order], arr[order]
    out = np.empty((len(steps),) + arr.shape[1:], np.float32)
    for i, h in enumerate(steps):
        j = int(np.searchsorted(hours, h))
        if j < len(hours) and hours[j] == h:
            out[i] = arr[j]
        elif j == 0 or j >= len(hours):
            out[i] = arr[min(max(j, 0), len(hours) - 1)]
        else:
            w = (h - hours[j - 1]) / (hours[j] - hours[j - 1])
            out[i] = arr[j - 1] * (1 - w) + arr[j] * w
    return out


def regridder(lat, lon, step):
    """returns fn(2-D source field) -> world grid (ny, nx), rows 90N..90S, columns 0..360-step east; 0 outside the source"""
    lon = ((lon + 180.0) % 360.0) - 180.0
    order = np.argsort(lon)
    lon = lon[order]
    flip = lat[0] > lat[-1]
    lat = lat[::-1] if flip else lat
    wrap = lon[-1] - lon[0] > 350
    if wrap:
        lon = np.concatenate([lon[-1:] - 360.0, lon, lon[:1] + 360.0])
    nx, ny = int(round(360 / step)), int(round(180 / step)) + 1
    tlon = ((np.arange(nx) * step + 180.0) % 360.0) - 180.0
    tlat = 90.0 - np.arange(ny) * step
    pts = np.stack(np.meshgrid(tlat, tlon, indexing="ij"), -1).reshape(-1, 2)

    def fn(v):
        v = v[:, order]
        if flip:
            v = v[::-1, :]
        if wrap:
            v = np.concatenate([v[:, -1:], v, v[:, :1]], axis=1)
        f = RegularGridInterpolator((lat, lon), np.nan_to_num(v, nan=0.0), bounds_error=False, fill_value=0.0)
        return f(pts).reshape(ny, nx)
    return fn, nx, ny


def q8(v, lo, hi, pw=1):
    u = np.clip((v - lo) / (hi - lo), 0.0, 1.0)
    if pw and pw != 1:
        u = u ** (1.0 / pw)
    return np.round(u * 255.0).astype(np.uint8)


def build(kind, out, skip, day):
    K = KINDS[kind]
    work = tempfile.mkdtemp()
    run = None
    for back in (0, 1):   # today's 00 UTC run, else yesterday's (the 00 UTC run is complete by about 10 UTC)
        d = (day - dt.timedelta(days=back)).strftime("%Y-%m-%d")
        run_id = d.replace("-", "") + "00"
        if skip and run_id == skip:
            print("run %s is already published" % run_id)
            os.makedirs(out, exist_ok=True); open(os.path.join(out, "SKIP"), "w").close()
            return
        try:
            files = []
            for dataset, extra in K["requests"]:
                req = dict(K["base_req"], **extra, date=["%s/%s" % (d, d)], leadtime_hour=[str(s) for s in STEPS])
                print("request", dataset, json.dumps(req))
                files += retrieve(dataset, req, work)
            run = d
            break
        except Exception as e:   # not out yet: try the day before
            print("run %s not available: %s" % (run_id, e))
    if not run:
        raise SystemExit("no CAMS run available")
    ds = combine([xr.open_dataset(f) for f in files])
    print("variables:", {v: dict(ds[v].sizes) for v in ds.data_vars})

    t0 = dt.datetime.strptime(run, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc)
    vals, rg, raw = {}, None, {}
    for key, (names, factor) in K["fields"].items():
        v = find_var(ds, names)
        if v is None:
            print("missing %s (looked for %s): left at 0" % (key, names)); continue
        arr, lat, lon, hrs = frames_of(ds[v], t0)
        if rg is None:
            rg = regridder(lat, lon, K["grid"])
        raw[key] = (arr * factor, hrs, v)
    if not raw:
        raise SystemExit("no field found")
    # the 3-hourly steps the file covers (a field that ends sooner sets the end for all)
    last = min(float(h.max()) for _, h, _ in raw.values())
    steps = [h for h in STEPS if h <= last + 1e-6]
    print("lead hours in file: %s -> %d steps to %d h" % (sorted(set(int(x) for x in next(iter(raw.values()))[1])), len(steps), steps[-1]))
    for key, (arr, hrs, v) in raw.items():
        vals[key] = to_steps(arr, hrs, steps)
        print("%-8s <- %-12s max %.4g" % (key, v, float(np.nanmax(vals[key]))))
    if not vals:
        raise SystemExit("no field found")
    if "levels" in K:   # 0 below 1 grain, then 1 to 4 across the level steps (2.5 = halfway through moderate)
        lv = None
        for key, t in K["levels"].items():
            if key not in vals:
                continue
            x = np.interp(vals[key], [0] + t, [0, 1, 2, 3, 4])
            lv = x if lv is None else np.maximum(lv, x)
        vals["level"] = lv
    fn, nx, ny = rg

    run_id = run.replace("-", "") + "00"
    shutil.rmtree(out, ignore_errors=True)
    d_out = os.path.join(out, run_id); os.makedirs(d_out)
    products = {}
    for name, P in K["products"].items():
        files, total = [], 0
        for i, h in enumerate(steps):
            chans = []
            for c in P["comps"]:
                g = fn(vals[c["key"]][i]) if c["key"] in vals else np.zeros((ny, nx))
                chans.append(q8(g, c["range"][0], c["range"][1], c.get("pow", 1)))
            if len(chans) == 1:
                img = Image.fromarray(chans[0], "L")
            else:
                while len(chans) < 3:
                    chans.append(np.zeros((ny, nx), np.uint8))
                img = Image.fromarray(np.stack(chans, -1), "RGB")
            f = "%s_f%03d.png" % (name, h)
            img.save(os.path.join(d_out, f), optimize=True)
            total += os.path.getsize(os.path.join(d_out, f)); files.append(f)
        products[name] = {"enc": "ch8", "unit": P["unit"], "label": P["label"], "comps": P["comps"],
                          "grid": {"nx": nx, "ny": ny, "lon0": 0, "lat0": 90, "dlon": K["grid"], "dlat": K["grid"]}, "files": files, "bytes": total}
        print("%s: %d frames, %.1f MB" % (name, len(files), total / 1e6))
    man = {
        "model": K["model"], "source": "Copernicus Atmosphere Monitoring Service (CAMS), Atmosphere Data Store, CC BY 4.0", "credit": CREDIT + " " + run[:4],
        "run": t0.isoformat().replace("+00:00", "Z"), "runId": run_id, "generated": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "hours": steps, "times": [(t0 + dt.timedelta(hours=h)).isoformat().replace("+00:00", "Z") for h in steps],
        "base": "/data/airfc/%s/%s/" % (kind, run_id), "products": products,
    }
    with open(os.path.join(out, "latest.json"), "w") as fh:
        json.dump(man, fh, separators=(",", ":"))
    with open(os.path.join(d_out, "manifest.json"), "w") as fh:
        json.dump(man, fh, separators=(",", ":"))
    print("wrote", out, run_id)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("kind", choices=sorted(KINDS))
    a.add_argument("--out", required=True)
    a.add_argument("--skip-if-run", default="")
    a.add_argument("--day", default="", help="YYYY-MM-DD (default today, UTC)")
    o = a.parse_args()
    day = dt.datetime.strptime(o.day, "%Y-%m-%d") if o.day else dt.datetime.now(dt.timezone.utc)
    build(o.kind, o.out, o.skip_if_run, day)
