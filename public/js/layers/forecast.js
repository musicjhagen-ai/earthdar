/* Forecast: there is no longer a layer to switch on. js/core.js opens the place forecast (MET Norway, next 24 hours) in the side panel when you click a weather map,
   or any page that lists this id. The id stays registered so that old saved states and the catalog keep working; it is hidden from the layer list and does nothing. */
Earthdar.register({
  id: "forecast", cat: "weather", label: "Point Forecast", title: "Weather Forecast for Any Place", kind: "overlay", help: "Click anywhere on Earth for the next 24 hours there (MET Norway)",
  on() {},
  off() {},
});
