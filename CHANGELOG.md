# NewMap releases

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
