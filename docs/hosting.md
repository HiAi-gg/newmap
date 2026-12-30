# Host NewMap yourself

## Static files

Unpack `newmap-selfhost.tgz` from [the latest release](https://github.com/HiAi-gg/newmap/releases/latest) on any static host. `index.html` is Studio, `learn.html` is the interactive guide, `newmap.mjs` is the SDK, `vendor/` holds MapLibre and three.js, and `data/` holds finer borders. Without the server, Studio searches three example cities. Use `offline.html` for the full city index in one file.

## With city search, REST and MCP

```sh
git clone https://github.com/HiAi-gg/newmap
cd newmap
bun install --frozen-lockfile
bun start
```

The server listens on 127.0.0.1:48591. Set NEWMAP_PORT to change it. Put a reverse proxy with TLS in front of it before you open it to a network.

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

## Older links

Use Studio's examples to try events, an itinerary or a Portugal region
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
