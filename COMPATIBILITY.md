# NewMap 1.x compatibility

The ESM entry points are the SDK contract. Import the package root
for createMap, mount, itinerary, parseData, compose and decode, /map for the
unified engine alone, /engine for createMapEngine and /personal for local
rendering. Keep the instance returned
by mount. Call update, select, play, pause and destroy on that instance.
Avoid imports from internal source files. New optional fields and tools can
appear in minor releases. Removing documented entry points or changing
coordinate order requires a major release.

## Documents and links

MapSpec v1 uses longitude then latitude in WGS-84, stable string marker IDs
and public labels. Keep the version at 1 even when upgrading the SDK.
A saved #map= link contains a URI-encoded JSON snapshot. Reopen it with
decode(location.hash). A #src= link refers to an external HTTPS document.
The author controls its updates. Keep the original file when compose returns
a warning instead of a URL above 4,000 characters. Map backgrounds may
change independently of author data.

Fields added in 1.1 are optional. Readers before 1.1 ignore them and still show
every marker, line and area. They cannot show a route defined only in routes,
so set flight as well when an older reader must draw the journey. A compressed
#z= link needs NewMap 1.1 or later. #map= links stay the default for small maps.

A document cannot enable a network provider. basemap "streets" is a request.
The host chooses the provider and whether to ask the reader first.

## Service profiles

| Operation | Local | Hosted at https://newmap.online |
| --- | --- | --- |
| City lookup | GET /v2/places | GET /map-api/v2/places |
| Compose | POST /v2/compose | POST /map-api/v2/compose |
| Streamable HTTP | /mcp | /map-api/mcp |
| MCP city lookup | search_places | search_cities |
| MCP document | compose_map | compose_map |
| Public document | /#map=… | /studio.html#map=… |

Use tools/list to negotiate capabilities. Hosted search_places retains the
older curated place directory. Hosted /map-api/v1/maps and the corresponding
write tools use the server's write authorization and rate limits. A missing
write credential returns HTTP 401 and MCP error -32001 for tools. Existing
/embed?map=UUID links depend on their host or an explicit public export.
The local archive supplies reads only. Use storage.ts on your own backend
for database writes. Do not copy private account data to the archive.

## Upgrade check

Run bun test and bun run build. Start the server and run qa/client.ts against
its /mcp URL after installing the QA dependencies. The client compares three
searches and the composed link with REST. Test database import separately
with bash qa/storage.sh. Keep the previous application and database backup.
