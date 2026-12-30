<picture><source media="(prefers-color-scheme: dark)" srcset="brand/logo-dark.svg"><img src="brand/logo.svg" width="230" alt="NewMap"></picture>

Make a map, share it as a link, or build it into your product. Free and open source, with no account, API key or tracking.

[![A walking route through Lisbon in NewMap Studio](docs/images/lisbon-streets.jpg)](https://newmap.online/studio.html)

**[Open Studio](https://newmap.online/studio.html)** · **[Learn in five minutes](https://newmap.online/learn.html)** · [Examples](https://newmap.online/maps) · [SDK guide](docs/sdk.md) · [REST and MCP](docs/api.md) · [Self-hosting](docs/hosting.md) · [Releases](https://github.com/HiAi-gg/newmap/releases)

## What it does

- **Studio** makes maps in the browser: search or click to add places, draw flights and real walking, cycling or driving routes, play the journey, color countries, and import CSV or GeoJSON. Drafts stay on your device.
- **True country sizes.** World maps open in Equal Earth, with every country and capital named. Mercator and a globe are one click away.
- **One engine** draws a flat map, a globe and streets under one camera. The world map needs no network and no WebGL. Streets are optional and use OpenStreetMap data.
- **Phone apps too.** `NewMapView` draws the same map in React Native and Expo, offline and without a key. [How to add it](docs/sdk.md#phones-and-tablets).
- **Links hold the map.** Nothing is uploaded, so there is nothing to host and no account to lose.
- **Agents can use it.** The MCP server searches cities and returns a ready map link.

## Your first map in a page

Save this as `map.html` and open it. There is nothing to install.

```html
<div id="map" style="height:480px"></div>
<script type="module">
import { createMap } from 'https://newmap.online/sdk/1/newmap.mjs'
const map = createMap(document.querySelector('#map'), { document: {
  version: 1,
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

For a real site, copy [newmap.mjs](https://github.com/HiAi-gg/newmap/releases/latest/download/newmap.mjs) next to your page and import `./newmap.mjs`. Then your readers contact only your server.

Coordinates are `[longitude, latitude]`. Studio writes this code for the map you have open, along with React, Svelte, REST and MCP versions: choose Integrate.

With a bundler, install the package from the release:

```sh
npm install https://github.com/HiAi-gg/newmap/releases/latest/download/newmap-sdk.tgz
```

Complete projects to copy: [HTML](examples/html), [React](examples/react) and [Svelte](examples/svelte).

No code needed? Choose Share in Studio and paste the iframe.

## Connect an AI agent

```sh
claude mcp add --transport http newmap https://newmap.online/map-api/mcp
```

Then ask for "a map of a week in Portugal by car". Other clients need only the address. See [REST and MCP](docs/api.md).

## Run it yourself

```sh
git clone https://github.com/HiAi-gg/newmap && cd newmap
bun install --frozen-lockfile
bun start
```

Open http://127.0.0.1:48591. For a computer without internet, download [offline.html](https://github.com/HiAi-gg/newmap/releases/latest/download/offline.html): one file with Studio and 237,395 searchable settlements.

| ![Renewable electricity by country](docs/images/renewables.jpg) | ![Offices on a night globe](docs/images/offices-night.jpg) |
| --- | --- |

## Privacy

Studio, the SDK and embedded maps contain no analytics. Studio asks before it contacts a street map, a routing service or a linked data file, and says what that service will see. Anyone with a shared link can read the whole map, so keep private places out of links.

## Good to know

- City search covers GeoNames settlements and works offline. Streets, addresses and sights come from an optional OpenStreetMap search that Studio asks about first.
- Public street, routing and address services are run by others and allow light use. Point NewMap at your own for heavy traffic. [What each one sees and needs](docs/sdk.md#network-services).
- NewMap shows overview maps and routes. It is not turn-by-turn navigation.
- Limits are 1,000 places and 30,000 route points per map.
- Documents and links from 1.0 keep working. See [compatibility](COMPATIBILITY.md).

## Contribute

```sh
bun run check
bun test
bun run build
python3 sdk.py && bash examples/check.sh /tmp/newmap-examples
python3 -B -m unittest test_atlas
```

[Open an issue](https://github.com/HiAi-gg/newmap/issues) with the version and a public example. [Changes by release](CHANGELOG.md), [data and search packs](docs/data.md).

## License

Own code is MIT. [NOTICE](NOTICE) lists map data and library terms: Natural Earth, [GeoNames](https://www.geonames.org/), OpenStreetMap, MapLibre and three.js. Keep the credits visible when you republish a map.
