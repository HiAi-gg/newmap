import { validate, type MapSpec } from '../spec';
export interface Integration { name: string; text: string; code: string[]; link?: [string, string] }
const GITHUB = 'https://github.com/HiAi-gg/newmap';
/** Ready-to-paste examples that use the map currently open in Studio. */
export function integrations(input: MapSpec, page: string, api: string): Integration[] {
  const spec = validate(input);
  // Road geometry can be thousands of numbers. Point to the saved file instead of printing it.
  const heavy = JSON.stringify(spec).length > 3500;
  const json = JSON.stringify(spec, null, 2).replaceAll('<', '\\u003c');
  const data = heavy ? `await fetch('./map.json').then(r => r.json())` : json;
  const small = { version: 1, title: spec.title ?? 'My map', markers: spec.markers.slice(0, 3).map(({ id, label, coordinates }) => ({ id, label, coordinates })), ...(spec.markers.length > 1 ? { routes: [{ id: 'trip', mode: 'flight', stops: spec.markers.slice(0, 3).map(m => m.id) }] } : {}) };
  const sample = JSON.stringify(small.markers.length ? small : { ...small, markers: [{ id: 'lis', label: 'Lisbon', coordinates: [-9.14, 38.72] }] });
  const note = heavy ? ' Save this map as map.json next to the page first.' : '';
  return [
    { name: 'JavaScript', text: 'Copy newmap.mjs from the latest release next to your page.' + note, code: [`<div id="map" style="height:480px"></div>\n<script type="module">\nimport { createMap } from './newmap.mjs'\nconst map = createMap(document.querySelector('#map'), {\n  document: ${data}\n})\n</script>`], link: ['Download the SDK', GITHUB + '/releases/latest'] },
    { name: 'React', text: 'Install newmap-sdk.tgz from the latest release, then use this component.', code: [`import { useEffect, useRef } from 'react'\nimport { createMap } from '@hiai-gg/newmap'\n\nexport function TravelMap({ document }) {\n  const host = useRef(null)\n  const map = useRef(null)\n  useEffect(() => {\n    map.current = createMap(host.current, { document })\n    return () => map.current.destroy()\n  }, [])\n  useEffect(() => { map.current?.update(document) }, [document])\n  return <div ref={host} style={{ height: 480 }} />\n}`] },
    { name: 'Svelte', text: 'Install newmap-sdk.tgz from the latest release, then use this component in Svelte 5.', code: [`<script>\n  import { createMap } from '@hiai-gg/newmap'\n  let { document } = $props()\n  let map\n  function show(host) {\n    map = createMap(host, { document })\n    return { destroy: () => map.destroy() }\n  }\n  $effect(() => { map?.update($state.snapshot(document)) })\n</script>\n\n<div use:show style="height:480px"></div>`] },
    { name: 'REST', text: 'Search cities and build links without an account. Requests are processed in memory and not stored.', code: [`curl '${api}/v2/places?q=Porto&country=PT'`, `curl -H 'Content-Type: application/json' ${api}/v2/compose \\\n  -d '${sample.replaceAll("'", "'\\''")}'`] },
    { name: 'AI agents', text: 'Connect any client that supports Streamable HTTP MCP. The agent searches for cities, composes the map and answers with a link.', code: [`${api}/mcp`, `claude mcp add --transport http newmap ${api}/mcp`, `{\n  "mcpServers": {\n    "newmap": { "type": "http", "url": "${api}/mcp" }\n  }\n}`] },
    { name: 'Self-host', text: 'Unpack newmap-selfhost.tgz on any static host for Studio and the SDK. Run the server for city search, REST and MCP.', code: [`git clone ${GITHUB}\ncd newmap\nbun install\nbun start`], link: ['Read the guide', GITHUB + '#readme'] },
  ];
}
