import type { MapSpec, Marker, Route, RouteMode } from '../spec';
/** Pure document edits. Every function returns a new document, which keeps undo simple. */
const bare = ({ path: _p, km: _k, minutes: _m, attribution: _a, ...route }: Route): Route => route;
const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== '')) as T;
const routes = (spec: MapSpec, list: Route[]): MapSpec => {
  const { routes: _r, flight: _f, ...rest } = spec;
  // Readers before 1.1 only know the flight flag. Set it when it describes the same journey.
  const first = list[0], same = list.length === 1 && first.mode === 'flight' && first.stops.join('\n') === spec.markers.map(m => m.id).join('\n');
  return { ...rest, ...(list.length ? { routes: list } : {}), ...(same && spec.markers.length > 1 ? { flight: true } : {}) };
};
const refresh = (spec: MapSpec) => routes(spec, spec.routes ?? []);

/** Turn the classic flight flag into an editable route. */
export const open = (spec: MapSpec): MapSpec => spec.routes || !spec.flight ? spec
  : { ...spec, routes: [{ id: 'route', mode: 'flight', stops: spec.markers.map(m => m.id) }] };
export const update = (spec: MapSpec, patch: Partial<MapSpec>): MapSpec => clean({ ...spec, ...patch });

export function addMarker(spec: MapSpec, marker: Marker, route?: string): MapSpec {
  const markers = [...spec.markers, clean(marker)];
  return routes({ ...spec, markers }, (spec.routes ?? []).map(r => r.id === route ? { ...bare(r), stops: [...r.stops, marker.id] } : r));
}
export function editMarker(spec: MapSpec, id: string, patch: Partial<Marker>): MapSpec {
  const moved = !!patch.coordinates;
  const next = { ...spec, markers: spec.markers.map(m => m.id === id ? clean({ ...m, ...patch }) : m) };
  // Saved road geometry no longer fits a stop that moved.
  return moved ? routes(next, (spec.routes ?? []).map(r => r.stops.includes(id) && r.path ? bare(r) : r)) : next;
}
export function removeMarkers(spec: MapSpec, ids: Set<string>): MapSpec {
  const list = (spec.routes ?? []).map(r => r.stops.some(s => ids.has(s)) ? { ...bare(r), stops: r.stops.filter(s => !ids.has(s)) } : r).filter(r => r.stops.length);
  return routes({ ...spec, markers: spec.markers.filter(m => !ids.has(m.id)) }, list);
}
/** Move a place in the list. A route that visits each stop once follows the list. */
export function moveMarker(spec: MapSpec, id: string, to: number): MapSpec {
  const from = spec.markers.findIndex(m => m.id === id);
  if (from < 0 || from === to) return spec;
  const markers = [...spec.markers], [item] = markers.splice(from, 1);
  markers.splice(to, 0, item);
  const order = new Map(markers.map((m, i) => [m.id, i]));
  return routes({ ...spec, markers }, (spec.routes ?? []).map(r => {
    if (new Set(r.stops).size !== r.stops.length) return r;
    const stops = [...r.stops].sort((a, b) => order.get(a)! - order.get(b)!);
    return stops.every((s, i) => s === r.stops[i]) ? r : { ...bare(r), stops };
  }));
}
/** Choose how places are joined, or null to show them on their own. */
export function setMode(spec: MapSpec, mode: RouteMode | null, id = 'route'): MapSpec {
  const list = spec.routes ?? [], now = list.find(r => r.id === id);
  if (!mode) return routes(spec, list.filter(r => r.id !== id));
  if (now) return routes(spec, list.map(r => r === now ? clean({ ...bare(r), mode, icon: r.icon?.startsWith('data:') ? r.icon : undefined }) : r));
  return routes(spec, [...list, { id, mode, stops: spec.markers.map(m => m.id) }]);
}
export function toggleStop(spec: MapSpec, id: string, route: string): MapSpec {
  const order = new Map(spec.markers.map((m, i) => [m.id, i]));
  return routes(spec, (spec.routes ?? []).map(r => r.id !== route ? r : {
    ...bare(r), stops: r.stops.includes(id) ? r.stops.filter(s => s !== id) : [...r.stops, id].sort((a, b) => order.get(a)! - order.get(b)!),
  }).filter(r => r.stops.length));
}
export const editRoute = (spec: MapSpec, id: string, patch: Partial<Route>) => routes(spec, (spec.routes ?? []).map(r => r.id === id ? clean({ ...r, ...patch }) : r));

export function editLayer(spec: MapSpec, id: string, patch: { name?: string; visible?: boolean }): MapSpec {
  return { ...spec, layers: spec.layers?.map(l => l.id === id ? { id: l.id, name: patch.name ?? l.name, ...((patch.visible ?? l.visible) === false ? { visible: false } : {}) } : l) };
}
export function removeLayer(spec: MapSpec, id: string): MapSpec {
  const next = { ...spec, layers: spec.layers?.filter(l => l.id !== id), markers: spec.markers.map(m => m.layer === id ? clean({ ...m, layer: undefined }) : m) };
  if (!next.layers?.length) delete next.layers;
  return next;
}
/** Add another document, giving clashing ids a new name. */
export function merge(spec: MapSpec, add: MapSpec, layer?: string): MapSpec {
  const taken = new Set(spec.markers.map(m => m.id)), names = new Map<string, string>();
  const markers = add.markers.map(m => {
    let id = m.id;
    for (let i = 2; taken.has(id); i++) id = m.id.slice(0, 58) + '-' + i;
    taken.add(id); names.set(m.id, id);
    return layer ? { ...m, id, layer } : { ...m, id };
  });
  const used = new Set((spec.routes ?? []).map(r => r.id));
  const more = (open(add).routes ?? []).map(r => {
    let id = r.id;
    for (let i = 2; used.has(id); i++) id = r.id.slice(0, 58) + '-' + i;
    used.add(id);
    return { ...r, id, stops: r.stops.map(s => names.get(s)!) };
  });
  const layers = [...(spec.layers ?? []), ...(layer ? [] : add.layers ?? []).filter(l => !spec.layers?.some(x => x.id === l.id))];
  return refresh(clean({
    ...spec, markers: [...spec.markers, ...markers], routes: [...(spec.routes ?? []), ...more], layers: layers.length ? layers : undefined,
    lines: spec.lines || add.lines ? [...(spec.lines ?? []), ...(add.lines ?? [])] : undefined,
    polygons: spec.polygons || add.polygons ? [...(spec.polygons ?? []), ...(add.polygons ?? [])] : undefined,
    values: add.values ? { ...spec.values, ...add.values } : spec.values,
  }));
}
/** Replace everything a linked file supplied, keeping stable ids where the file has them. */
export function syncLayer(spec: MapSpec, layer: string, data: MapSpec): MapSpec {
  const old = new Set(spec.markers.filter(m => m.layer === layer).map(m => m.id));
  const incoming = data.markers.map(m => ({ ...m, id: (layer + ':' + m.id).slice(0, 64), layer }));
  const keep = new Set(incoming.map(m => m.id));
  const base = removeMarkers(spec, new Set([...old].filter(id => !keep.has(id))));
  const rest = base.markers.filter(m => m.layer !== layer);
  return refresh({ ...base, markers: [...rest, ...incoming], ...(data.values ? { values: data.values } : {}) });
}
export function toggleCountry(spec: MapSpec, code: string): MapSpec {
  const values = { ...spec.values };
  if (Object.hasOwn(values, code)) delete values[code]; else values[code] = 1;
  const next = { ...spec, values };
  if (!Object.keys(values).length) delete (next as MapSpec).values;
  return next;
}
