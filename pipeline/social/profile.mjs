// The profile of the two accounts (post.mjs --setup, run by the workflow Social profile). No person, no place: the name Earthdar and the site.
// Bluesky allows 256 characters of bio, Mastodon 500 (a field value 255).
export const PROFILE = {
  name: "Earthdar",
  bluesky: "Earthquakes, tropical storms, aurora and sky events as they happen, each with a live map. Automated account: posts only, no replies. Data from USGS, NOAA and NASA. earthdar.com",
  mastodon: "Earthquakes, tropical storms, aurora and sky events as they happen, each with a live map and the facts. Automated account: posts only, no replies. Data from USGS, NOAA, NASA and the IMO. Free, no sign-up: https://earthdar.com",
  fields: [["Website", "https://earthdar.com"], ["Daily digest", "https://earthdar.com/today"], ["Feed", "https://earthdar.com/feeds/today.xml"], ["Data", "USGS, NOAA, NASA, IMO"]],
};
