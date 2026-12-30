import { catalog } from '../catalog';
import { distanceKm, parseData, toGeoJSON } from '../layers';
import { coarseAtlas, districtPieces, pieceAt, type Atlas, readAtlas } from '../map/atlas';
import { createMap, renderStill, type NewMap } from '../map/create';
import { ICONS, isTravelIcon, TRAVEL, TRAVEL_BY_MODE, type IconName, type TravelIcon } from '../map/icons';
import { maplibreFrom } from '../map/loaders';
import { inkOn } from '../map/palette';
import { NO_ROAD, osrm, type TravelMode } from '../map/routing';
import { countryName, createSearch, httpSearch, photon, placeContext, type FoundPlace } from '../map/search';
import { shareLink } from '../map/share';
import { createStore } from '../map/store';
import { openFreeMap } from '../map/streets';
import { searchPack } from '../packs';
import { decode, draft, search as samples, unpackLink, validate, type MapSpec, type Marker, type RouteMode } from '../spec';
import { copy, download, get, h, icon, toast } from './dom';
import { allow, allowed, drafts, readPublic, type Draft, type Source } from './drafts';
import * as edit from './edit';
import { integrations } from './integrate';
import { smallPicture } from './picture';
import templates from './templates.json';

const online = location.protocol.startsWith('http'), api = document.documentElement.dataset.api ?? '';
const framed = self !== top, phone = matchMedia('(max-width: 760px)'), compact = matchMedia('(max-width: 1100px)');
const COLORS = ['#0b5c74', '#c2410c', '#2f7d5b', '#4a4c9c', '#a3265e', '#8a6100', '#14262f'];
const MODES: [RouteMode | null, string, string][] = [[null, 'close', 'Not joined'], ['flight', 'plane', 'By plane'], ['line', 'line', 'Straight line'], ['walk', 'walk', 'On foot'], ['bike', 'bike', 'By bike'], ['drive', 'car', 'By car']];
document.querySelectorAll<SVGSVGElement>('svg[data-i]').forEach(el => icon(el.dataset.i!, el));

const store = createStore<MapSpec>({ version: 1, markers: [] });
let draftId = crypto.randomUUID() as string, sources: Source[] = [];
let selected = '', tab = 'places', adding = false, painting = false, viewing = false, routeId = 'route';
let map: NewMap, atlas: Atlas | undefined, context: Parameters<typeof renderStill>[2]['context'];

/* ---------- map ---------- */
const remote = (name: string) => () => fetch('data/' + name + '.json').then(r => { if (!r.ok) throw Error(); return r.json(); });
function mountMap() {
  map = createMap(get('map'), {
    document: store.get(), editable: !viewing, card: viewing, wheel: framed ? 'ctrl' : true, touch: framed ? 'page' : 'map',
    ...(online ? {
      detail: async () => { const raw = await remote('countries-50m')(); atlas = readAtlas(raw); return raw; },
      context: async () => context = await remote('context-cities')(),
      towns: remote('context-towns'),
      streets: openFreeMap(maplibreFrom('vendor')),
    } : {}),
    confirmStreets: () => consent('streets', 'Show street detail?', 'Street maps come from OpenFreeMap. That service will see your IP address and the area you look at. Your places and notes stay here.', 'Show streets'),
    onSelect: id => pick(id ?? '', false),
    onPoint: at => {
      if (painting) { paint(at); return; }
      if (adding) { setAdding(false); place({ label: 'Place ' + (store.get().markers.length + 1), coordinates: at }, true); }
    },
    onMoveMarker(id, at, done) {
      store.commit(edit.editMarker(store.get(), id, { coordinates: [Number(at[0].toFixed(5)), Number(at[1].toFixed(5))] }), 'drag:' + id);
      if (done) { store.seal(); if (selected !== id) pick(id, false); }
    },
    onPlay({ playing, progress }) {
      icon(playing ? 'pause' : 'play', get('play').querySelector('svg')!);
      get('play').setAttribute('aria-label', playing ? 'Pause journey' : 'Play journey');
      get<HTMLInputElement>('seek').value = String(Math.round(progress * 1000));
    },
  });
  inset(); map.fit(false);
}
function inset() {
  if (viewing) { map.setPadding({ top: get('caption').hidden ? 0 : 46, bottom: get('journey').hidden ? 0 : 50 }); return; }
  map.setPadding(phone.matches ? { top: 50, right: 36, bottom: sheetSize() + (get('journey').hidden ? 0 : 60) } : { left: 344, top: 52, right: get('card').hidden || compact.matches ? 0 : 330, bottom: get('journey').hidden ? 0 : 44 });
}

/* ---------- history and saving ---------- */
let saving: ReturnType<typeof setTimeout> | undefined, roading: ReturnType<typeof setTimeout> | undefined;
function save() {
  clearTimeout(saving); saving = undefined;
  const spec = store.get();
  if (viewing || (!spec.markers.length && !spec.values && !spec.lines && !spec.polygons && !spec.title)) return;
  get('saved').textContent = drafts.save({ id: draftId, document: spec, sources, updated: Date.now() }) ? 'Saved on this device' : 'Not saved. Export a file';
}
store.subscribe(spec => {
  if (selected && !spec.markers.some(m => m.id === selected)) { selected = ''; }
  map?.update(spec); if (selected) map?.select(selected);
  render();
  get('saved').textContent = '';
  clearTimeout(saving); saving = setTimeout(save, 500);
  clearTimeout(roading); roading = setTimeout(keepRoads, 500);
});
addEventListener('pagehide', () => { if (saving) save(); });
const commit = (next: MapSpec, group?: string) => {
  try { validate(next.markers.length || next.values || next.lines || next.polygons ? next : { ...next, routes: undefined, markers: [{ id: 'x', label: 'x', coordinates: [0, 0] }] }); store.commit(next, group); return true; }
  catch { toast('That change does not fit on a map. Limits are 1,000 places and 30,000 route points.'); return false; }
};
function load(spec: MapSpec, saved?: Draft) {
  if (saving) save();
  draftId = saved?.id ?? crypto.randomUUID(); sources = saved?.sources ?? [];
  selected = ''; routeId = spec.routes?.[0]?.id ?? 'route'; setAdding(false); painting = false;
  store.reset(edit.open(spec)); map.reset(); map.setTheme(undefined);
  if (spec.view) map.setView(spec.view); else { map.setProjection('flat'); inset(); map.fit(false); }
  schedule();
}

/* ---------- places ---------- */
const byId = (id: string) => store.get().markers.find(m => m.id === id);
function pick(id: string, move = true) {
  if (viewing) return;
  selected = id; store.seal();
  map.select(id || null);
  render(); inset();
  if (id && move) map.focus(id, { ifHidden: true });
}
function place(found: Partial<FoundPlace> & Pick<Marker, 'label' | 'coordinates'>, naming = false) {
  const spec = store.get(), ids = new Set(spec.markers.map(m => m.id));
  let id = found.id && !ids.has(found.id) ? found.id : 'p' + crypto.randomUUID().slice(0, 8);
  const layer = spec.layers?.find(l => l.id === byId(selected)?.layer && l.visible !== false)?.id;
  const marker: Marker = { id, label: found.label, coordinates: found.coordinates, ...(layer ? { layer } : {}) };
  if (!commit(edit.addMarker(spec, marker, routeId))) return;
  if (found.country) places.set(id, placeContext(found as FoundPlace));
  tab = 'places'; pick(naming ? id : '', false);
  if (phone.matches) sheet(1);
  if (store.get().markers.length === 1 && !naming) map.animate(found.coordinates, 9); else if (!naming) map.fit();
  if (naming) { const name = get('card').querySelector('input'); name?.focus(); name?.select(); }
}
/** Region and country of places added by search, only for display. */
const places = new Map<string, string>();
const about = (m: Marker) => m.date ?? places.get(m.id) ?? m.coordinates.slice().reverse().map(n => n.toFixed(3)).join(', ');
function setAdding(on: boolean) {
  adding = on; if (on) painting = false;
  document.body.classList.toggle('adding', adding || painting);
  get('add').setAttribute('aria-pressed', String(on));
  get('toast').hidden = true;
  if (on) { toast(phone.matches ? 'Tap the map where the place is' : 'Click the map where the place is. Esc cancels.'); if (phone.matches) sheet(0); }
}
function paint(at: [number, number]) {
  const values = store.get().values ?? {}, regional = Object.keys(values).some(c => c.startsWith('PT-'));
  const area = pieceAt(regional ? districtPieces() : (atlas ?? coarseAtlas()).pieces, at);
  if (area && /^(\d{3}|PT-\d\d)$/.test(area.id)) commit(edit.toggleCountry(store.get(), area.id));
}

/* ---------- side panel ---------- */
function stopRow(m: Marker, i: number, stops: string[], total: number) {
  const at = stops.indexOf(m.id), spec = store.get(), fill = m.color ?? spec.accent ?? '#0b5c74';
  const grip = h('button', { type: 'button', class: 'grip', 'aria-label': `Move ${m.label}. Use the arrow keys`, onkeydown: (e: Event) => {
    const key = (e as KeyboardEvent).key, to = key === 'ArrowUp' ? i - 1 : key === 'ArrowDown' ? i + 1 : -1;
    if (to < 0 || to >= total) return;
    e.preventDefault(); commit(edit.moveMarker(store.get(), m.id, to));
    (get('body').querySelectorAll('.grip')[to] as HTMLElement)?.focus();
  }, onpointerdown: (e: Event) => dragRow(e as PointerEvent, m.id) }, icon('grip'));
  return h('li', { class: ['stop', at >= 0 && 'routed', at === 0 && 'first', at === stops.length - 1 && 'last', m.id === selected && 'on'].filter(Boolean).join(' '), 'data-id': m.id, style: `--dot:${fill};--dot-ink:${inkOn(fill)}` },
    h('span', { class: 'dot' }, m.icon ? icon(m.icon) : at >= 0 ? String(at + 1) : ''),
    h('button', { type: 'button', class: 'go', 'aria-pressed': String(m.id === selected), onclick: () => pick(m.id) }, h('b', {}, m.label), h('small', {}, about(m))), grip);
}
function dragRow(e: PointerEvent, id: string) {
  const grip = e.currentTarget as HTMLElement, row = grip.closest('li')!, rows = [...row.parentElement!.children] as HTMLElement[];
  const from = rows.indexOf(row); let to = from;
  grip.setPointerCapture(e.pointerId); row.classList.add('drag');
  const move = (ev: PointerEvent) => {
    rows.forEach(r => r.classList.remove('over', 'down'));
    const box = get('body').getBoundingClientRect();
    if (ev.clientY > box.bottom - 30) get('body').scrollTop += 12; else if (ev.clientY < box.top + 30) get('body').scrollTop -= 12;
    const hit = rows.findIndex(r => ev.clientY < r.getBoundingClientRect().bottom); to = hit < 0 ? rows.length - 1 : hit;
    if (to !== from) rows[to].classList.add('over', ...(to > from ? ['down'] : []));
  };
  const end = (ev: PointerEvent) => {
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
    rows.forEach(r => r.classList.remove('over', 'down', 'drag'));
    if (ev.type === 'pointerup' && to !== from) commit(edit.moveMarker(store.get(), id, to));
  };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}
const km = (n: number) => n < 10 ? n.toFixed(1) + ' km' : Math.round(n).toLocaleString('en') + ' km';
function placesTab(): Node[] {
  const spec = store.get(), route = spec.routes?.find(r => r.id === routeId) ?? spec.routes?.[0];
  if (route) routeId = route.id;
  if (!spec.markers.length) return [h('div', { class: 'stack' },
    h('p', {}, spec.values ? 'This map colors countries and has no places yet.' : 'Search for a city above, or use the pin to click a place on the map.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => setAdding(true) }, icon('pin'), 'Click the map'), h('button', { class: 'btn', type: 'button', onclick: gallery }, icon('grid'), 'See examples')))];
  const road = route && isRoad(route.mode), stops = route?.stops ?? [];
  const length = route && (route.km ?? distanceKm(stops.flatMap(id => { const m = byId(id); return m ? [m.coordinates] : []; })));
  const out: Node[] = [];
  if ((spec.routes?.length ?? 0) > 1) out.push(h('label', { class: 'field' }, 'Route', h('select', { onchange: (e: Event) => { routeId = (e.target as HTMLSelectElement).value; render(); } }, ...spec.routes!.map((r, i) => { const o = h('option', { value: r.id }, r.label ?? 'Route ' + (i + 1)); o.selected = r === route; return o; }))));
  if (spec.markers.length > 1) out.push(h('div', { class: 'modes', role: 'group', 'aria-label': 'How places are joined' }, ...MODES.map(([mode, glyph, name]) =>
    h('button', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String((route?.mode ?? null) === mode), onclick: () => { map.reset(); if (commit(edit.setMode(store.get(), mode, routeId)) && online && mode && isRoad(mode)) void followRoads(); } }, icon(glyph)))));
  if (route && stops.length > 1) out.push(h('div', { class: 'row hint' }, h('span', {}, km(length!) + (route.minutes ? ` · ${route.minutes < 90 ? Math.round(route.minutes) + ' min' : (route.minutes / 60).toFixed(1) + ' h'}` : route.mode === 'flight' || route.path ? '' : ' in a straight line')),
    road && !route.path && online && h('button', { type: 'button', class: 'btn', id: 'roads', disabled: finding.has(route.id), onclick: () => followRoads() }, finding.has(route.id) ? 'Finding the route…' : 'Follow real roads')));
  if (route && stops.length > 1) out.push(travelPicker(route));
  out.push(h('ol', { class: 'stops' + (road && !route.path ? ' road' : ''), style: route?.color || spec.accent ? '--c:' + (route?.color ?? spec.accent) : '' }, ...spec.markers.map((m, i) => stopRow(m, i, stops, spec.markers.length))));
  return [h('div', { class: 'stack' }, ...out)];
}
const TRAVEL_NAMES: Record<TravelIcon, string> = { plane: 'Plane', walk: 'Person', bike: 'Bicycle', car: 'Car', dot: 'Dot' };
/** What moves along the route. The way of travel decides until the author chooses. */
function travelPicker(route: Road) {
  const usual = TRAVEL_BY_MODE[route.mode], own = route.icon && !isTravelIcon(route.icon) ? route.icon : undefined, now = own ? undefined : route.icon ?? usual;
  const set = (value: string | undefined) => {
    const at = Number(get<HTMLInputElement>('seek').value) / 1000;
    if (!commit(edit.editRoute(store.get(), route.id, { icon: value === usual ? undefined : value }))) return;
    // Show the choice on the map at once.
    map.seek(at > 0 && at < 1 ? at : .4);
  };
  const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', hidden: true, 'aria-label': 'Picture for the traveler', onchange: async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    const picture = await smallPicture(file).catch(() => undefined);
    if (picture) set(picture); else toast('Could not use that picture. Choose a PNG, JPG, WebP or SVG up to 10 MB.');
  } });
  return h('div', { class: 'field', id: 'travel' }, 'Moves along the route', h('div', { class: 'icons', role: 'group', 'aria-label': 'What moves along the route' },
    ...(Object.keys(TRAVEL) as TravelIcon[]).map(name => h('button', { type: 'button', title: TRAVEL_NAMES[name], 'aria-label': TRAVEL_NAMES[name], 'data-travel': name, 'aria-pressed': String(now === name), onclick: () => set(name) }, icon(name))),
    h('button', { type: 'button', class: 'own', title: own ? 'Replace your picture' : 'Use your own picture', 'aria-label': own ? 'Replace your picture' : 'Use your own picture', 'data-travel': 'own', 'aria-pressed': String(!!own), onclick: () => input.click() }, own ? h('img', { src: own, alt: '' }) : icon('image'), own ? 'Replace' : 'Your own'), input));
}
const isRoad = (mode: RouteMode): mode is TravelMode => !['flight', 'line'].includes(mode);
type Road = NonNullable<MapSpec['routes']>[number];
/** Routes being fetched, and the last request that found nothing, so that editing never repeats it. */
const finding = new Map<string, AbortController>(), missed = new Map<string, string>(), inFlight = new Map<string, string>();
const signature = (r: Road) => r.mode + r.stops.map(id => byId(id)?.coordinates.join()).join(';');
async function followRoads(id = routeId, quiet = false) {
  const route = store.get().routes?.find(r => r.id === id);
  if (!route || route.path || route.stops.length < 2 || !isRoad(route.mode)) return;
  if (!quiet && !(await consent('roads', 'Find the route on real roads?', 'The stops of this route are sent to the public OSRM service run by FOSSGIS. It will see their coordinates and your IP address, but not names or notes. Later changes to a road route are sent the same way.', 'Find the route'))) return;
  const mark = signature(route), own = new AbortController();
  finding.get(id)?.abort(); finding.set(id, own); inFlight.set(id, mark); render();
  const current = () => { const now = store.get().routes?.find(r => r.id === id); return !own.signal.aborted && now && !now.path && signature(now) === mark; };
  try {
    const found = await router.route(route.stops.map(s => byId(s)!.coordinates), route.mode, own.signal);
    if (!current()) return;
    missed.delete(id);
    // The road completes the edit that asked for it. One undo takes both back.
    store.amend(edit.editRoute(store.get(), id, { path: found.path, km: Number(found.km.toFixed(2)), minutes: Math.round(found.minutes), attribution: found.attribution }));
  } catch (error) {
    if (!current()) return;
    missed.set(id, mark);
    toast((error as Error).message === NO_ROAD ? 'No road joins these places. The dotted line is straight.' : 'The route service did not answer. The dotted line is straight.', { label: 'Try again', run: () => followRoads(id) });
  } finally { if (finding.get(id) === own) { finding.delete(id); render(); } }
}
/** After a stop moved, was added or removed, fetch its road again. Only for people who agreed before. */
function keepRoads() {
  if (viewing || !online || !allowed('roads')) return;
  for (const r of store.get().routes ?? []) if (isRoad(r.mode) && !r.path && r.stops.length > 1 && missed.get(r.id) !== signature(r)) {
    if (finding.has(r.id) && inFlight.get(r.id) === signature(r)) continue;
    void followRoads(r.id, true);
  }
}
const router = osrm();
const addresses = photon({ near: () => store.get().markers.length ? map.getView().center : undefined });
/** Photos of the street examples. Kept out of the page so that shared maps open faster. */
let photos: Promise<Record<string, string>> | undefined;
const thumbs = () => photos ??= online ? remote('examples')().catch(() => ({})) : Promise.resolve({});

function layersTab(): Node[] {
  const spec = store.get(), values = Object.entries(spec.values ?? {});
  const names = new Map<string, string>(coarseAtlas().labels.map(l => [l.id, l.name])); if (values.some(([c]) => c.startsWith('PT-'))) for (const p of districtPieces()) names.set(p.id, p.name);
  return [h('div', { class: 'stack' },
    ...(spec.layers ?? []).map(layer => {
      const source = sources.find(s => s.layer === layer.id), count = spec.markers.filter(m => m.layer === layer.id).length;
      return h('div', { class: 'stack', style: 'gap:4px' }, h('div', { class: 'row', style: 'flex-wrap:nowrap' },
        h('input', { type: 'checkbox', checked: layer.visible !== false, 'aria-label': 'Show ' + layer.name, style: 'width:20px;height:20px;flex:none', onchange: (e: Event) => commit(edit.editLayer(store.get(), layer.id, { visible: (e.target as HTMLInputElement).checked })) }),
        h('input', { class: 'text', value: layer.name, maxlength: 64, 'aria-label': 'Layer name', onchange: (e: Event) => { const name = (e.target as HTMLInputElement).value.trim(); if (name) commit(edit.editLayer(store.get(), layer.id, { name })); else render(); } }),
        source && h('button', { class: 'btn plain icon', type: 'button', 'aria-label': 'Refresh ' + layer.name, title: 'Refresh now', onclick: () => pull(source, true) }, icon('redo')),
        h('button', { class: 'btn plain icon', type: 'button', 'aria-label': 'Delete layer ' + layer.name, title: 'Delete the layer and keep its places', onclick: () => { sources = sources.filter(s => s.layer !== layer.id); commit(edit.removeLayer(store.get(), layer.id)); } }, icon('trash'))),
      h('small', { class: 'hint' }, `${count} ${count === 1 ? 'place' : 'places'}` + (source ? ` from ${new URL(source.url).hostname}` + (source.updated ? ', updated ' + new Date(source.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '') : '')));
    }),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => commit({ ...store.get(), layers: [...(store.get().layers ?? []), { id: 'l' + crypto.randomUUID().slice(0, 6), name: 'New layer' }] }) }, icon('plus'), 'Add layer'),
      h('button', { class: 'btn', type: 'button', onclick: linkSource }, icon('link'), 'Link public data')),
    h('p', { class: 'hint' }, 'Hidden layers are not drawn, but they stay readable in a shared link.'),
    h('h3', {}, 'Countries'),
    h('button', { class: 'btn', type: 'button', 'aria-pressed': String(painting), onclick: () => { painting = !painting; adding = false; get('add').setAttribute('aria-pressed', 'false'); document.body.classList.toggle('adding', painting); render(); if (painting) { toast('Click countries to color them. Click again to clear.'); if (phone.matches) sheet(0); } } }, icon('flag'), painting ? 'Done coloring' : 'Color countries by clicking'),
    ...values.slice(0, 80).map(([code, value]) => h('div', { class: 'row', style: 'flex-wrap:nowrap' }, h('span', { style: 'flex:1' }, names.get(code) ?? code),
      h('input', { class: 'text', type: 'number', step: 'any', value: String(value), style: 'width:96px', 'aria-label': 'Value for ' + (names.get(code) ?? code), onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); commit({ ...store.get(), values: { ...store.get().values, [code]: n } }); } }),
      h('button', { class: 'btn plain icon', type: 'button', 'aria-label': 'Clear ' + (names.get(code) ?? code), onclick: () => commit(edit.toggleCountry(store.get(), code)) }, icon('close')))))];
}
function lookTab(): Node[] {
  const spec = store.get(), set = (patch: Partial<MapSpec>, group?: string) => commit(edit.update(store.get(), patch), group);
  const check = (label: string, on: boolean, run: (v: boolean) => unknown) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: on, style: 'width:20px;height:20px', onchange: (e: Event) => run((e.target as HTMLInputElement).checked) }), label);
  const globe = map.getView().projection === 'globe';
  return [h('div', { class: 'stack' },
    h('div', { class: 'field' }, 'Style', h('div', { class: 'row' }, ...([['light', 'Light'], ['night', 'Night'], ['heat', 'Heat map']] as const).map(([v, name]) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String((spec.style ?? 'light') === v), onclick: () => set({ style: v === 'light' ? undefined : v }) }, name)))),
    h('div', { class: 'field' }, 'Shape', h('div', { class: 'row' },
      ...([['equalEarth', 'Equal Earth'], ['mercator', 'Mercator']] as const).map(([v, name]) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(!globe && (spec.projection ?? 'equalEarth') === v), onclick: () => { map.setProjection('flat'); set({ projection: v === 'mercator' ? v : undefined }); render(); } }, name)),
      h('button', { class: 'btn', type: 'button', 'aria-pressed': String(globe), onclick: () => { map.setProjection('globe'); render(); } }, 'Globe')),
      h('small', { class: 'hint' }, globe ? 'A globe has no distortion of its own, but shows one side at a time.' : spec.projection === 'mercator' ? 'Mercator keeps angles, like most web maps. Countries far from the equator look larger than they are.' : 'Equal Earth shows every country at its true relative size.')),
    h('div', { class: 'field' }, 'Main color', swatches(spec.accent, color => set({ accent: color }))),
    check('Show place names', spec.labels !== false, v => set({ labels: v ? undefined : false })),
    // Smaller maps are never grouped, so the choice would do nothing there.
    (spec.markers.length > 60 || spec.cluster === false) && check('Group crowded places', spec.cluster !== false, v => set({ cluster: v ? undefined : false })),
    online && check('Open with street detail', spec.basemap === 'streets', async v => {
      if (!v) { set({ basemap: undefined }); map.world(); return; }
      // Keep the box unticked when the person declines.
      if (await map.streets() || map.controller.state.mode === 'street') set({ basemap: 'streets' }); else render();
    }),
    h('div', { class: 'field' }, 'First view', h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => { set({ view: map.getView() }); toast('The map will open like this'); } }, spec.view ? 'Update to this view' : 'Use this view'), spec.view && h('button', { class: 'btn plain', type: 'button', onclick: () => set({ view: undefined }) }, 'Fit all places'))),
    h('label', { class: 'field' }, 'About this map', h('textarea', { maxlength: 2000, value: spec.description ?? '', oninput: (e: Event) => set({ description: (e.target as HTMLTextAreaElement).value || undefined }, 'about'), onblur: () => store.seal() })))];
}
function swatches(now: string | undefined, run: (color: string | undefined) => void) {
  return h('div', { class: 'swatches' }, ...COLORS.map(c => h('button', { type: 'button', style: '--s:' + c, 'aria-label': 'Color ' + c, 'aria-pressed': String((now ?? COLORS[0]) === c), onclick: () => run(c === COLORS[0] ? undefined : c) })),
    h('input', { type: 'color', value: now ?? COLORS[0], 'aria-label': 'Another color', style: 'width:32px;height:32px;border:0;background:none;padding:0', onchange: (e: Event) => run((e.target as HTMLInputElement).value) }));
}

/** Rebuild the panel, but never pull a field away from someone who is typing. */
function render() {
  if (viewing || !map) return;
  const spec = store.get(), focus = document.activeElement as HTMLElement | null;
  const title = get<HTMLInputElement>('title'); if (focus !== title) title.value = spec.title ?? '';
  get<HTMLButtonElement>('undo').disabled = !store.canUndo(); get<HTMLButtonElement>('redo').disabled = !store.canRedo();
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const typing = (box: HTMLElement) => box.contains(focus) && focus!.matches('input:not([type=checkbox]):not([type=color]),textarea');
  const body = get('body');
  if (!typing(body)) {
    const top = body.scrollTop, label = body.contains(focus) ? focus!.getAttribute('aria-label') ?? focus!.textContent : null;
    body.replaceChildren(...(tab === 'places' ? placesTab() : tab === 'layers' ? layersTab() : lookTab())); body.scrollTop = top;
    if (label) [...body.querySelectorAll<HTMLElement>('button,input')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === label)?.focus({ preventScroll: true });
  }
  const card = get('card'), marker = byId(selected);
  card.hidden = !marker;
  if (!marker) card.replaceChildren(); else if (!typing(card) || card.dataset.id !== marker.id) { const top = card.querySelector('.scroll')?.scrollTop ?? 0, same = card.dataset.id === marker.id; card.dataset.id = marker.id; card.replaceChildren(...cardBody(marker)); if (same) card.querySelector('.scroll')!.scrollTop = top; }
  journey();
}
function journey() {
  const list = store.get().routes ?? edit.open(store.get()).routes ?? [], ready = list.some(r => r.stops.length > 1 || r.path);
  const was = get('journey').hidden; get('journey').hidden = !ready; document.body.classList.toggle('trip', ready && !viewing);
  if (ready) get('km').textContent = km(list.reduce((n, r) => n + (r.km ?? distanceKm(r.stops.flatMap(id => { const m = byId(id); return m ? [m.coordinates] : []; }))), 0)) + (list.some(r => r.mode !== 'flight' && !r.path) ? ' in a straight line' : '');
  if (was === ready) inset();
}
function cardBody(m: Marker): Node[] {
  const spec = store.get(), set = (patch: Partial<Marker>, group?: string) => commit(edit.editMarker(store.get(), m.id, patch), group && group + m.id);
  const line = (label: string, key: 'label' | 'date' | 'url' | 'text', extra: Record<string, unknown> = {}) => h('label', { class: 'field' }, label, h('input', { value: m[key] ?? '', ...extra,
    oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; if (key !== 'url' && (v.trim() || key !== 'label')) set({ [key]: v }, key); },
    onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (key !== 'url') return; if (v && !/^https:\/\/[^\s@]+\.[^\s@]+$/.test(v)) { toast('Links start with https://'); return; } set({ url: v || undefined }); },
    onblur: () => store.seal() }));
  const route = spec.routes?.find(r => r.id === routeId);
  return [h('button', { class: 'grab', 'aria-label': 'Resize panel', onpointerdown: (e: Event) => dragSheet(e as PointerEvent) }),
    h('header', {}, h('h2', {}, 'Place'), h('button', { class: 'btn plain icon warn', type: 'button', 'aria-label': 'Delete ' + m.label, title: 'Delete', onclick: () => drop(m) }, icon('trash')),
      h('button', { class: 'btn plain icon', type: 'button', 'aria-label': 'Close place', onclick: () => pick('') }, icon('close'))),
    h('div', { class: 'scroll stack' }, line('Name', 'label', { maxlength: 120 }),
      h('label', { class: 'field' }, 'Notes', h('textarea', { maxlength: 2000, value: m.description ?? '', oninput: (e: Event) => set({ description: (e.target as HTMLTextAreaElement).value }, 'note'), onblur: () => store.seal() })),
      line('Date or time', 'date', { maxlength: 40, placeholder: 'Day 1' }),
      h('div', { class: 'field' }, 'Color', swatches(m.color, color => set({ color }))),
      h('div', { class: 'field' }, 'Icon', h('div', { class: 'icons' }, h('button', { type: 'button', 'aria-label': 'No icon', title: 'No icon', 'aria-pressed': String(!m.icon), onclick: () => set({ icon: undefined }) }, icon('close')), ...(Object.keys(ICONS) as IconName[]).map(name => h('button', { type: 'button', 'aria-label': name, title: name, 'aria-pressed': String(m.icon === name), onclick: () => set({ icon: name }) }, icon(name))))),
      line('Text on the pin', 'text', { maxlength: 16, placeholder: '€450K' }),
      line('Link', 'url', { type: 'url', placeholder: 'https://', maxlength: 500 }),
      !!spec.layers?.length && h('label', { class: 'field' }, 'Layer', h('select', { onchange: (e: Event) => set({ layer: (e.target as HTMLSelectElement).value || undefined }) }, h('option', { value: '' }, 'None'), ...spec.layers.map(l => { const o = h('option', { value: l.id }, l.name); o.selected = l.id === m.layer; return o; }))),
      route && h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: route.stops.includes(m.id), style: 'width:20px;height:20px', onchange: () => commit(edit.toggleStop(store.get(), m.id, route.id)) }), 'Stop on the route'),
      h('p', { class: 'hint' }, `Latitude ${m.coordinates[1]}, longitude ${m.coordinates[0]}. Drag the marker to move it.`))];
}
function drop(m: Marker) { if (commit(edit.removeMarkers(store.get(), new Set([m.id])))) { pick(''); toast(m.label + ' deleted', { label: 'Undo', run: () => store.undo() }); } }

/* ---------- search ---------- */
const bundled = document.getElementById('offline-cities');
const local = bundled ? catalog(...(JSON.parse(bundled.textContent!) as Parameters<typeof catalog>)) : samples;
let pack: ReturnType<typeof searchPack> | undefined;
const cities = bundled || !online ? { id: 'cities', search: (q: string) => local(q) as FoundPlace[] } : httpSearch(api + '/v2/places', 'cities');
let asking: AbortController | undefined, hits: FoundPlace[] = [], active = -1, wait: ReturnType<typeof setTimeout> | undefined;
function coordinates(q: string): FoundPlace[] {
  const m = /^\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*[,;\s]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*$/.exec(q); if (!m) return [];
  const [a, b] = [Number(m[1]), Number(m[2])];
  // Map apps copy latitude first, data files write longitude first. Offer both when both are possible.
  return ([[a, b], [b, a]] as const).filter(([lat, lon], i) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (i === 0 || a !== b))
    .map(([lat, lon], i) => ({ id: 'pin:' + i + crypto.randomUUID().slice(0, 8), label: `${lat}, ${lon}`, coordinates: [lon, lat], kind: `Latitude ${lat}, longitude ${lon}` }));
}
async function find() {
  asking?.abort(); const own = asking = new AbortController(), q = get<HTMLInputElement>('q').value.trim();
  if (!q) { showHits([]); return; }
  const direct = coordinates(q); if (direct.length) { showHits(direct); return; }
  try {
    const { places: found, failed } = await createSearch([...(pack ? [{ id: 'pack', search: pack as (q: string) => FoundPlace[] }] : []), cities])(q, { limit: 12, signal: own.signal });
    if (!own.signal.aborted) showHits(found, failed.length && !found.length ? 'City search is unavailable. Paste coordinates or click the map instead.' : 'No city with that name. Try another spelling, paste coordinates, or click the map.', q);
  } catch { /* a newer search replaced this one */ }
}
async function findAddress(q: string) {
  if (!(await consent('addresses', 'Search streets and sights?', 'Your search text goes to Photon, a free OpenStreetMap search run by Komoot. It will see your IP address and, when the map has places, roughly where you are looking. Your saved places and notes stay here.', 'Search'))) return;
  asking?.abort(); const own = asking = new AbortController();
  showHits([], 'Searching…');
  try {
    const { places: found, failed } = await createSearch([addresses])(q, { limit: 10, signal: own.signal });
    if (own.signal.aborted) return;
    showHits(found, failed.length ? 'Street search did not answer. Try again later, or click the map.' : 'Nothing found. Add the city, for example “Rua Augusta, Lisbon”.');
    if (found.length) get('hits').append(h('li', { class: 'hint', style: 'padding:4px 10px 8px' }, addresses.attribution));
    get('q').focus();
  } catch { /* a newer search replaced this one */ }
}
function showHits(list: FoundPlace[], empty = '', more = '') {
  hits = list; active = -1; const ul = get('hits');
  ul.replaceChildren(...list.map((p, i) => h('li', { role: 'option', id: 'hit' + i, 'aria-selected': 'false' }, h('button', { type: 'button', tabindex: -1, onclick: () => choose(i) }, h('b', {}, p.label), h('small', {}, p.kind?.startsWith('Lat') ? p.kind : placeContext(p) + (p.population ? `, ${p.population.toLocaleString('en')} people` : ''))))), ...(!list.length && empty ? [h('li', { class: 'hint', style: 'padding:8px 10px' }, empty)] : []),
    ...(more && online ? [h('li', { class: 'more' }, h('button', { type: 'button', onclick: () => findAddress(more) }, 'Search streets and sights'))] : []));
  ul.hidden = !ul.childElementCount; get('q').setAttribute('aria-expanded', String(!ul.hidden)); get('q').removeAttribute('aria-activedescendant');
}
function choose(i: number) { const p = hits[i]; if (!p) return; clearTimeout(wait); asking?.abort(); get<HTMLInputElement>('q').value = ''; showHits([]); place(p); if (!phone.matches) get('q').focus(); }
get('q').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(find, 170); });
get('q').addEventListener('focus', () => { if (phone.matches && sheetLevel < 2) sheet(2); });
get('q').addEventListener('keydown', e => {
  if (e.key === 'Escape') { showHits([]); return; }
  if (!hits.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
  [...get('hits').children].forEach((li, i) => { li.setAttribute('aria-selected', String(i === active)); if (i === active) li.scrollIntoView({ block: 'nearest' }); });
  get('q').setAttribute('aria-activedescendant', 'hit' + active);
});
get('find').addEventListener('submit', async e => { e.preventDefault(); clearTimeout(wait); if (!hits.length) await find(); choose(Math.max(0, active)); });

/* ---------- linked data ---------- */
let timers: ReturnType<typeof setInterval>[] = [];
function schedule() {
  timers.forEach(clearInterval);
  timers = sources.filter(s => s.minutes > 0).map(s => setInterval(() => { if (!document.hidden) void pull(s, false); }, s.minutes * 60000));
}
async function pull(source: Source, loud: boolean) {
  const own = draftId;
  try {
    const data = parseData(await readPublic(source.url));
    if (own !== draftId || !sources.includes(source)) return;
    source.updated = Date.now();
    if (commit(edit.syncLayer(store.get(), source.layer, data)) && loud) toast('Data updated');
    save(); render();
  } catch (error) { if (loud) toast((error as Error).message || 'That file is not a map this editor can read.'); }
}
function linkSource() {
  const url = h('input', { type: 'url', required: true, placeholder: 'https://example.org/places.csv' }), every = h('select', {}, ...[['0', 'Only when I ask'], ['5', 'Every 5 minutes'], ['60', 'Every hour']].map(([v, t]) => h('option', { value: v }, t)));
  open('Link public data', true, h('form', { class: 'stack', onsubmit: async (e: Event) => {
    e.preventDefault(); const button = (e.target as HTMLElement).querySelector('.main') as HTMLButtonElement; button.disabled = true;
    try {
      const data = parseData(await readPublic(url.value.trim())), id = 's' + crypto.randomUUID().slice(0, 6), name = new URL(url.value).pathname.split('/').pop()?.slice(0, 40) || 'Linked data';
      const next = edit.syncLayer({ ...store.get(), layers: [...(store.get().layers ?? []), { id, name }] }, id, data);
      sources = [...sources, { id, url: url.value.trim(), layer: id, minutes: Number(every.value), updated: Date.now() }];
      if (commit(next)) { map.fit(); schedule(); close(); toast(`Added ${data.markers.length} places`); } else sources.pop();
    } catch (error) { toast((error as Error).message); button.disabled = false; }
  } }, h('p', { class: 'hint' }, 'CSV, GeoJSON or NewMap JSON at a public address. Your browser downloads it directly, so that site sees your IP address.'), h('label', { class: 'field' }, 'Address', url), h('label', { class: 'field' }, 'Refresh', every), h('div', { class: 'row' }, h('button', { class: 'btn main' }, 'Link data'))));
}

/* ---------- dialogs ---------- */
const dialog = get<HTMLDialogElement>('dialog');
let closed: (() => void) | undefined;
function open(title: string, small: boolean, ...body: Node[]) {
  closeMenu(); closed?.(); closed = undefined;
  get('dialog-title').textContent = title; get('dialog-body').replaceChildren(...body); get('dialog-body').scrollTop = 0; dialog.classList.toggle('small', small);
  if (!dialog.open) dialog.showModal();
  get('dialog-title').focus();
}
const close = () => dialog.close();
// The event arrives late. Another dialog may already be open by then.
dialog.addEventListener('close', () => { if (dialog.open) return; closed?.(); closed = undefined; });
dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
get('dialog-close').onclick = close;
function consent(service: string, title: string, text: string, yes: string) {
  if (allowed(service)) return Promise.resolve(true);
  return new Promise<boolean>(resolve => {
    let answer = false;
    open(title, true, h('p', {}, text), h('div', { class: 'row' }, h('button', { class: 'btn main', type: 'button', onclick: () => { answer = true; allow(service); close(); } }, yes), h('button', { class: 'btn', type: 'button', onclick: close }, 'Not now')));
    closed = () => resolve(answer);
  });
}
function gallery() {
  const start = (spec: MapSpec) => { load(spec); close(); if (phone.matches) sheet(1); };
  const cards = templates.map(t => {
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    return { canvas, t, el: h('button', { type: 'button', 'data-template': t.id, onclick: () => { start(draft(t.document)); if (online && t.document.basemap === 'streets') void map.streets(); if (t.id === 'visited') { tab = 'layers'; painting = true; document.body.classList.add('adding'); render(); } } }, canvas, h('b', {}, t.name), h('small', {}, t.hint)) };
  });
  open('Start a map', false, h('div', { class: 'gallery' }, h('button', { type: 'button', 'data-template': 'blank', onclick: () => { start({ version: 1, markers: [] }); if (!phone.matches) get('q').focus(); } }, h('span', { class: 'blank' }, icon('plus')), h('b', {}, 'Blank map'), h('small', {}, 'Search or click to add places')), ...cards.map(c => c.el)), h('p', { class: 'hint' }, 'Street previews use OpenFreeMap and OpenMapTiles, data © OpenStreetMap contributors.'));
  // One preview per frame keeps the dialog responsive on slow phones.
  const next = () => { const c = cards.shift(); if (!c || !dialog.open) return; if (c.canvas.isConnected) renderStill(c.canvas, draft(c.t.document), { width: 320, height: 200, context }); requestAnimationFrame(next); };
  const shown = [...cards]; requestAnimationFrame(next);
  void thumbs().then(photos => shown.forEach(c => { if (photos[c.t.id]) c.canvas.replaceWith(h('img', { src: photos[c.t.id], alt: '', width: 320, height: 200 })); }));
}
function showDrafts() {
  if (saving) save();
  const list = drafts.list();
  open('My maps on this device', true, list.length ? h('ul', { class: 'drafts' }, ...list.map(d => h('li', {}, h('button', { class: 'btn', type: 'button', onclick: () => { load(d.document, d); close(); } }, h('span', { style: 'overflow:hidden;text-overflow:ellipsis' }, d.document.title || 'Untitled map'), h('small', {}, new Date(d.updated).toLocaleDateString())),
    h('button', { class: 'btn plain icon warn', type: 'button', 'aria-label': 'Delete ' + (d.document.title || 'Untitled map'), onclick: () => { drafts.remove(d.id); if (d.id === draftId) draftId = crypto.randomUUID(); showDrafts(); toast('Map deleted', { label: 'Undo', run: () => { drafts.save(d); if (dialog.open) showDrafts(); } }); } }, icon('trash'))))) : h('p', {}, 'Maps you make are saved here automatically.'),
    h('p', { class: 'hint' }, 'They exist only in this browser. Clearing site data removes them, so save a file for anything important.'), h('div', { class: 'row' }, h('button', { class: 'btn main', type: 'button', onclick: gallery }, icon('plus'), 'New map')));
}
const count = (s: MapSpec) => [s.markers.length && s.markers.length + (s.markers.length === 1 ? ' place' : ' places'), s.lines?.length && s.lines.length + ' lines', s.polygons?.length && s.polygons.length + ' areas', s.values && Object.keys(s.values).length + ' countries or regions'].filter(Boolean).join(', ');
function importDialog() {
  const text = h('textarea', { placeholder: 'name,lat,lon\nLisbon,38.72,-9.14', 'aria-label': 'Paste data or a NewMap link', style: 'min-height:110px;width:100%', class: 'text' });
  open('Import', true, h('div', { class: 'row' }, h('button', { class: 'btn main', type: 'button', onclick: () => get('file').click() }, icon('file'), 'Choose a file'), h('span', { class: 'hint' }, 'CSV, GeoJSON or NewMap JSON, up to 2 MB')),
    h('label', { class: 'field' }, 'Or paste data, or a NewMap link', text), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => receive(text.value) }, 'Read it')),
    h('details', {}, h('summary', {}, 'Use my own place list for search'), h('div', { class: 'stack', style: 'padding-top:10px' }, h('p', { class: 'hint' }, 'A search pack is a JSON list, such as the airports file from the releases page. It stays on this device.'), h('input', { type: 'file', accept: '.json', 'aria-label': 'Search pack', onchange: async (e: Event) => { const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return; try { if (file.size > 12000000) throw Error(); pack = searchPack(JSON.parse(await file.text())); toast('Search now includes your list'); } catch { toast('That file is not a search pack.'); } } }), pack && h('button', { class: 'btn', type: 'button', onclick: () => { pack = undefined; importDialog(); } }, 'Stop using my list'))));
}
async function receive(text: string) {
  try {
    const link = /#(?:map|z)=\S+/.exec(text.trim())?.[0];
    const data = link ? await read(link) : parseData(text);
    if (!store.get().markers.length && !store.get().values) { load(data); close(); return; }
    open('Add to this map?', true, h('p', {}, 'Found ' + count(data) + '.'), h('div', { class: 'row' }, h('button', { class: 'btn main', type: 'button', onclick: () => { if (commit(edit.merge(store.get(), data))) { map.fit(); close(); } } }, 'Add to this map'), h('button', { class: 'btn', type: 'button', onclick: () => { load(data); close(); } }, 'Open as a new map')));
  } catch (error) { toast('Could not read that. ' + ((error as Error).message.match(/row \d+|Duplicate CSV column|too large/i) ? (error as Error).message + '.' : 'Use CSV with name, lat and lon columns, GeoJSON or NewMap JSON.'), undefined, 8000); }
}
get<HTMLInputElement>('file').onchange = async e => { const input = e.target as HTMLInputElement, file = input.files?.[0]; input.value = ''; if (file) await take(file); };
const take = async (file: File) => { if (file.size > 2000000) toast('That file is larger than 2 MB.'); else await receive(await file.text()); };
addEventListener('dragover', (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e: DragEvent) => { const file = e.dataTransfer?.files[0]; if (file) { e.preventDefault(); if (!viewing) void take(file); } });

const file = () => (store.get().title || 'map').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'map';
const saveFile = () => download(file() + '.json', JSON.stringify(store.get(), null, 2));
const page = () => location.origin + location.pathname;
async function links() {
  const { url } = await shareLink(store.get(), page());
  const safe = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return url ? { url, iframe: `<iframe src="${safe(url)}" title="${safe(store.get().title ?? 'Map')}" width="100%" height="480" style="border:0" loading="lazy" allowfullscreen></iframe>` } : undefined;
}
const row = (text: string, label: string, done: string, main = false) => h('div', { class: 'copy' }, h('code', {}, text.length > 420 ? text.slice(0, 260) + ' … ' + text.slice(-90) : text), h('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', onclick: () => copy(text, done) }, label));
const nothing = () => { const s = store.get(); if (s.markers.length || s.values || s.lines || s.polygons) return false; toast('Add a place first'); return true; };
async function share() {
  if (nothing()) return;
  const out = online ? await links() : undefined;
  open('Share this map', true,
    ...(out ? [h('p', { class: 'hint' }, 'The link contains the map itself. Anyone who has it can read every place and note, and it cannot be taken back.'), row(out.url, 'Copy link', 'Link copied', true), h('h3', {}, 'Put it on a website'), row(out.iframe, 'Copy code', 'Code copied')]
      : [h('p', {}, online ? 'This map is too large for a link. Save it as a file and put it on your own site.' : 'Links need a web address. Save a file and open it in any NewMap Studio.')]),
    h('h3', {}, 'Keep a file'), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: saveFile }, icon('save'), 'NewMap file'), h('button', { class: 'btn', type: 'button', onclick: () => download(file() + '.geojson', JSON.stringify(toGeoJSON(store.get()), null, 2), 'application/geo+json') }, 'GeoJSON'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { map.world(); requestAnimationFrame(async () => { download(file() + '.png', await map.image()); }); } }, icon('image'), 'Image')));
}
function connect() {
  const out = integrations(store.get().markers.length || store.get().values ? store.get() : draft(templates[0].document), online ? page() : 'https://newmap.online/studio.html', online ? location.origin + api : 'http://127.0.0.1:48591');
  let now = 'JavaScript'; const tabs = h('div', { class: 'tabs', role: 'tablist', style: 'padding:0;overflow-x:auto' }), panel = h('div', { class: 'stack', role: 'tabpanel' });
  const draw = () => {
    tabs.replaceChildren(...out.map(x => h('button', { type: 'button', role: 'tab', 'aria-selected': String(x.name === now), onclick: () => { now = x.name; draw(); } }, x.name)));
    const x = out.find(v => v.name === now)!;
    panel.replaceChildren(h('p', {}, x.text), ...x.code.flatMap(c => [h('pre', { tabindex: 0 }, c), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => copy(c, 'Code copied') }, 'Copy code'))]), ...(x.link ? [h('a', { href: x.link[1], target: '_blank', rel: 'noopener' }, x.link[0])] : []));
  };
  draw(); open('Integrate', false, tabs, panel);
}

/* ---------- menu, keys, sheet ---------- */
const menu = get('menu'), menuButton = get('menu-button');
function closeMenu(focus = false) { if (menu.hidden) return; menu.hidden = true; menuButton.setAttribute('aria-expanded', 'false'); if (focus) menuButton.focus(); }
menuButton.onclick = () => { menu.hidden = !menu.hidden; menuButton.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button')!.focus(); };
document.addEventListener('pointerdown', e => { const t = e.target as Node; if (!menu.contains(t) && !menuButton.contains(t)) closeMenu(); if (!get('panel').contains(t)) showHits([]); }, true);
menu.addEventListener('focusout', e => { const to = (e as FocusEvent).relatedTarget as Node | null; if (to && !menu.contains(to) && to !== menuButton) closeMenu(); });
menu.addEventListener('click', e => { const what = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do; closeMenu(); ({ gallery, drafts: showDrafts, open: importDialog, save: () => { if (!nothing()) saveFile(); }, connect } as Record<string, () => void>)[what ?? '']?.(); });
document.addEventListener('keydown', e => {
  if (viewing || dialog.open) return;
  const field = (e.target as HTMLElement).matches?.('input,textarea,select');
  if (e.key === 'Escape') { if (!menu.hidden) closeMenu(true); else if (adding || painting) { setAdding(false); painting = false; document.body.classList.remove('adding'); render(); } else if (selected && !field) pick(''); return; }
  if ((e.ctrlKey || e.metaKey) && !field) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); step(e.shiftKey ? store.redo : store.undo); } else if (k === 'y') { e.preventDefault(); step(store.redo); } else if (k === 's') { e.preventDefault(); if (!nothing()) saveFile(); }
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !field && selected) { e.preventDefault(); drop(byId(selected)!); }
});
/** Undo and redo also bring street detail back when they tick its box again. */
function step(run: () => void) { const was = store.get().basemap; run(); if (store.get().basemap === 'streets' && was !== 'streets') void map.streets(); }
get('undo').onclick = () => step(store.undo); get('redo').onclick = () => step(store.redo);
get('share').onclick = share; get('connect').onclick = connect; get('add').onclick = () => setAdding(!adding);
get('title').addEventListener('input', e => commit(edit.update(store.get(), { title: (e.target as HTMLInputElement).value || undefined }), 'title')); get('title').addEventListener('blur', () => store.seal());
document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => { b.onclick = () => { tab = b.dataset.tab!; render(); get('body').scrollTop = 0; if (phone.matches && !sheetLevel) sheet(1); }; });
get('play').onclick = () => { if (get('play').getAttribute('aria-label') === 'Pause journey') map.pause(); else { if (phone.matches) sheet(0); map.play(); } };
get('seek').addEventListener('input', e => map.seek(Number((e.target as HTMLInputElement).value) / 1000));
let sheetLevel = 1;
const heights = () => [132, Math.round(innerHeight * .46), Math.round(innerHeight * .86)], sheetSize = () => heights()[sheetLevel];
function sheet(level: number) { sheetLevel = level; document.documentElement.style.setProperty('--sheet', sheetSize() + 'px'); if (map) { inset(); if (level < 2 && !selected) map.fit(); } }
function dragSheet(e: PointerEvent) {
  const grab = e.currentTarget as HTMLElement, from = sheetSize(), y = e.clientY; let size = from;
  grab.setPointerCapture(e.pointerId); document.body.classList.add('sheet-drag');
  const move = (ev: PointerEvent) => { size = Math.max(90, Math.min(innerHeight * .9, from + y - ev.clientY)); document.documentElement.style.setProperty('--sheet', size + 'px'); };
  const end = () => {
    grab.removeEventListener('pointermove', move); grab.removeEventListener('pointerup', end); grab.removeEventListener('pointercancel', end); document.body.classList.remove('sheet-drag');
    const near = heights().map((v, i) => [Math.abs(v - size), i]).sort((a, b) => a[0] - b[0])[0][1];
    sheet(Math.abs(size - from) < 6 ? (sheetLevel + 1) % 3 : near);
  };
  grab.addEventListener('pointermove', move); grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
}
get('panel').querySelector('.grab')!.addEventListener('pointerdown', e => dragSheet(e as PointerEvent));
document.querySelector('#panel .grab')!.addEventListener('keydown', e => { if (['Enter', ' '].includes((e as KeyboardEvent).key)) { e.preventDefault(); sheet((sheetLevel + 1) % 3); } });
addEventListener('resize', () => { document.documentElement.style.setProperty('--sheet', sheetSize() + 'px'); inset(); });

/* ---------- opening ---------- */
async function read(hash: string): Promise<MapSpec> { return hash.startsWith('#z=') ? unpackLink(hash) : decode(hash); }
function view(spec: MapSpec, failure = '') {
  viewing = true; document.documentElement.classList.add('view');
  const caption = get('caption');
  caption.replaceChildren(...(failure ? [h('b', {}, 'This map cannot be opened'), h('p', {}, failure)] : [spec.title && h('b', {}, spec.title), spec.description && h('p', {}, spec.description)].filter(x => !!x)),
    ...(framed ? [] : [h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', type: 'button', id: 'edit-copy', onclick: () => { viewing = false; document.documentElement.classList.remove('view'); history.replaceState(null, '', location.pathname); map.destroy(); caption.hidden = true; mountMap(); if (failure) gallery(); else load(spec); } }, failure ? 'Start a new map' : 'Edit a copy'))]));
  caption.hidden = !caption.childElementCount;
  if (spec.title) document.title = spec.title + ' · NewMap';
  store.reset(spec);
  if (map) map.destroy();
  mountMap(); journey(); map.setPadding({ top: caption.hidden ? 0 : caption.offsetHeight, bottom: get('journey').hidden ? 0 : 50 });
  if (spec.view) map.setView(spec.view); else map.fit(false);
}
let opening = 0;
async function start() {
  const turn = ++opening, hash = location.hash;
  document.documentElement.style.setProperty('--sheet', sheetSize() + 'px');
  if (hash.startsWith('#src=')) {
    let url: URL;
    try { url = new URL(decodeURIComponent(hash.slice(5))); if (url.protocol !== 'https:' || url.username || url.password) throw Error(); } catch { view({ version: 1, markers: [] }, 'The link does not point to a public https file.'); return; }
    view({ version: 1, markers: [] });
    if (!(await consent('source:' + url.origin, 'Load this map?', `The map is a file on ${url.hostname}. That site will see your IP address.`, 'Load map')) || turn !== opening) return;
    const refresh = async (first: boolean) => { try { const spec = parseData(await readPublic(url.href)); if (turn !== opening) return; if (first) view(spec); else if (viewing) { store.reset(spec); } } catch (error) { if (first && turn === opening) view({ version: 1, markers: [] }, (error as Error).message); } };
    await refresh(true);
    const timer = setInterval(() => { if (turn !== opening || !viewing) clearInterval(timer); else if (!document.hidden) void refresh(false); }, 300000);
    return;
  }
  if (hash.length > 1) {
    try { const spec = await read(hash); if (turn === opening) view(spec); }
    catch { if (turn === opening) view({ version: 1, markers: [] }, 'The link is incomplete or damaged. Ask for it again.'); }
    return;
  }
  if (map) map.destroy(); viewing = false; document.documentElement.classList.remove('view'); get('caption').hidden = true;
  const last = drafts.last(), first = draft(templates[0].document);
  store.reset(last?.document ?? edit.open(first)); mountMap();
  if (framed) { view(first); return; }
  if (last) load(last.document, last); else { load(first); if (location.search !== '?start') gallery(); }
  get('saved').textContent = last ? 'Saved on this device' : '';
}
addEventListener('hashchange', start);
phone.addEventListener('change', () => { inset(); map.fit(false); });
void start();
