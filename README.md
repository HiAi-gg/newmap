# NewMap by HiAi

Create a map from coordinates, CSV or GeoJSON, then share a link or embed it. NewMap runs locally without a login, API key, database or analytics. See [the 1.x compatibility contract](COMPATIBILITY.md).

## Run locally

Use Bun 1.4. Install dependencies once, then run offline.

```sh
bun install --frozen-lockfile
bun run check
bun test
bun run build
bun start
```

Open [the viewer](http://127.0.0.1:48591/) or open dist/index.html directly. The small index.html searches three example cities when opened as a file. Download [offline.html](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/offline.html) for the full offline index. Both offline.html and the local server search 237,395 GeoNames settlements, with prefix matching, an optional country filter and a limited alias list. City coverage and search languages are incomplete. No live geocoder is required.

## The map engine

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
| `streets: openFreeMap(maplibreFrom('./vendor'))` | Street map with your own copy of MapLibre |
| `confirmStreets` | Ask the reader before the first tile request |
| `globe` | Your WebGL globe instead of the built-in Canvas globe |
| `theme`, `palette` | Light, dark or automatic colors, or your own |
| `editable`, `onMoveMarker`, `onPoint`, `onSelect` | Build an editor |

The returned object has update, select, focus, fit, getView, setView,
setProjection, setTheme, streets, world, play, pause, seek, reset, image and
destroy. Road routing is explicit: `await osrm().route(points, 'walk')` returns
a path, distance, time and required credit to save in the route. The public
routing servers allow light use of one request per second. Pass your own
servers for more. See [examples/unified.html](examples/unified.html).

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

Use map.update(spec), map.select(id), map.pause() and map.destroy(). Pass a third argument to mount to handle point selection by ID. parseData(text) reads MapSpec v1, CSV (lon,lat,label) or GeoJSON FeatureCollection (Point, LineString, Polygon and MultiPolygon). Country values use three-digit numeric codes as keys. Styles include light, night and heat. The route function accepts a caller-supplied path provider. Close stops use a schematic grid because the world atlas does not provide street-level precision. Great-circle distances are estimates. The viewer is for overview maps, not turn-by-turn navigation.

## HTTP and MCP

```sh
curl 'http://127.0.0.1:48591/v2/places?q=Porto&country=PT'
curl -H 'Content-Type: application/json' http://127.0.0.1:48591/v2/compose \
  -d '{"version":1,"markers":[{"id":"pt","label":"Porto","coordinates":[-8.61,41.15]}]}'
```

For JSON-RPC over HTTP, POST initialize, notifications/initialized, tools/list and tools/call to /mcp. The local service implements search_places and compose_map. Use the same arguments as the corresponding HTTP requests. Check interoperability with your client before use. The loopback server is intended for local development.

## Sharing and privacy

Links contain the map after #map=. Anyone who can read the link can read the coordinates. The server processes requests in memory. Long maps return a file-ready spec with a warning instead of a link. For an updating public source, use #src= followed by an encoded HTTPS URL. The viewer asks for confirmation before contacting that origin. Allow CORS at the source. Keep private maps in your own application. Do not put credentials in URLs.

## Data and license

Own code is MIT. See [NOTICE](NOTICE) for third-party terms and [GeoNames](https://www.geonames.org/) attribution. Run sha256sum -c data/SHA256SUMS to verify the included datasets. Keep the notices when redistributing.

## Offline atlas updates

Python 3.11+ can package the reviewed background and city index without network access.
Run from the checkout root. Share the printed SHA-256 through a trusted channel.

```sh
python3 atlas.py pack atlas.tar 2026-11-25
python3 atlas.py stage atlas.tar "$TRUSTED_SHA256" ../next-release/data
```

Use a fresh release directory with the same code and no data directory. Staging
compares IDs against the checkout running the command, validates both files
and installs them together. Review removals, coverage and NOTICE before switching.
Run `bun test` and `bun run build` inside the staged checkout with dependencies
already installed. Switch the deployment to that release and restart its server.
Keep the previous release for rollback. Existing author documents remain separate.
The self-contained HTML includes its background at build time.

## Optional streets

Use `mountWithStreets(host, spec, onSelect)` for a world overview. Call
`await map.streets(provider)` only when the user chooses the street view.
The provider receives the current document, so use a trusted implementation.
Its `open(node, data, selectedId, onSelect, signal)` should resolve after the
first render with `{select, destroy}`, cancel work on abort and reject on
failure. Set `provider.attribution` to the required credit. A failed or slow
provider falls back to the overview after eight seconds. `map.world()`
returns immediately and preserves the selected stop. No tile server is enabled by default.

## Try an example

Download [offline.html](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/offline.html)
and one file from [examples](examples). Open the viewer, choose the file and
check the numbered stops, shaded areas or route. Export JSON to keep your edits.

| File | Expected result |
| --- | --- |
| [flight.csv](examples/flight.csv) | Three stops from Lisbon to Madrid via Porto |
| [areas.json](examples/areas.json) | Five countries shaded by fictional values |
| [route.geojson](examples/route.geojson) | Two points, a schematic line and a sample polygon |

To try embedding, copy the JavaScript example above and open it on a local web
server. If you want to share your experience, open a GitHub issue with the
version, elapsed time to first map, environment and any confusing step.
Only include public data. A public integration URL is optional.

[Release history](CHANGELOG.md)

## Local place indexes

Download [airports.json](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/airports.json)
or [regions.json](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/regions.json).
Choose Local search pack in the viewer. Try HND, Португалия or Bavaria in the
corresponding pack. Clear the pack to restore city search. Enter longitude,
latitude directly for a pin. No file is uploaded. Region points represent
labels, not boundaries. Airport data is unsuitable for navigation.

For your own POIs supply a JSON array, for example
`[{"kind":"poi","id":"demo:1","country":"PT","label":"Meeting point","aliases":["Start"],"coordinates":[-9.14,38.72]}]`.
The SDK exposes searchPack(array)(query, country). Use up to 50,000 records.
To reproduce the supplied packs use the inputs listed in NOTICE.

```sh
python3 airport_pack.py < airports.csv > airports.json
python3 region_pack.py ne_10m_admin_0_countries.zip ne_10m_admin_1_states_provinces.zip > regions.json
```

## Projection engine

Download [demo.html](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/demo.html)
and [engine.mjs](https://github.com/HiAi-gg/newmap/releases/download/v1.1.0/engine.mjs)
to one folder. Serve it over local HTTP and open demo.html. Both maps have
independent state. Restart one to release its event handlers and animation.
The default background is bundled. No tile server or telemetry is required.

Use createMapEngine(svg, viewport, state, hooks) as shown in the demo.
Await engine.ready, then use set, lookAt, setAnnotations and destroy.
Pass optional atlas and physical layer URLs only from trusted host configuration.
The countrySubtitle callback lets the host provide its own statistics.
Grid overlays are illustrative. No official endorsement is implied.

## Private rendering

Use personal.mjs for local canvas drawing, clustering and hit testing.
It accepts coordinates in memory and has no authentication, storage, sharing,
network or analytics client. Keep permissions, user sessions, data loading
and revocation in your host application. Clear the canvas on session changes.
Never place personal data in viewer links. See engine/personal.ts for input types.

## NewMap 1.0

Use the viewer's examples to try events, an itinerary or a Portugal region
table. Use ISO subdivision codes in the code,value CSV (examples/portugal.csv).
MapSpec stays at version 1. Author coordinates stay in the document when the
background changes. Keep your original file or host it on your own server.

### Moving public links

Run NEWMAP_PUBLIC_EXPORTS=examples/legacy.json bun server.ts and open
[the sample](http://127.0.0.1:48591/embed?map=11111111-1111-4111-8111-111111111111).
Replace the sample with a JSON array of explicitly public exports. Every included
record is public through GET /v1/maps/:uuid. Remove it and restart to withdraw it.
This read-only archive is separate from the optional PostgreSQL writer. Never include private passports.
Keep the previous service available for writes and unverified links during rollout.

### SDK and verification

Install the release archive with bun add ./newmap-sdk.tgz. Import
@hiai-gg/newmap, @hiai-gg/newmap/engine or @hiai-gg/newmap/personal.
The personal renderer works in memory. The host owns authentication, sharing,
revocation and storage.

Run bun install --frozen-lockfile, bun run check, bun test, bun run build
and python3 -B -m unittest test_atlas before submitting changes.
To test MCP, start the service, then in qa run bun install --frozen-lockfile
and bun client.ts http://127.0.0.1:48591/mcp.

## Optional owner-managed PostgreSQL storage

The default viewer and server remain stateless. For persistent writes, use
the source checkout on your backend. Install with bun install --frozen-lockfile.
Apply storage.sql once to an empty dedicated database in a single transaction.
Existing v1 databases with these three tables need no schema change.

```ts
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { mapStore } from './storage'

const client = postgres(process.env.DATABASE_URL!)
const db = drizzle(client)
const store = mapStore(db)
const map = await store.createMap({title:'Portugal'})
await store.addMarker(map.id, {name:'Porto',lon:-8.61,lat:41.15})
const snapshot = await store.getMap(map.id)
await client.end()
```

Use configureMap, addRoute, removeMarker, removeRoute, getMap, listMaps and
deleteMap behind your own authorization checks. This is a trusted server module.
It provides no tenant isolation. Never send DB credentials to browsers or agents.
Use a single writer. Export getMap(id) as JSON, freeze edits and restore with
await restoreMap(destinationDb, snapshot) from ./storage on the destination. UUIDs and the
stored path are preserved. Timestamps are assigned on import. Invalid or conflicting
objects abort the transaction. Compare the geometry, flags, labels and object IDs
before switching traffic. Keep the original read-only until verification completes.
For rollback after new writes, reconcile those writes before changing stores.
The hosted adapter uses the same tables throughout, so switching code requires
no copy. Run bash qa/storage.sh on a local peer-authenticated PostgreSQL test host.
