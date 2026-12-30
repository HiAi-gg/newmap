# SDK guide

New here? The [interactive guide](https://newmap.online/learn.html) shows each feature beside a live map. Complete projects are in [examples](../examples).

Install `newmap-sdk.tgz` from [the latest release](https://github.com/HiAi-gg/newmap/releases/latest) with `bun add ./newmap-sdk.tgz`, or copy `newmap.mjs` next to your page. Import from `@hiai-gg/newmap`, `@hiai-gg/newmap/map`, `@hiai-gg/newmap/core`, `@hiai-gg/newmap/engine` or `@hiai-gg/newmap/personal`.

## createMap

```html
<div id="map" style="height:480px"></div>
<script type="module">
import { createMap } from './newmap.mjs'
const map = createMap(document.querySelector('#map'), { document: {
  version: 1, title: 'Iberia',
  markers: [
    { id: 'lis', label: 'Lisbon', coordinates: [-9.14, 38.72] },
    { id: 'opo', label: 'Porto', coordinates: [-8.61, 41.15], icon: 'camera' },
    { id: 'mad', label: 'Madrid', coordinates: [-3.70, 40.42], icon: 'museum' }
  ],
  routes: [{ id: 'trip', mode: 'flight', stops: ['lis', 'opo', 'mad'] }]
}})
map.play()
</script>
```

That page makes no network requests beyond its own files. Everything else is optional:

| Option | Effect |
| --- | --- |
| `detail`, `context` | Finer borders and city names from `data/countries-50m.json` and `data/context-cities.json` |
| `towns` | Function that loads `data/context-towns.json`. Called once, when the reader zooms into a region |
| `projection` in the document | `"equalEarth"` (default) or `"mercator"` for the flat map |
| `streets: openFreeMap(maplibreFrom('./vendor'))` | Street map with your own copy of MapLibre |
| `confirmStreets` | Ask the reader before the first tile request |
| `globe` | Your WebGL globe instead of the built-in Canvas globe |
| `theme`, `palette` | Light, dark or automatic colors, or your own |
| `keepStreets`, `pitch: 0` | Stay on a flat street map, also when someone zooms out |
| `onBounds` | The area in view as `[west, south, east, north]` after each move |
| `controls` | `false`, or only some buttons, such as `['zoom', 'fit']` |
| `editable`, `onMoveMarker`, `onPoint`, `onSelect` | Build an editor |

Equal Earth keeps the relative area of every country, so use it to compare
countries. Mercator keeps local shapes and directions and enlarges areas near
the poles. `map.setProjection('equalEarth' | 'mercator' | 'globe')` switches at
any time. Street maps always use Mercator tiles.

The returned object has update, select, focus, fit, getView, setView,
setProjection, setTheme, getBounds, streets, world, play, pause, seek, reset, image and
destroy. Road routing is explicit: `await osrm().route(points, 'walk')` returns
a path, distance, time and required credit to save in the route. The public
routing servers allow light use of one request per second. Pass your own
servers for more. See [examples/unified.html](../examples/unified.html).

### Listings, prices and search by area

```js
const map = createMap(host, {
  document: {
    version: 1, basemap: 'streets', clusterFrom: 8,
    markers: homes.map(h => ({ id: h.id, label: h.title, coordinates: [h.lng, h.lat], text: '€450K', weight: h.pricePerSquareMeter }))
  },
  streets: openFreeMap(maplibreFrom('./vendor')), keepStreets: true, pitch: 0,
  onSelect: id => highlight(id),
  onBounds: area => { if (area) searchButton.onclick = () => search(area) }
})
```

`text` is drawn inside the pin, up to 16 characters. `clusterFrom` merges crowded places once more than that many are in view. Change the document to `style: 'heat'` with `map.update` for a heat map: `weight` sets the strength of each place, the largest value is the hottest, and pins with text stay on top. West is larger than east when the area crosses the date line. If street tiles do not load, the same pins, heat and area work on the overview.

### What moves along a route

During playback a plane, person, bicycle or car follows the route, chosen by `mode`. Set `icon` on a route to `plane`, `walk`, `bike`, `car` or `dot`. Your own picture works too: a PNG or WebP data URL of up to 20,000 characters, for example a 96 pixel square. It travels inside the map, so nothing is loaded from another site.

```js
routes: [{ id: 'trip', mode: 'drive', stops: ['lis', 'opo'], icon: 'dot' }]
```

## The classic mount function

Copy dist/newmap.mjs next to your HTML. Serve both files from one origin.

```html
<div id="travel"></div>
<script type="module">
import { mount, itinerary } from './newmap.mjs'
const trip = itinerary([
  { id: 'a', name: 'Lisbon', lon: -9.14, lat: 38.72 },
  { id: 'b', name: 'Porto', lon: -8.61, lat: 41.15 }
])
const map = mount(document.querySelector('#travel'), {...trip, flight:true})
map.play()
</script>
```

Use map.update(spec), map.select(id), map.pause() and map.destroy(). Pass a third argument to mount to handle point selection by ID. parseData(text) reads MapSpec v1, CSV (lon,lat,label) or GeoJSON FeatureCollection (Point, LineString, Polygon and MultiPolygon). Country values use three-digit numeric codes as keys. Styles include light, night and heat. The route function accepts a caller-supplied path provider. Close stops use a schematic grid because the world atlas does not provide street-level precision. Great-circle distances are estimates. Studio is for overview maps, not turn-by-turn navigation.

## Building blocks

| Export | Use |
| --- | --- |
| `createMapController` | Camera and view switching without document drawing |
| `createStore` | Undo and redo for documents |
| `createSearch`, `httpSearch`, `catalog`, `searchPack` | Combine place sources |
| `photon` | Streets, addresses and sights as one more search source |
| `osrm` | Roads for walking, cycling and driving |
| `parseData`, `toGeoJSON` | Import and export |
| `renderStill` | One preview image without a live map |
| `packLink`, `unpackLink` | Compressed links |

## Network services

The map, the globe, city borders and import work without a network, a key or an account. These services are optional, free for light use, and stay off until your code or a reader turns them on.

| Service | Used for | Key | What it sees | Show this credit | When it fails |
| --- | --- | --- | --- | --- | --- |
| [OpenFreeMap](https://openfreemap.org) | Street map | No | IP address and the area in view | OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors | The overview stays, with Retry |
| [OSRM by FOSSGIS](https://routing.openstreetmap.de/about.html) | Walking, cycling and driving routes | No | IP address and the stops | OSRM · FOSSGIS · © OpenStreetMap contributors | The route stays a dotted straight line |
| [Photon by Komoot](https://photon.komoot.io) | Streets, addresses and sights | No | IP address, the search text and a rough area if you set `near` | © OpenStreetMap contributors | City search and coordinates still work |

Each one takes your own address, so a busy site can run its own copy: `openFreeMap(load, { style })`, `osrm({ servers })`, `photon({ endpoint })`. The code of all three is open source.

```js
import { createSearch, httpSearch, photon } from '@hiai-gg/newmap'
const search = createSearch([httpSearch('/v2/places', 'cities'), photon()])
const { places, failed } = await search('Time Out Market, Lisbon')
```

## Optional streets

Use `mountWithStreets(host, spec, onSelect)` for a world overview. Call
`await map.streets(provider)` only when the user chooses the street view.
The provider receives the current document, so use a trusted implementation.
Its `open(node, data, selectedId, onSelect, signal)` should resolve after the
first render with `{select, destroy}`, cancel work on abort and reject on
failure. Set `provider.attribution` to the required credit. A failed or slow
provider falls back to the overview after eight seconds. `map.world()`
returns immediately and preserves the selected stop. No tile server is enabled by default.

### Your own MapLibre from npm

`openFreeMap(load)` accepts any function that returns MapLibre GL JS 5 or 6. Version 6 keeps its worker in a separate file, and a bundler has to be told about it. With Vite:

```js
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
const load = async () => {
  const maplibre = await import('maplibre-gl')
  maplibre.setWorkerUrl(workerUrl)
  return maplibre
}
const streets = openFreeMap(load)
```

Set `worker: { format: 'es' }` in the Vite config. Without the worker the street map never finishes loading and NewMap returns to its overview.

## Phones and tablets

On a page, a map moves with one finger, zooms with two or with a double tap, and glides after a quick drag. For a map inside a long page, use `touch: 'page'`: one finger scrolls the page and two fingers move the map.

### React Native and Expo

```sh
npx expo install @shopify/react-native-skia
```

```tsx
import { NewMapView } from '@hiai-gg/newmap/react-native'

<NewMapView document={trip} theme="auto" selected={id} onSelect={setId} style={{ flex: 1 }} />
```

The component draws the bundled world map, so it works offline and needs no key. Keep `document` and other objects outside the render function or in `useMemo`.

| Prop | Meaning |
| --- | --- |
| `document`, `theme`, `palette` | The map, `light`, `dark` or `auto`, and own colors |
| `selected`, `onSelect`, `onPoint` | Selected place, a tapped place, a tapped empty point |
| `onView`, `onBounds`, `onPlay`, `onStreets` | Camera, visible area, playback and street status |
| `padding` | Space under your own panels, for example a bottom sheet |
| `spin` | Turn an untouched globe slowly. Off for people who reduce motion |
| `active` | Set false while another screen covers the map. It then does no work |
| `detail`, `context`, `towns` | Finer borders, labels and towns, or functions that load them |
| `streets`, `confirmStreets` | Optional street provider and your question before its first request |

Close to a country, show finer borders and city names. Both files are in the package and work offline:

```tsx
const detail = async () => (await import('@hiai-gg/newmap/data/countries-50m.json')).default
const context = async () => (await import('@hiai-gg/newmap/data/context-cities.json')).default
```

A ref gives `fit`, `focus`, `flyTo`, `zoomBy`, `getView`, `setProjection`, `streets`, `world`, `play`, `pause`, `seek` and `reset`.

For streets, install `@maplibre/maplibre-react-native` 11 or later and pass it in:

```tsx
import * as MapLibre from '@maplibre/maplibre-react-native'
import { openFreeStreets } from '@hiai-gg/newmap/react-native'

const streets = openFreeStreets(MapLibre)
```

`openFreeStreets` uses OpenFreeMap without a key. That host then sees the viewed area and the IP address. For your own provider pass `{ maplibre, style, attribution }`.

`@hiai-gg/newmap/native` has only the helpers, without the component, Skia or map data: `readLink`, `writeLink`, `validate`, `geodesicDistanceKm`, `clusterPins`, `osrm`, `createSearch`, `streetScene` and others. A complete screen is in `examples/react-native/App.tsx`.

## Projection engine

Download [demo.html](https://github.com/HiAi-gg/newmap/releases/latest/download/demo.html)
and [engine.mjs](https://github.com/HiAi-gg/newmap/releases/latest/download/engine.mjs)
to one folder. Serve it over local HTTP and open demo.html. Both maps have
independent state. Restart one to release its event handlers and animation.
The default background is bundled. No tile server or telemetry is required.

Use createMapEngine(svg, viewport, state, hooks) as shown in the demo.
Await engine.ready, then use set, lookAt, setAnnotations and destroy.
Pass optional atlas and physical layer URLs only from trusted host configuration.
Call `setNames({ cities, towns })` with the rows of the two context files to show
countries, capitals and cities, `setDetail(topology)` for finer borders,
`countries()` for a picker and `selectCountry(name)` to move there.
The countrySubtitle callback lets the host provide its own statistics.
Grid overlays are illustrative. No official endorsement is implied.

## Build your own map product

Use `@hiai-gg/newmap/core` when your product already has its own data, sign-in and interface. It joins the overview, globe and streets under one camera and leaves everything else to you.

```js
import { createMapController, createStreetMap, maplibreFrom, openFreeMap, worldRenderers } from '@hiai-gg/newmap/core';

const map = createMapController(host, {
  ...worldRenderers(() => ({
    countries, visited: new Set(['PT']), want: new Set(), cities, places: [], saved: [],
    selectedId, layer: 'cities', theme: 'light', selectable: true,
  }), { load: () => import('three') }),
  streets: request => createStreetMap({ ...openFreeMap(maplibreFrom('/vendor')), ...request, theme: 'light', markers }),
  onTarget: target => select(target),
});
// After your data changed:
map.invalidate();
```

`fitPoints(points, width, height)` returns a function that places each stop in a box. Use it for a route drawing when tiles are unavailable. Lark.Tours uses this entry for personal maps, the globe, destinations and every itinerary.

## Private rendering

Use personal.mjs for local canvas drawing, clustering and hit testing.
It accepts coordinates in memory and has no authentication, storage, sharing,
network or analytics client. Keep permissions, user sessions, data loading
and revocation in your host application. Clear the canvas on session changes.
Never place personal data in viewer links. See engine/personal.ts for input types.
