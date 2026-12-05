// Speed cameras and license plate cameras on the map. ONE place for their catalog entries, so the shared files only get a line that merges this in (the same
// pattern as src/severe.js):
//   src/catalog.js   Object.assign(LAYERS / LAYER_FILES) and the two pages, listed in the Transport menu after the traffic cameras
//   src/products.js  CAMERAS.extendProducts(PRODUCTS): the Speed Cameras and Plate Cameras rows
//   src/seo.js       CREDITS, ABOUT and FAQ entries
//   build-pages.mjs  the city pages and their lists (src/cameras-pages.js), the sitemap rows, the links under the maps
// Pure data, no imports: src/owner.js loads the catalog inside the Worker.
//
// speed-cams  (public/js/layers/cameras.js)  highway=speed_camera and enforcement relations (maxspeed, average_speed, traffic_signals) from OpenStreetMap
// plate-cams  (public/js/layers/cameras.js)  man_made=surveillance + surveillance:type=ALPR (what DeFlock.me contributors map), also ANPR
// Both read 10-degree cell files from R2 (cams/speed/..., cams/plates/..., served at /data/cams/...): pipeline/cameras/build-cameras.mjs, weekly (.github/workflows/cameras.yml).
// Data: (c) OpenStreetMap contributors, ODbL. Credit and a link on every page; the license allows ads and commercial use (share-alike applies to the database, which we do not
// republish as a file for download: the cell files are the working copy of the map).

export const CAMERAS = {};

CAMERAS.LAYERS = {
  "speed-cams": { cat: "transport", label: "Speed Cams", title: "Speed and Red-Light Cameras", ads: true },   // OpenStreetMap, ODbL
  "plate-cams": { cat: "transport", label: "Plate Cams", title: "License Plate Cameras (ALPR)", ads: true },   // OpenStreetMap, ODbL
};
CAMERAS.LAYER_FILES = { cameras: ["speed-cams", "plate-cams"] };

CAMERAS.PAGES = [
  { slug: "speed-cameras", title: "Speed Camera Map", seoTitle: "Speed Camera Map: Locations and Red-Light Cameras | Earthdar", menu: "Speed Cameras", cat: "transport", tag: "Map",
    description: "Speed camera map of the world: speed, average-speed and red-light camera locations from OpenStreetMap, with speed limit and direction where mapped.",
    layers: ["speed-cams"], extras: ["plate-cams", "traffic-cams"], view: { center: [-4, 50], zoom: 5.2 },
    keywords: "red light camera traffic camera photo enforcement speed trap radar gun average speed section control gatso speed limit fine ticket map speed camera map speed camera locations speed cameras near me red light camera map" },
  { slug: "license-plate-cameras", title: "License Plate Camera Map", seoTitle: "Flock Camera Map: License Plate Readers (ALPR) | Earthdar", menu: "Plate Cameras", cat: "transport", tag: "Map",
    description: "Flock camera map: license plate readers (ALPR) from OpenStreetMap, with brand, operator and direction where mapped. Community-mapped and incomplete.",
    layers: ["plate-cams"], extras: ["speed-cams", "traffic-cams"], view: { center: [-96, 38], zoom: 4.2 },
    keywords: "alpr anpr flock safety flock camera license plate reader deflock plate recognition surveillance camera locations near me flock camera map license plate reader map license plate camera map flock cameras near me alpr map" },
];

CAMERAS.PRODUCTS = {
  speedcams: { label: "Speed Cameras", std: false, tip: "Speed cameras and red-light cameras mapped on OpenStreetMap", absorbs: { "speed-cams": "self" } },
  platecams: { label: "Plate Cameras", std: false, tip: "License plate cameras (ALPR) mapped on OpenStreetMap", absorbs: { "plate-cams": "self" } },
};
CAMERAS.extendProducts = (PRODUCTS) => { Object.assign(PRODUCTS, CAMERAS.PRODUCTS); };

const OSM = ["OpenStreetMap contributors (ODbL)", "https://www.openstreetmap.org/copyright"];
CAMERAS.CREDITS = { "speed-cams": OSM, "plate-cams": OSM };

const THIN = "The data is community-mapped and incomplete: a camera that is missing here may still be there, and a pin can be out of date.";
CAMERAS.ABOUT = {
  "speed-cameras": "This map shows fixed speed cameras, average-speed (section control) cameras and red-light cameras that volunteers have mapped on OpenStreetMap, worldwide. A pin shows the type, the speed limit and the direction it faces when they are tagged, and a link opens the camera in the OpenStreetMap editor so you can fix or add it. " + THIN + " Mobile and temporary enforcement is not shown. The map is rebuilt from OpenStreetMap every week.",
  "license-plate-cameras": "This map shows automated license plate readers (ALPR, called ANPR in Europe): the cameras that read plates automatically, as mapped on OpenStreetMap, including by contributors to the DeFlock.me project. A pin shows the brand (Flock Safety and others), the operator and the direction it faces when they are tagged, and a link opens the camera in the OpenStreetMap editor. " + THIN + " The map only reports what volunteers have mapped: it does not say how a camera is used or whether it is switched on. Earthdar is not affiliated with Flock Safety or any camera maker.",
};

CAMERAS.FAQ = {
  "speed-cameras": [
    ["Where does the speed camera data come from?", "From OpenStreetMap, the free map of the world that volunteers edit: cameras tagged highway=speed_camera and the enforcement relations that list their devices. The map is rebuilt every week."],
    ["Does this map show every speed camera?", "No. " + THIN + " Coverage is best where many OpenStreetMap mappers live, such as Europe, and thinner elsewhere. Mobile cameras and police with radar guns are not shown."],
    ["What is an average-speed camera?", "A section control: two or more cameras read the plate at both ends of a stretch of road and work out your average speed between them. They are marked as average speed on the map."],
    ["How do I add or fix a camera?", "Click a pin and choose Edit on OpenStreetMap. After you save, the change shows up here at the next weekly update."],
  ],
  "license-plate-cameras": [
    ["What is a license plate camera?", "An automated license plate reader (ALPR, or ANPR in Europe) is a camera, often on a pole or a traffic light, that reads the plates of passing vehicles. Police, cities and private businesses use them. Flock Safety is one of the brands."],
    ["Where does the plate camera data come from?", "From OpenStreetMap, where volunteers tag these cameras with surveillance:type=ALPR. Many of them were found and mapped by contributors to DeFlock.me. The map is rebuilt every week."],
    ["Does this map show every license plate camera?", "No. " + THIN + " A camera with no pin may still be there, and mapping is more complete in some cities than in others."],
    ["How do I add or fix a camera?", "Click a pin and choose Edit on OpenStreetMap, or add a new camera in the OpenStreetMap editor. After you save, the change shows up here at the next weekly update."],
  ],
};

// links from existing maps to the new ones: page slug -> slugs put first in its "Related maps"
CAMERAS.BACKLINKS = { "traffic-cameras": ["speed-cameras", "license-plate-cameras"], traffic: ["speed-cameras"] };
