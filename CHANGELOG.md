# NewMap releases

## Unreleased

- Every MCP tool of the self-hosted server says that it only reads, so AI clients can skip needless confirmations.

## 1.9.0

For phones: native apps and mobile pages.

- **React Native and Expo.** `@hiai-gg/newmap/react-native` has `NewMapView`, the same map drawn with Skia: globe, flat map, pins, prices, groups, heat, routes and playback. It works offline. Street detail uses MapLibre React Native and is optional.
- **Helpers without a screen.** `@hiai-gg/newmap/native` has map documents, links, distances, routing, search and street layers for widgets, background tasks and tests. It contains no map data.
- **Faster drawing.** Country outlines are prepared once. A moving map takes 2 to 3 times less time per picture.
- **Phone gestures on the web.** A quick drag glides on, and a double tap zooms in.
- **Maps inside a page.** `touch: "page"` leaves one finger to the page and moves the map with two. Embedded maps now do this, so they no longer trap scrolling.
- Map buttons are 44 pixels on touch screens.

## 1.8.0

For listings, shops, hotels and other catalogs.

- **Text on a pin.** `marker.text` puts up to 16 characters inside the pin, such as a price. Works on the overview, the globe and the street map. In Studio it is the field "Text on the pin". CSV and GeoJSON import read a `text` column.
- **Heat map on streets.** `style: "heat"` now also draws on the street map. Before, only the overview showed it. `marker.weight` sets the strength of a place, for example its price per square meter, and `palette.heat` sets the colors.
- **Search in this area.** `onBounds` reports the area in view after the map stops, and `map.getBounds()` returns it at any time.
- **Grouping from any number.** `clusterFrom: 8` merges crowded places once more than 8 are in view. Clicking a group of places at one address opens them one after another.
- Roads, borders and names are now readable on the dark street map.
- `keepStreets`, `pitch` and a list of `controls` for pages that show only a street map.
- `createStreetMap` has `setHeat`, `getBounds` and `clusterFrom` for products with their own interface.

All of this is optional. Saved maps, links and earlier calls work as before, and earlier versions open the new maps without the new details.

## 1.7.1

- Bus, train and ship are no longer travel icons, because NewMap does not build routes for them. A map that already uses one opens with the icon of its way of travel. The train and ship icons for places stay.

## 1.7.0

Borders as the United Nations shows them.

- Crimea is drawn as part of Ukraine and the Golan Heights as part of Syria. Western Sahara is one separate territory. Northern Cyprus belongs to Cyprus and Somaliland to Somalia. Before, the map followed control on the ground.
- Lines without a final agreement are dashed: Kosovo and Serbia, Western Sahara and Morocco, the line of control in Kashmir, Israel and Palestine, and Abyei.
- Gaza is now on the detailed map.
- `data/borders.ts` rebuilds both border files from Natural Earth. Country codes and the file format stay the same, so saved maps open as before. You can still pass another world-atlas file as `detail`.
- Street maps come from OpenStreetMap and follow its own border rules.

- **Travel icons.** A plane, person, bicycle, car, bus, train, ship or dot now moves along the route. The way of travel picks one, `route.icon` changes it, and Studio also takes your own picture. The picture is made small and saved inside the map.
- **Street detail switches off.** Clearing the box in Studio closes the streets at once, and zooming in does not bring them back until you ask. Grouping of crowded places now also changes on an open street map, and hiding place names works on a map without places.
- After a trip is reset, its slider returns to the start.
- One NewMap mark for Studio, the guide and the website. `brand/mark.ts` draws it.

## 1.6.0

Equal Earth and Mercator side by side, a map with names, and routes that follow roads.

- Flat maps open in Equal Earth, which keeps true relative areas. Mercator is a full second choice in Studio, in links and in the SDK: `"projection": "mercator"` in a document, or `map.setProjection('mercator')`. Older documents open as before.
- Every UN member and observer state has its name and capital, along with territories. More cities appear as you zoom in, then 22,000 towns from `data/context-towns.json`, which loads only when needed.
- Studio finds car, bicycle and walking routes on real roads as soon as you choose them, and again when you move, add or reorder stops. Before, a straight line stayed until you pressed a second button.
- Long road routes work. A drive across several countries used to be rejected because its line had too many points. Lines are now simplified without a visible change, also in share links. Ferries no longer make a route fail.
- When a road service finds no way between two stops, Studio says so and keeps the straight line.
- The projection engine has `setNames`, `setDetail`, `countries` and `selectCountry`, and `lookAt` centers latitude on flat maps too.

## 1.5.0

- Studio finds streets, addresses and sights. It asks before the first request, because the search goes to Photon, a free OpenStreetMap service. City search still works without it.
- SDK: `photon()` adds the same search to `createSearch`. The guide now lists every optional network service with its credit, what it sees and what happens when it fails.
- Shared maps and iframes open sooner. The page is about a third smaller, and finer borders load after the first map is on screen.
- An open place no longer hides behind the map title on shared maps.
- Distances of a route without road geometry say that they are in a straight line.
- Studio has a page heading for screen readers and search engines.

## 1.4.0

Easier to start with, and easier to learn.

- New page `learn.html`: lessons beside a live map. Edit an example and the map changes, then copy the code for HTML, React or Svelte. It is included in the self-hosted package and linked from Studio.
- Complete example projects for HTML, React and Svelte in `examples/`. Each release builds them from the published package.
- A one-file quick start: `https://newmap.online/sdk/1/newmap.mjs` can be imported from any page. Keep your own copy for a real site.
- Marker names no longer slide under the zoom buttons.
- The keyboard list of places no longer covers the open card.
- The card's close button uses the translated text from `messages`.

## 1.3.0

Engine parts for products that keep their own data and interface. Lark.Tours now runs on them.

- New entry `@hiai-gg/newmap/core` (about 45 KB compressed) with the camera controller, WebGL globe, streets, routing and search. It contains no atlas or city list.
- `worldRenderers()` draws a visited-countries map with cities, places and private pins on the overview and the globe. The data stays in the host's memory.
- `fitPoints()` places a small route in a box without tiles, for a drawing that still works when streets are unavailable.
- `createMap({ messages })` translates the built-in controls and notices.
- The controller state has `failed` when the browser offers no canvas at all, so a host can show a list.
- `restoreView` lets the host keep the current area when its selection changed while streets were open.
- A walk through one district now fills the local overview, which is plain paper with a grid at city scale. Before, world borders could draw sea over a coastal town.
- The package can be installed from its release address, so one version and one lockfile hash cover every map: `bun add https://github.com/HiAi-gg/newmap/releases/download/v1.3.0/newmap-sdk.tgz`.

## 1.2.0

A new Studio. The map fills the screen, with one panel for places, layers and look.

- Start from a blank map or eight examples: a trip, a city walk, sights, an event, homes, offices, visited countries and statistics.
- Add places by search, coordinates or a click. Drag markers, reorder the list, and edit names, notes, dates, colors, icons and links. Undo and redo cover every edit.
- Join places by plane, line or real walking, cycling and driving roads.
- Drafts save on this device. Import CSV with common column names, GeoJSON or NewMap JSON, and link a public file that refreshes a layer.
- Share a link, an iframe, a NewMap file, GeoJSON or an image. Integrate shows code for JavaScript, React, Svelte, REST, MCP and self-hosting.
- Phones get a resizable sheet instead of a side panel.
- Studio asks before contacting a street, routing or data service.
- SDK: `renderStill`, `toGeoJSON`, `map.animate`, `extent`, and `focus(id, { ifHidden })`.
- Fixed: plain markers without a number or icon did not show their names. Street names no longer cover pins or each other.
- Opened links now show a clean viewer with Edit a copy.

## 1.1.1

- A city's own name now ranks above the same word used as a translated name of another city. In 1.1.0 "Porto" returned Bordeaux first.

## 1.1.0

One engine for overview, globe and streets. Existing 1.0 documents, links and entry points keep working.

- `createMap(host, options)` joins the local Canvas atlas, a globe and an optional MapLibre street map under one camera. Pan, zoom, pinch and keyboard work in each view. The overview stays usable without network or WebGL.
- Layers, clusters, icons, object cards, a value legend, a heat map scaled to its data, and names that avoid markers and routes.
- Routes with saved road geometry. A road without geometry is drawn dashed as a schematic. Journeys can be played, paused and scrubbed.
- `osrm()` road routing for walking, cycling and driving with one server per mode. It refuses an answer whose speed does not fit the mode.
- Street provider failure returns to the overview with a retry button.
- Finer borders and orientation city names load on demand.
- City search returns the region, so same-named cities can be told apart. "Springfield, Illinois" and "Porto, PT" narrow the result.
  Cities above 50,000 people are found by names in other languages, such as Севилья or 東京.
- Optional MapSpec v1 fields: title, description, layers, routes, view, labels, cluster, basemap, and marker description, date, color, icon, url and layer.
- `packLink` creates compressed `#z=` links for maps above 4,000 characters. Compose returns them as `packedUrl`.
- The offline atlas pack format is now 2 and includes the region index.

## 1.0.0

First stable SDK and portable viewer. The optional writer preserves existing v1 UUIDs. The MCP schema now advertises flight, style and region values. See COMPATIBILITY.md for the hosted and standalone interfaces.

## 1.0.0-rc.2

Optional PostgreSQL map store and transactional UUID-preserving import. The default viewer remains stateless.


## 0.3.0-rc.1
- Added the SVG engine, two-map demo and a separate local personal map renderer.

## 0.1.0-alpha.4
- Added coordinate input, local place packs, 8,802 airports and 4,822 country and region label points.

## 0.1.0-alpha.3
- Added offline.html with a built-in global city index and an atlas staging utility.
- Added an opt-in street renderer interface, timeout recovery and selection synchronization.
- Preserved polygons and routes when adding search results.

## 0.1.0-alpha.2
- Separated nearby itinerary stops and labeled schematic views at city scale.
- Added coverage for selection and fitting at capped zoom.

## 0.1.0-alpha.1
- First preview of the standalone SDK, HTML viewer, REST and MCP service.
