import type { MapSpec, Marker } from '../spec';
import { heatWeights } from '../map/cluster';
import { numbered, routePath, routesOf, visibleMarkers } from '../map/overview';
import { HEAT, inkOn, type MapPalette } from '../map/palette';
import { unwrap } from '../map/streets';

export interface PinFace { key: string; marker: Pick<Marker, 'text' | 'icon' | 'color'>; number?: number; active: boolean }
export interface StreetSceneOptions {
  palette: MapPalette; selected?: string;
  /** Font stack of the style for names. OpenFreeMap has Noto Sans. */
  font?: string;
  /** Name of a picture for each pin. Without it pins are plain circles with text. */
  pictures?: boolean;
  /** What moves along the route. picture names an image that the host adds. A plane turns with the bearing. */
  traveler?: { point: [number, number]; done: [number, number][]; picture?: string; bearing?: number };
}
export interface StreetSceneSource {
  id: string; data: GeoJSON.FeatureCollection; cluster?: boolean; clusterRadius?: number; clusterMaxZoom?: number;
  layers: { id: string; type: 'circle' | 'symbol' | 'line' | 'fill' | 'heatmap'; filter?: unknown[]; layout?: Record<string, unknown>; paint?: Record<string, unknown>; minzoom?: number }[];
}
export interface StreetScene { sources: StreetSceneSource[]; pins: PinFace[] }
const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

/** A map document as plain MapLibre sources and layers, for engines that take them as data, such as MapLibre React Native. */
export function streetScene(spec: MapSpec, options: StreetSceneOptions): StreetScene {
  const { palette: p, selected = '', font = 'Noto Sans Bold', pictures } = options, accent = spec.accent;
  const markers = visibleMarkers(spec), order = numbered(spec), sources: StreetSceneSource[] = [], pins = new Map<string, PinFace>();
  const names = { 'text-font': [font], 'text-size': 12 }, halo = { 'text-color': p.labelText, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.8 };

  if (spec.polygons?.length) sources.push({
    id: 'nm-areas', data: collection(spec.polygons.map(coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates } }))),
    layers: [{ id: 'nm-area', type: 'fill', paint: { 'fill-color': accent ?? p.routeLine, 'fill-opacity': .28 } }, { id: 'nm-area-edge', type: 'line', paint: { 'line-color': accent ?? p.routeLine, 'line-width': 1.5 } }],
  });
  const lines = [
    ...(spec.lines ?? []).map(path => ({ path, color: accent ?? p.routeLine, dashed: false, width: 4 })),
    ...routesOf(spec).map(r => { const { path, schematic } = routePath(r, spec); return { path, color: r.color ?? accent ?? p.routeLine, dashed: schematic, width: 4 }; }),
    ...(options.traveler ? [{ path: options.traveler.done, color: p.arcEnd, dashed: false, width: 5 }] : []),
  ].filter(l => l.path.length > 1);
  if (lines.length) {
    const round = { 'line-cap': 'round', 'line-join': 'round' };
    sources.push({
      id: 'nm-lines', data: collection(lines.map(({ path, ...properties }) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: unwrap(path) } }))),
      layers: [
        { id: 'nm-line-glow', type: 'line', layout: round, paint: { 'line-color': p.routeGlow, 'line-width': 8 } },
        { id: 'nm-line-dashed', type: 'line', filter: ['get', 'dashed'], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-dasharray': [.2, 2.2] } },
        { id: 'nm-line', type: 'line', filter: ['!', ['get', 'dashed']], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } },
      ],
    });
  }
  const hot = spec.style === 'heat' && markers.length > 0;
  if (hot) {
    const weights = heatWeights(markers), each = Math.min(1, Math.sqrt(40 / markers.length)), colors = p.heat ?? HEAT;
    sources.push({
      id: 'nm-heat', data: collection(markers.map((m, i) => ({ type: 'Feature', properties: { weight: weights[i] }, geometry: { type: 'Point', coordinates: m.coordinates } }))),
      layers: [{ id: 'nm-heat', type: 'heatmap', paint: {
        'heatmap-weight': ['get', 'weight'], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 5, .7 * each, 12, 1.6 * each, 15, 2],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 5, 18, 12, 38, 16, 70], 'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 13, .8, 17, .4],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', ...colors.flatMap((c, i) => [.12 + .88 * i / Math.max(1, colors.length - 1), c])],
      } }],
    });
  }
  const shown = hot && markers.length > 12 ? markers.filter(m => m.text || m.id === selected) : markers;
  const feature = (m: Marker): GeoJSON.Feature => {
    const active = m.id === selected, number = m.icon || m.text ? undefined : order.get(m.id), color = m.color ?? accent ?? p.pinCity;
    const face = { marker: { text: m.text, icon: m.icon, color: m.color ?? accent }, number, active }, key = 'nm-pin-' + JSON.stringify([m.text, m.icon, color, number, active]);
    // Every new face is a picture to draw. Past this limit pins stay plain.
    const full = pins.size >= 400 && !pins.has(key), pin = full ? 'nm-pin-plain' : key;
    if (pictures) pins.set(pin, full ? { key: pin, marker: { color: accent }, active: false } : { key, ...face });
    return { type: 'Feature', id: m.id, properties: { id: m.id, label: m.label, pin, color, text: m.text ?? (number ? String(number) : ''), ink: inkOn(color), rank: active ? 0 : order.get(m.id) ?? 1000 }, geometry: { type: 'Point', coordinates: m.coordinates } };
  };
  const loose = shown.filter(m => m.id === selected || order.has(m.id)), crowd = shown.filter(m => !loose.includes(m));
  const group = spec.cluster !== false && shown.length > (spec.clusterFrom ?? 60);
  for (const [id, list, cluster] of [['nm-places', crowd, group], ['nm-stops', loose, false]] as const) {
    if (!list.length) continue;
    const single = cluster ? ['!', ['has', 'point_count']] : undefined;
    sources.push({
      id, data: collection(list.map(feature)), ...(cluster ? { cluster: true, clusterRadius: list.some(m => m.text) ? 56 : 44, clusterMaxZoom: 15 } : {}),
      layers: [
        ...(cluster && !hot ? [
          { id: id + '-group', type: 'circle' as const, filter: ['has', 'point_count'], paint: { 'circle-color': p.pinCity, 'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 50, 22], 'circle-stroke-width': 4, 'circle-stroke-color': p.pinCity, 'circle-stroke-opacity': .3 } },
          { id: id + '-count', type: 'symbol' as const, filter: ['has', 'point_count'], layout: { ...names, 'text-field': ['to-string', ['get', 'point_count']], 'text-allow-overlap': true }, paint: { 'text-color': inkOn(p.pinCity) } },
        ] : []),
        ...(pictures ? [{ id: id + '-pin', type: 'symbol' as const, filter: single, layout: { 'icon-image': ['get', 'pin'], 'icon-allow-overlap': true, 'symbol-sort-key': ['-', 0, ['get', 'rank']] } }]
          : [{ id: id + '-pin', type: 'circle' as const, filter: single, paint: { 'circle-color': ['get', 'color'], 'circle-radius': ['case', ['==', ['get', 'text'], ''], 7, 12], 'circle-stroke-width': 2, 'circle-stroke-color': p.pinStroke } },
            { id: id + '-text', type: 'symbol' as const, filter: single, layout: { ...names, 'text-field': ['get', 'text'], 'text-allow-overlap': true }, paint: { 'text-color': ['get', 'ink'] } }]),
        ...(spec.labels === false ? [] : [{ id: id + '-name', type: 'symbol' as const, filter: single, minzoom: id === 'nm-stops' ? 0 : 9, layout: { ...names, 'text-field': ['get', 'label'], 'text-anchor': 'top', 'text-offset': [0, 1.35], 'text-max-width': 9, 'text-optional': true, 'symbol-sort-key': ['get', 'rank'] }, paint: halo }]),
      ],
    });
  }
  if (options.traveler) sources.push({
    id: 'nm-traveler', data: collection([{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: options.traveler.point } }]),
    layers: [options.traveler.picture ? { id: 'nm-traveler', type: 'symbol', layout: { 'icon-image': options.traveler.picture, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotate': options.traveler.bearing ?? 0, 'icon-rotation-alignment': 'map' } }
      : { id: 'nm-traveler', type: 'circle', paint: { 'circle-radius': 10, 'circle-color': p.arcEnd, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } }],
  });
  return { sources, pins: [...pins.values()] };
}
