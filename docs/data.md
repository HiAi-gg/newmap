# Data, search packs and offline use

## Local place indexes

Download [airports.json](https://github.com/HiAi-gg/newmap/releases/latest/download/airports.json)
or [regions.json](https://github.com/HiAi-gg/newmap/releases/latest/download/regions.json).
Choose Local search pack in Studio. Try HND, Португалия or Bavaria in the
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

## Borders

Borders follow the position of the United Nations, not control on the ground. Crimea is part of Ukraine, the Golan Heights part of Syria, and Western Sahara a separate territory. Lines without a final agreement are dashed. `bun data/borders.ts` rebuilds the files from Natural Earth. To show another view, pass your own world-atlas TopoJSON as `detail`. Street tiles come from OpenStreetMap and have their own rules.
