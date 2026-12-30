import { createMap, maplibreFrom, openFreeMap, osrm, validate, type MapSpec } from '../map';
import { integrations } from '../studio/integrate';
import templates from '../studio/templates.json';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const HOSTED = 'https://newmap.online/sdk/1/newmap.mjs';
const api = new URL(document.documentElement.dataset.api || '.', location.href).href.replace(/\/$/, '');
const template = (id: string) => (templates as unknown as { id: string; document: MapSpec }[]).find(t => t.id === id)!.document;
const lisbon = { id: 'lis', label: 'Lisbon', coordinates: [-9.14, 38.72] as [number, number] };
const docs: Record<string, MapSpec> = {
  trip: { version: 1, markers: [lisbon, { id: 'opo', label: 'Porto', coordinates: [-8.61, 41.15] }, { id: 'mad', label: 'Madrid', coordinates: [-3.7, 40.42] }], routes: [{ id: 'trip', mode: 'flight', stops: ['lis', 'opo', 'mad'] }] },
  places: { version: 1, markers: [{ ...lisbon, icon: 'camera', description: 'Start at the river.' }, { id: 'svq', label: 'Seville', coordinates: [-5.98, 37.39], icon: 'food', color: '#c2410c' }, { id: 'gra', label: 'Granada', coordinates: [-3.6, 37.18], icon: 'museum', date: '2027-04-12' }] },
  values: { version: 1, title: 'Example values', markers: [], values: { '620': 74, '724': 58, '250': 27, '380': 41, '276': 55 } },
  globe: { version: 1, style: 'night', view: { projection: 'globe', center: [-20, 25], zoom: 1.1 }, markers: [{ id: 'nyc', label: 'New York', coordinates: [-74.01, 40.71] }, lisbon, { id: 'cpt', label: 'Cape Town', coordinates: [18.42, -33.92] }] },
  walk: template('walk'),
};
const pretty = (spec: MapSpec) => JSON.stringify(spec, null, 2)
  .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]')
  .replace(/\[\s+("[^\]{}]*?")\s+\]/g, (_, list: string) => `[${list.replace(/\s*\n\s*/g, ' ')}]`);
const say = (text: string, bad = false) => { const live = $('#live'); live.className = bad ? 'bad' : ''; live.replaceChildren(...(text ? [Object.assign(document.createElement('span'), { textContent: text })] : [])); };

const json = (url: string) => () => fetch(url).then(r => r.json());
const detail = json('./data/countries-50m.json'), context = json('./data/context-cities.json');
const open = (document: MapSpec) => createMap($('#map'), {
  document, detail, context, streets: openFreeMap(maplibreFrom('./vendor')),
  // Room for names beside the pins on a phone.
  padding: innerWidth < 600 ? { right: 34 } : undefined,
});
let map = open(docs.trip), shown = 'trip', edited: MapSpec = docs.trip;
/** A new map is what a reader would get, including the document's own view and style. */
function show(name: string, again = false) {
  if (shown === name && !again) return;
  shown = name;
  map.destroy();
  map = open(docs[name]);
  say('');
}
function copyable(box: HTMLElement) {
  const button = Object.assign(document.createElement('button'), { className: 'copy', type: 'button', textContent: 'Copy' });
  button.onclick = async () => {
    const pre = box.querySelector('pre')!;
    try { await navigator.clipboard.writeText(pre.textContent!); button.textContent = 'Copied'; }
    catch { getSelection()!.selectAllChildren(pre); button.textContent = 'Press Ctrl+C'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 1800);
  };
  box.append(button);
}

// Lessons share one map. It shows the lesson that is being read or edited.
const sections = [...document.querySelectorAll<HTMLElement>('section[data-doc]')];
const middle = new IntersectionObserver(entries => {
  if (document.activeElement?.tagName === 'TEXTAREA') return;
  const seen = entries.find(e => e.isIntersecting);
  if (seen) show((seen.target as HTMLElement).dataset.doc!);
}, { rootMargin: '-55% 0px -40% 0px' });
for (const section of sections) {
  middle.observe(section);
  const area = section.querySelector('textarea');
  if (!area) continue;
  const name = section.dataset.doc!;
  area.value = pretty(docs[name]);
  area.rows = Math.min(20, area.value.split('\n').length + 1);
  let timer = 0;
  area.onfocus = () => show(name);
  area.oninput = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      try {
        const next = validate(JSON.parse(area.value));
        const restart = JSON.stringify([next.view, next.style]) !== JSON.stringify([docs[name].view, docs[name].style]);
        docs[name] = edited = next;
        if (restart || shown !== name) show(name, true); else map.update(next);
        say('Updated'); area.classList.remove('bad'); frameworks();
      } catch (error) {
        area.classList.add('bad');
        say(error instanceof SyntaxError ? 'Not valid JSON yet. Look for a missing comma or quote.' : (error as Error).message, true);
      }
    }, 250);
  };
}

$('#first').textContent = `<!doctype html>
<div id="map" style="height:480px"></div>
<script type="module">
import { createMap } from '${HOSTED}'

const map = createMap(document.querySelector('#map'), {
  document: ${pretty(docs.trip).replaceAll('\n', '\n  ')}
})
map.play()
</script>`;

let tab = 'React';
function frameworks() {
  const list = [...integrations(edited, location.href, api).filter(i => ['React', 'Svelte', 'JavaScript'].includes(i.name)).map(i => ({ name: i.name, code: i.code[0] })),
    { name: 'iframe', code: '<iframe src="https://newmap.online/studio.html#map=…"\n  title="Map" width="100%" height="480" style="border:0" loading="lazy"></iframe>\n\nOpen Studio, choose Share and copy the finished iframe with your map inside.' }];
  const host = $('#framework'), pre = document.createElement('pre');
  $('#react .tabs').replaceChildren(...list.map(item => {
    const b = Object.assign(document.createElement('button'), { type: 'button', role: 'tab', textContent: item.name });
    b.setAttribute('aria-selected', String(item.name === tab));
    b.onclick = () => { tab = item.name; frameworks(); [...$('#react .tabs').children].find((x): x is HTMLElement => x.textContent === tab)?.focus(); };
    return b;
  }));
  pre.textContent = list.find(i => i.name === tab)!.code;
  host.replaceChildren(pre);
  copyable(host);
}
frameworks();
$('#mcp').textContent = `claude mcp add --transport http newmap ${api}/mcp`;
$('#mcpfile').textContent = JSON.stringify({ mcpServers: { newmap: { type: 'http', url: api + '/mcp' } } }, null, 2);
for (const pre of document.querySelectorAll('pre')) {
  if (pre.id === 'found' || pre.parentElement!.id === 'framework') continue;
  let box = pre.parentElement!;
  if (!box.classList.contains('code')) { box = Object.assign(document.createElement('div'), { className: 'has' }); pre.replaceWith(box); box.append(pre); }
  copyable(box);
}

$<HTMLFormElement>('#try').onsubmit = async event => {
  event.preventDefault();
  const q = String(new FormData(event.target as HTMLFormElement).get('q')).trim(), out = $('#found');
  const path = '/v2/places?q=' + encodeURIComponent(q);
  try {
    const response = await fetch(api + path);
    if (!response.ok) throw Error();
    const list = await response.json() as { label: string; region?: string; country: string; coordinates: [number, number]; population: number }[];
    out.textContent = `GET ${path}\n\n` + (list.length ? list.slice(0, 6).map(p => `${p.label}${p.region ? ', ' + p.region : ''}, ${p.country}  [${p.coordinates.join(', ')}]`).join('\n') : 'No settlement has this name.');
  } catch { out.textContent = `GET ${path}\n\nCity search needs the NewMap server. Start it with bun start.`; }
};

const actions: Record<string, () => unknown> = {
  play: () => { show('trip'); map.play(); },
  world: () => map.world(),
  select: () => { show('places'); map.select('lis'); },
  fit: () => map.fit(),
  turn: () => map.setProjection('globe'),
  streets: async () => {
    if (!confirm('Lisbon streets come from OpenFreeMap and the walking route from FOSSGIS. They will see your IP address and the area you view. Continue?')) return;
    show('walk');
    const walk = docs.walk, stops = walk.routes![0].stops.map(id => walk.markers.find(m => m.id === id)!.coordinates);
    if (!walk.routes![0].path) try {
      const road = await osrm().route(stops, 'walk');
      docs.walk = { ...walk, routes: [{ ...walk.routes![0], path: road.path, km: road.km, minutes: road.minutes, attribution: road.attribution }] };
      map.update(docs.walk);
    } catch { say('The routing service did not answer. The stops are still here.', true); }
    await map.streets();
  },
};
for (const b of document.querySelectorAll<HTMLElement>('[data-do]')) b.onclick = () => actions[b.dataset.do!]();
