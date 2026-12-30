# REST and MCP

The hosted service uses `https://newmap.online/map-api` in place of `http://127.0.0.1:48591`. Requests are processed in memory and not stored.

## HTTP and MCP

```sh
curl 'http://127.0.0.1:48591/v2/places?q=Porto&country=PT'
curl -H 'Content-Type: application/json' http://127.0.0.1:48591/v2/compose \
  -d '{"version":1,"markers":[{"id":"pt","label":"Porto","coordinates":[-8.61,41.15]}]}'
```

For JSON-RPC over HTTP, POST initialize, notifications/initialized, tools/list and tools/call to /mcp. The local service implements search_places and compose_map. Use the same arguments as the corresponding HTTP requests. Check interoperability with your client before use. The loopback server is intended for local development.

## Sharing and privacy

Links contain the map after #map=. Anyone who can read the link can read the coordinates. The server processes requests in memory. Long maps return a file-ready spec with a warning instead of a link. For an updating public source, use #src= followed by an encoded HTTPS URL. Studio asks for confirmation before contacting that origin. Allow CORS at the source. Keep private maps in your own application. Do not put credentials in URLs.
