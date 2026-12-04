// Tests for the speed camera and license plate camera data (pipeline/cameras/lib.mjs) and the catalog entries:  node tools/cameras.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { parseGeoJson, speedRows, plateRows, relationInfo, groupCells, cellKey, speedType, cleanDir, brandName, osmEditUrl, osmUrl, slugify, regionCode, countByPlace, thinPlaces, radiusFor, distKm, QUERIES } from "../pipeline/cameras/lib.mjs";
import { LAYERS, PAGES, LAYER_FILES } from "../src/catalog.js";
import { CREDITS, ABOUT, FAQ } from "../src/seo.js";

/** one Postpass feature as a line of JSON (the first argument is ignored: Postpass points are all nodes); `t` = the tags */
const line = (type, id, lat, lon, t = {}) => JSON.stringify({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { osm_id: id, tags: t } });
const parseCsv = (text) => parseGeoJson({ features: text.split("\n").filter(Boolean).map((l) => JSON.parse(l)) });

test("parseGeoJson: reads points, skips impossible positions and non-points", () => {
  const text = [line("node", 1, 33.45, -112.07, { highway: "speed_camera" }), JSON.stringify({ geometry: { type: "LineString", coordinates: [] }, properties: { osm_id: 2 } }), line("node", 3, 95, 10), line("node", 4, 0, 0), line("way", 5, 51.5, -0.1, { highway: "speed_camera" }), ""].join("\n");
  const rows = parseCsv(text);
  assert.deepEqual(rows.map((r) => r.type + r.id), ["node1", "node5"]);
  assert.equal(rows[0].highway, "speed_camera");
});

test("speedType: speed, average speed, red light, none", () => {
  assert.equal(speedType({ highway: "speed_camera" }), "s");
  assert.equal(speedType({ highway: "speed_camera", enforcement: "maxspeed" }), "s");
  assert.equal(speedType({ highway: "speed_camera", enforcement: "traffic_signals" }), "r");
  assert.equal(speedType({ enforcement: "red_light" }), "r");
  assert.equal(speedType({ enforcement: "average_speed" }), "a");
  assert.equal(speedType({ highway: "speed_camera" }, "average_speed"), "a", "the relation says what the device does");
  assert.equal(speedType({ highway: "traffic_signals" }), null);
  assert.equal(speedType({ enforcement: "no_parking" }), null);
});

test("speedRows: types, limit, direction, operator, one row per OSM id, relation devices", () => {
  const rows = parseCsv([
    line("node", 10, 50.1, 8.2, { highway: "speed_camera", maxspeed: "50", direction: "90", operator: "Stadt Frankfurt" }),
    line("node", 11, 50.2, 8.3, { man_made: "surveillance", enforcement: "traffic_signals", "camera:direction": "180" }),
    line("way", 12, 50.3, 8.4, { highway: "speed_camera", maxspeed: "30 mph" }),
    line("node", 13, 50.4, 8.5, { man_made: "surveillance", "surveillance:type": "ALPR", enforcement: "maxspeed" }),   // a plate reader, not a speed camera
    line("node", 10, 50.1, 8.2, { highway: "speed_camera" }),                                                       // the same node twice
  ].join("\n"));
  const devices = parseCsv(line("node", 20, 48.1, 11.5, {}) + "\n" + line("node", 10, 50.1, 8.2, {}));
  const rel = relationInfo({ elements: [{ type: "relation", tags: { type: "enforcement", enforcement: "average_speed", maxspeed: "100" }, members: [{ type: "node", ref: 20, role: "device" }, { type: "node", ref: 21, role: "device" }, { type: "way", ref: 99, role: "from" }] }] });
  assert.deepEqual([...rel.keys()], ["20", "21"]);
  const out = speedRows(rows, rel, devices);
  assert.deepEqual(out.map((r) => r[6]), ["n10", "n11", "n12", "n20"]);
  assert.deepEqual(out[0], [8.2, 50.1, "s", "50", "90", "Stadt Frankfurt", "n10"]);
  assert.equal(out[1][2], "r"); assert.equal(out[1][4], "180");
  assert.equal(out[2][3], "30 mph");
  assert.deepEqual(out[3], [11.5, 48.1, "a", "100", "", "", "n20"]);
});

test("plateRows: ALPR and ANPR only, brand names normalized", () => {
  const rows = parseCsv([
    line("node", 1, 33.75, -84.39, { man_made: "surveillance", "surveillance:type": "ALPR", manufacturer: "Flock Safety", operator: "Atlanta Police Department", direction: "270" }),
    line("node", 2, 33.76, -84.4, { man_made: "surveillance", "surveillance:type": "ALPR", brand: "FLOCK" }),
    line("node", 3, 51.5, -0.1, { "surveillance:type": "ANPR", brand: "Vigilant" }),
    line("node", 4, 51.6, -0.2, { man_made: "surveillance", "surveillance:type": "camera" }),
    line("node", 1, 33.75, -84.39, { "surveillance:type": "ALPR" }),
  ].join("\n"));
  const out = plateRows(rows);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], [-84.39, 33.75, "270", "Flock Safety", "Atlanta Police Department", "n1"]);
  assert.equal(out[1][3], "Flock Safety");
  assert.equal(out[2][3], "Vigilant (Motorola Solutions)");
});

test("brandName and cleanDir", () => {
  assert.equal(brandName("flock safety inc."), "Flock Safety");
  assert.equal(brandName(""), "");
  assert.equal(brandName("ACME CAMERAS"), "Acme Cameras");
  assert.equal(brandName("Genetec AutoVu"), "Genetec");
  assert.equal(cleanDir("450"), "90");
  assert.equal(cleanDir("-90"), "270");
  assert.equal(cleanDir(" Forward "), "forward");
  assert.equal(cleanDir(undefined), "");
});

test("cells: 10-degree keys, rows grouped, the ends of the world", () => {
  assert.equal(cellKey(-180, -90), "0_0");
  assert.equal(cellKey(179.99, 89.99), "35_17");
  assert.equal(cellKey(-112.07, 33.45), "6_12");
  const g = groupCells([[-112.07, 33.45, "s"], [-111.9, 33.4, "s"], [8.2, 50.1, "s"]]);
  assert.deepEqual([...g.keys()].sort(), ["18_14", "6_12"]);
  assert.equal(g.get("6_12").length, 2);
});

test("OpenStreetMap links", () => {
  assert.equal(osmEditUrl("n123"), "https://www.openstreetmap.org/edit?node=123");
  assert.equal(osmEditUrl("w45"), "https://www.openstreetmap.org/edit?way=45");
  assert.equal(osmUrl("r6"), "https://www.openstreetmap.org/relation/6");
});

test("queries: global, polite, the tags that matter", () => {
  assert.match(QUERIES.speed, /highway'='speed_camera'/);
  assert.match(QUERIES.plates, /surveillance:type' IN \('ALPR','ANPR'\)/);
  for (const q of Object.values(QUERIES)) assert.match(q, /^SELECT osm_id, tags, geom FROM postpass_point WHERE /);
});

test("city labels and slugs", () => {
  assert.equal(regionCode("US", "Arizona"), "AZ");
  assert.equal(regionCode("CA", "Ontario"), "ON");
  assert.equal(regionCode("GB", "England"), "");
  assert.equal(slugify("São Paulo"), "sao-paulo");
  assert.equal(slugify("St. John's"), "st-johns");
  assert.equal(slugify("Zürich"), "zurich");
});

test("countByPlace: a camera counts once, for the place it lies deepest in; thinPlaces drops a suburb", () => {
  const places = [
    { name: "Bigtown", lat: 40, lon: -100, pop: 3e6 },
    { name: "Suburb", lat: 40.05, lon: -100, pop: 20000 },
    { name: "Farplace", lat: 45, lon: -100, pop: 500000 },
  ];
  const rows = [[-100, 40.001, "s"], [-100, 40.049, "s"], [-100, 45.02, "s"], [-100, 43, "s"]];
  const out = countByPlace(places, { s: rows });
  assert.deepEqual(out.map((p) => p.s), [1, 1, 1]);   // the second camera is 100 m from the suburb's center: the suburb has it
  assert.equal(radiusFor(3e6), 25); assert.equal(radiusFor(10000), 9);
  assert.ok(Math.abs(distKm(0, 0, 0, 1) - 111.195) < 0.01);
  assert.deepEqual(thinPlaces(places, 12).map((p) => p.name), ["Bigtown", "Suburb", "Farplace"].filter((n) => n !== "Suburb" || distKm(40, -100, 40.05, -100) >= 12));
  assert.deepEqual(thinPlaces([places[0], { ...places[1], lat: 40.02 }], 12).map((p) => p.name), ["Bigtown"]);
});

test("catalog: both layers and pages exist, credit OpenStreetMap, ads allowed, text within the limits", () => {
  for (const id of ["speed-cams", "plate-cams"]) {
    assert.equal(LAYERS[id].cat, "transport"); assert.equal(LAYERS[id].ads, true);
    assert.deepEqual(LAYER_FILES.cameras.includes(id), true);
    assert.match(CREDITS[id][0], /OpenStreetMap contributors \(ODbL\)/); assert.match(CREDITS[id][1], /^https:\/\/www\.openstreetmap\.org\/copyright$/);
  }
  for (const slug of ["speed-cameras", "license-plate-cameras"]) {
    const p = PAGES.find((q) => q.slug === slug);
    assert.ok(p, slug); assert.ok(p.seoTitle.length <= 60, p.seoTitle); assert.ok(p.description.length <= 155, p.description);
    assert.match(ABOUT[slug], /community-mapped and incomplete/); assert.ok(FAQ[slug].length >= 4);
  }
  assert.match(ABOUT["license-plate-cameras"], /not affiliated with Flock Safety/);
});
