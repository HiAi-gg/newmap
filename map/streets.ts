import type * as MapLibreNS from 'maplibre-gl';
import { heatWeights, screenClusters } from './cluster';
import { ICONS, TRAVEL, type IconName, type TravelIcon } from './icons';
import { captionSides, stopLabelOffsets } from './labels';
import { HEAT, inkOn, palette as defaultPalette, type MapPalette, type MapThemeMode } from './palette';
import { TileHealth } from './viewport';

export interface StreetMarker {
  id: string; lat: number; lng: number; label: string;
  order?: number;
  kind?: 'city' | 'stop' | 'place' | 'saved';
  selected?: boolean;
  color?: string; icon?: IconName;
  /** Short text inside the pin instead of a number or icon, for example a price. */
  text?: string;
  /** Permanent text next to the marker. */
  caption?: string;
}
export interface StreetHeatPoint { lng: number; lat: number; weight?: number }
/** West, south, east, north in degrees. West is larger than east when the area crosses the date line. */
export type MapBounds = [west: number, south: number, east: number, north: number];
export interface StreetLine { id: string; path: [number, number][]; color?: string; width?: number; dashed?: boolean }
export interface StreetArea { id: string; rings: [number, number][][]; color?: string; opacity?: number }
export interface StreetSource {
  /** Host supplied MapLibre GL JS 5 or 6 module. */
  load: () => Promise<unknown>;
  /** Style JSON address for each theme. Pick a provider whose terms you accept. */
  style: (mode: MapThemeMode) => string;
  attribution: string;
  palette?: (mode: MapThemeMode) => MapPalette;
  /** Recolour the loaded style. Receives the MapLibre map. */
  decorate?: (map: any, mode: MapThemeMode, palette: MapPalette) => void;
  /** Prefix for CSS classes, sources and layers. Default nm. */
  prefix?: string;
  font?: string;
}
export interface StreetMapOptions extends StreetSource {
  container: HTMLElement;
  center: [number, number]; zoom: number; pitch?: number;
  theme: MapThemeMode;
  markers: StreetMarker[];
  routeCoordinates?: [number, number][];
  /** Merge crowded markers into counted badges instead of hiding them. */
  cluster?: boolean;
  /** How many markers count as crowded. Default 80. */
  clusterFrom?: number;
  draggable?: boolean;
  /** Leave one finger to the page behind the map and show this text as the hint. */
  twoFingers?: string;
  controls?: boolean;
  /** Set false only when the host shows the provider credit itself. */
  credit?: boolean;
  onSelectMarker?: (id: string) => void;
  onMoveMarker?: (id: string, lng: number, lat: number) => void;
  onClick?: (lng: number, lat: number) => void;
  onZoomChange?: (zoom: number, center: [number, number]) => void;
  onError?: () => void;
  onReady?: () => void;
}
export interface StreetMapHandle {
  setTheme(theme: MapThemeMode): void;
  setMarkers(markers: StreetMarker[]): void;
  /** One emphasised road route. */
  setRoute(coordinates: [number, number][] | null): void;
  setLines(lines: StreetLine[]): void;
  setAreas(areas: StreetArea[]): void;
  /** Density or value of many places. null removes it. */
  setHeat(points: StreetHeatPoint[] | null): void;
  /** The area in view. */
  getBounds(): MapBounds;
  setTraveler(point: [number, number] | null, color?: string, look?: { icon: TravelIcon; bearing: number; picture?: string; ink?: string }): void;
  /** Merge crowded places or show each one. */
  setCluster(on: boolean, from?: number): void;
  flyTo(lng: number, lat: number, zoom?: number): void;
  jumpTo(lng: number, lat: number, zoom?: number): void;
  zoomBy(delta: number): void;
  setPitch(pitch: number): void;
  fitMarkers(markers: { lng: number; lat: number }[], animate?: boolean, padding?: Padding): void;
  resize(): void;
  dispose(): void;
}
export type Padding = number | { top: number; right: number; bottom: number; left: number };

/** OpenFreeMap needs no key or account. Tile requests reveal the viewed area and IP to that host. */
export const openFreeMap = (load: () => Promise<unknown>, extra: Partial<StreetSource> = {}): StreetSource => ({
  load,
  style: mode => 'https://tiles.openfreemap.org/styles/' + (mode === 'dark' ? 'dark' : 'positron'),
  attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
  decorate: tintOpenMapTiles,
  ...extra,
});

export async function createStreetMap(opts: StreetMapOptions): Promise<StreetMapHandle | null> {
  if (typeof window === 'undefined') return null;
  let gl: typeof MapLibreNS;
  try { gl = await opts.load() as typeof MapLibreNS; } catch { opts.onError?.(); return null; }

  const prefix = opts.prefix ?? 'nm', paint = opts.palette ?? defaultPalette;
  const reduced = (ms: number) => matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
  let theme = opts.theme, markers = opts.markers, lines: StreetLine[] = [], areas: StreetArea[] = [];
  let road = opts.routeCoordinates ?? null, heat: StreetHeatPoint[] | null = null;
  let styleReady = false, stopped = false, disposed = false;
  let map: MapLibreNS.Map;
  try {
    map = new gl.Map({
      container: opts.container, style: opts.style(theme), center: opts.center, zoom: opts.zoom,
      pitch: opts.pitch ?? 42, bearing: opts.pitch === 0 ? 0 : -12, attributionControl: opts.credit === false ? false : { compact: true },
      ...(opts.twoFingers ? { cooperativeGestures: true, locale: { 'CooperativeGesturesHandler.MobileHelpText': opts.twoFingers } } : {}),
    });
  } catch { opts.onError?.(); return null; }
  if (opts.controls !== false) map.addControl(new gl.NavigationControl({ visualizePitch: true }), 'top-right');

  const health = new TileHealth();
  function fail() {
    if (disposed || stopped) return;
    stopped = true; clearTimeout(startup); opts.onError?.();
  }
  let startup = setTimeout(fail, 12000);
  map.on('webglcontextlost', fail);
  map.once('load', () => {
    if (disposed || stopped) return;
    clearTimeout(startup); opts.onReady?.();
  });

  const collection = (features: object[]) => ({ type: 'FeatureCollection' as const, features }) as never;
  function put(id: string, data: never) {
    const source = map.getSource(id) as MapLibreNS.GeoJSONSource | undefined;
    if (source) source.setData(data); else map.addSource(id, { type: 'geojson', data });
  }
  const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
  function paintShapes() {
    if (!styleReady || disposed) return;
    const p = paint(theme);
    try {
      put(prefix + '-areas', collection(areas.map(a => ({ type: 'Feature', properties: { color: a.color ?? p.routeLine, opacity: a.opacity ?? .28 }, geometry: { type: 'Polygon', coordinates: a.rings } }))));
      put(prefix + '-lines', collection(lines.filter(l => l.path.length > 1).map(l => ({ type: 'Feature', properties: { color: l.color ?? p.routeLine, width: l.width ?? 4, dashed: !!l.dashed }, geometry: { type: 'LineString', coordinates: unwrap(l.path) } }))));
      put(prefix + '-walking-route', collection(road && road.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: road } }] : []));
      const above = map.getStyle().layers.find(l => l.type === 'symbol')?.id;
      if (heat?.length || map.getSource(prefix + '-heat')) {
        const weigh = heatWeights(heat ?? []);
        put(prefix + '-heat', collection((heat ?? []).map((h, i) => ({ type: 'Feature', properties: { weight: weigh[i] }, geometry: { type: 'Point', coordinates: [h.lng, h.lat] } }))));
        // Many places add up to a solid patch, so each one counts less.
        const each = Math.min(1, Math.sqrt(40 / Math.max(1, heat?.length ?? 1)));
        const intensity = ['interpolate', ['linear'], ['zoom'], 5, .7 * each, 12, 1.6 * each, 15, 2] as never;
        if (map.getLayer(prefix + '-heat')) map.setPaintProperty(prefix + '-heat', 'heatmap-intensity', intensity);
        else {
          const colors = p.heat ?? HEAT;
          map.addLayer({ id: prefix + '-heat', type: 'heatmap', source: prefix + '-heat', paint: {
            'heatmap-weight': ['get', 'weight'], 'heatmap-intensity': intensity,
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 5, 18, 12, 38, 16, 70],
            'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 13, .8, 17, .4],
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', ...colors.flatMap((c, i) => [.12 + .88 * i / Math.max(1, colors.length - 1), c])] as never,
          } }, above);
        }
      }
      if (!map.getLayer(prefix + '-area-fill')) {
        map.addLayer({ id: prefix + '-area-fill', type: 'fill', source: prefix + '-areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } }, above);
        map.addLayer({ id: prefix + '-area-line', type: 'line', source: prefix + '-areas', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 } }, above);
        map.addLayer({ id: prefix + '-line-case', type: 'line', source: prefix + '-lines', layout: round, paint: { 'line-color': p.routeGlow, 'line-width': ['+', ['get', 'width'], 4] } });
        map.addLayer({ id: prefix + '-line', type: 'line', source: prefix + '-lines', layout: round, filter: ['!', ['get', 'dashed']], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } });
        map.addLayer({ id: prefix + '-line-dashed', type: 'line', source: prefix + '-lines', layout: round, filter: ['get', 'dashed'], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [.4, 2] } });
        map.addLayer({ id: prefix + '-walking-route-glow', type: 'line', source: prefix + '-walking-route', layout: round, paint: { 'line-color': p.routeGlow, 'line-width': 9, 'line-blur': 3 } });
        map.addLayer({ id: prefix + '-walking-route-line', type: 'line', source: prefix + '-walking-route', layout: round, paint: { 'line-color': p.routeLine, 'line-width': 4 } });
      }
    } catch { /* A style swap is running. style.load paints again. */ }
  }

  const attached: MapLibreNS.Marker[] = [];
  const stops: { item: StreetMarker; button: HTMLButtonElement; line: HTMLSpanElement }[] = [];
  let traveler: MapLibreNS.Marker | undefined, travelKind: string | undefined, dragging = false;

  function positionStops() {
    if (disposed || stops.length < 2) return;
    const offsets = stopLabelOffsets(stops.map(({ item }) => map.project([item.lng, item.lat])), opts.container.clientWidth, opts.container.clientHeight);
    for (const [i, { button, line }] of stops.entries()) {
      // MapLibre owns transform. translate moves only the button and leaves its leader at the true position.
      const { x, y } = offsets[i], distance = Math.hypot(x, y);
      moved.set(stops[i].item.id, offsets[i]);
      button.style.translate = distance ? x + 'px ' + y + 'px' : '';
      line.hidden = !distance;
      if (distance) {
        line.style.width = distance - 14 + 'px';
        line.style.transform = 'rotate(' + Math.atan2(-y, -x) + 'rad) translateX(14px)';
      }
    }
  }

  const moved = new Map<string, { x: number; y: number }>();
  const captions: { item: StreetMarker; text: HTMLElement; width: number }[] = [];
  const sides = {
    right: 'left:calc(100% + 5px);top:50%;transform:translateY(-50%)', left: 'right:calc(100% + 5px);top:50%;transform:translateY(-50%)',
    below: 'left:50%;top:calc(100% + 3px);transform:translateX(-50%)', above: 'left:50%;bottom:calc(100% + 3px);transform:translateX(-50%)',
  };
  /** Names never cover a pin or each other. Hidden names return when the map is zoomed in. */
  function positionCaptions() {
    if (disposed || !captions.length) return;
    for (const c of captions) c.width ||= c.text.offsetWidth;
    const order = [...captions].sort((a, b) => Number(!!b.item.selected) - Number(!!a.item.selected));
    const chosen = captionSides(order.map(c => ({ ...map.project([c.item.lng, c.item.lat]), width: c.width })).map(({ x, y, width }, i) => { const by = moved.get(order[i].item.id); return { x: x + (by?.x ?? 0), y: y + (by?.y ?? 0), width }; }), opts.container.clientWidth, opts.container.clientHeight);
    order.forEach(({ text }, i) => {
      const side = chosen[i];
      text.style.visibility = side ? '' : 'hidden';
      if (side && text.dataset.side !== side) { text.style.cssText = text.style.cssText.replace(/(^|;)\s*(left|right|top|bottom|transform):[^;]*/g, '') + ';' + sides[side]; text.dataset.side = side; }
    });
  }

  function pin(item: StreetMarker, p: MapPalette) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = prefix + '-street-pin';
    el.title = item.label;
    el.setAttribute('aria-label', item.label);
    el.dataset.stopId = item.id;
    if (item.selected) el.dataset.selected = 'true';
    const fill = item.selected && !item.color ? p.pinSelected : item.color ?? (item.kind === 'saved' ? p.pinSaved : item.kind === 'place' ? p.pinPlace : p.pinCity);
    const wide = item.text ? '9px' : '7px';
    const ink = inkOn(fill, opts.palette ? '#151023' : undefined, opts.palette ? '#fff7ed' : undefined);
    el.style.cssText = 'min-width:28px;height:28px;white-space:nowrap;padding:0 ' + wide + ';border-radius:999px;background:' + fill + ';color:' + ink +
      ';border:2px solid ' + p.pinStroke + ';font:800 12px/1 ' + (opts.font ?? 'system-ui,sans-serif') +
      ';box-shadow:0 4px 12px rgba(0,0,0,.32);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;' +
      (item.selected ? 'transform:scale(1.22);z-index:10;' : '');
    if (item.text) { el.textContent = item.text; el.setAttribute('aria-label', item.label + ', ' + item.text); }
    else if (item.icon) {
      el.style.padding = '0';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16'); svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', ICONS[item.icon]); path.setAttribute('fill', 'currentColor'); path.setAttribute('fill-rule', 'evenodd');
      svg.append(path); el.append(svg);
    } else el.textContent = item.order != null ? String(item.order) : '•';
    if (item.caption && !item.text) {
      const text = document.createElement('span');
      text.textContent = item.caption; text.setAttribute('aria-hidden', 'true');
      text.style.cssText = 'position:absolute;left:calc(100% + 5px);white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;font-weight:650;line-height:1.3;color:' +
        p.labelText + ';text-shadow:' + ['1px 0', '-1px 0', '0 1px', '0 -1px', '0 0 4px'].map(s => s + (s.split(' ').length < 3 ? ' 0 ' : ' ') + p.labelHalo).join(',');
      el.append(text); captions.push({ item, text, width: 0 });
    }
    return { el, fill };
  }

  const limit = () => opts.cluster ? opts.clusterFrom ?? 80 : 80;
  /** Below building level a dense heat map replaces plain pins. */
  const hot = () => !!heat && heat.length > 12 && map.getZoom() < 13 && !markers.some(m => m.selected);
  let opened = new Set<string>();
  /** Zoom into a group. Places at one address cannot be separated, so each click opens the next one. */
  function openGroup(members: StreetMarker[]) {
    if (map.getZoom() < 15.5) { fitMarkers(members); return; }
    if (members.every(m => opened.has(m.id))) opened = new Set();
    const next = members.find(m => !opened.has(m.id))!;
    opened.add(next.id); opts.onSelectMarker?.(next.id);
  }

  function renderMarkers(list: StreetMarker[]) {
    markers = list;
    if (dragging || disposed) return;
    stops.length = 0; captions.length = 0; moved.clear();
    const focused = document.activeElement?.getAttribute?.('data-stop-id') ?? null;
    while (attached.length) attached.pop()!.remove();
    const p = paint(theme);
    const bare = hot(), bounds = list.length > 80 ? map.getBounds() : null;
    const visible: (StreetMarker & { x: number; y: number })[] = [];
    for (const item of list) {
      if (bare && !item.text) continue;
      // Route stops are never culled.
      if (bounds && !item.selected && item.kind !== 'stop' && !bounds.contains([item.lng, item.lat])) continue;
      const { x, y } = map.project([item.lng, item.lat]);
      visible.push({ ...item, x, y });
    }
    const crowded = visible.length > limit() || list.length > 80;
    const stay = crowded ? visible.filter(v => v.selected || v.kind === 'stop') : visible;
    const groups = [
      ...stay.map(anchor => ({ anchor, members: [anchor] })),
      ...(crowded ? screenClusters(visible.filter(v => !stay.includes(v)), opts.cluster ? visible.some(v => v.text) ? 56 : 44 : 28) : []),
    ];
    for (const { anchor: item, members } of groups) {
      // The heat itself shows where places crowd together.
      if (members.length > 1 && heat && map.getZoom() < 13) continue;
      if (opts.cluster && members.length > 1) {
        const badge = document.createElement('button');
        badge.type = 'button'; badge.className = prefix + '-street-cluster'; badge.textContent = String(members.length);
        badge.setAttribute('aria-label', members.length + ' places. Zoom in');
        badge.style.cssText = 'width:36px;height:36px;border-radius:50%;cursor:pointer;font:800 13px/1 system-ui,sans-serif;background:' + p.pinCity + ';color:' + inkOn(p.pinCity) + ';border:2px solid ' + p.pinStroke + ';box-shadow:0 0 0 5px color-mix(in srgb,' + p.pinCity + ' 28%,transparent)';
        badge.onclick = event => { event.stopPropagation(); openGroup(members); };
        attached.push(new gl.Marker({ element: badge }).setLngLat([item.lng, item.lat]).addTo(map));
        continue;
      }
      const { el, fill } = pin(item, p);
      if (item.kind === 'stop') {
        const line = document.createElement('span');
        line.hidden = true; line.setAttribute('aria-hidden', 'true');
        line.style.cssText = 'position:absolute;left:50%;top:calc(50% - 1px);height:2px;pointer-events:none;transform-origin:left center;background:' + fill + ';box-shadow:0 0 0 1px ' + p.pinStroke;
        el.append(line);
        stops.push({ item, button: el, line });
      }
      el.addEventListener('click', event => { event.stopPropagation(); if (!moved) opts.onSelectMarker?.(item.id); });
      const marker = new gl.Marker({ element: el, anchor: 'center', draggable: !!opts.draggable }).setLngLat([item.lng, item.lat]).addTo(map);
      let moved = false;
      if (opts.draggable) {
        marker.on('dragstart', () => { dragging = moved = true; });
        marker.on('dragend', () => {
          dragging = false; setTimeout(() => { moved = false; });
          const at = marker.getLngLat().wrap();
          opts.onMoveMarker?.(item.id, at.lng, at.lat);
        });
      }
      attached.push(marker);
      if (focused && focused === item.id) el.focus({ preventScroll: true });
    }
    positionStops(); positionCaptions();
  }

  map.on('move', positionStops);
  map.on('zoom', positionCaptions);
  map.on('style.load', () => {
    if (disposed || stopped) return;
    styleReady = true;
    try { opts.decorate?.(map, theme, paint(theme)); } catch { /* The provider style stays usable. */ }
    paintShapes();
  });
  map.on('moveend', () => {
    if (disposed) return;
    if (markers.length > Math.min(80, limit()) || heat) renderMarkers(markers); else positionCaptions();
    const c = map.getCenter().wrap();
    opts.onZoomChange?.(map.getZoom(), [c.lng, c.lat]);
  });
  map.on('click', event => { const at = event.lngLat.wrap(); opts.onClick?.(at.lng, at.lat); });
  map.on('idle', () => { if (styleReady) clearTimeout(startup); });
  map.on('sourcedata', event => {
    if (event.tile && event.sourceDataType === 'content' && !event.sourceId.startsWith(prefix + '-')) health.loaded();
  });
  map.on('error', event => {
    if (disposed || stopped) return;
    if (!styleReady || ('tile' in event && event.tile && health.failed())) fail();
  });
  renderMarkers(markers);

  function fitMarkers(list: { lng: number; lat: number }[], animate = true, padding: Padding = 56) {
    if (!list.length) return;
    const duration = animate ? reduced(500) : 0;
    if (list.length === 1) { map.flyTo({ center: [list[0].lng, list[0].lat], zoom: 15, duration }); return; }
    const bounds = new gl.LngLatBounds();
    for (const [lng, lat] of unwrap(list.map(m => [m.lng, m.lat]))) bounds.extend([lng, lat]);
    map.fitBounds(bounds, { padding, maxZoom: 15.8, duration });
  }
  return {
    setTheme(next) {
      if (next === theme || disposed) return;
      theme = next; styleReady = false; health.loaded();
      clearTimeout(startup); startup = setTimeout(fail, 12000);
      renderMarkers(markers);
      map.setStyle(opts.style(next));
    },
    setMarkers: renderMarkers,
    setRoute(next) { road = next; paintShapes(); },
    setLines(next) { lines = next; paintShapes(); },
    setAreas(next) { areas = next; paintShapes(); },
    setCluster(on, from) { if (!!opts.cluster !== on || opts.clusterFrom !== from) { opts.cluster = on; opts.clusterFrom = from; renderMarkers(markers); } },
    setHeat(next) { const was = !!heat; heat = next; paintShapes(); if (was || next) renderMarkers(markers); },
    getBounds() {
      const b = map.getBounds(), wrap = (n: number) => n - 360 * Math.floor((n + 180) / 360);
      return b.getEast() - b.getWest() >= 360 ? [-180, b.getSouth(), 180, b.getNorth()] : [wrap(b.getWest()), b.getSouth(), wrap(b.getEast()), b.getNorth()];
    },
    setTraveler(point, color, look) {
      const kind = look && (look.picture ?? (look.icon === 'dot' ? undefined : look.icon));
      if (!point || kind !== travelKind) { traveler?.remove(); traveler = undefined; travelKind = kind; }
      if (!point) return;
      if (!traveler && kind) {
        const badge = document.createElement('span'), ring = color ?? paint(theme).arcEnd;
        badge.setAttribute('aria-hidden', 'true'); badge.className = prefix + '-traveler'; badge.dataset.icon = look!.picture ? 'own' : look!.icon;
        badge.style.cssText = 'display:grid;place-items:center;box-sizing:border-box;width:38px;height:38px;border-radius:50%;overflow:hidden;background:#fff;border:3px solid ' + ring + ';box-shadow:0 2px 9px #0007;z-index:20;pointer-events:none';
        if (look!.picture) {
          const img = document.createElement('img'); img.src = look!.picture; img.alt = ''; img.style.cssText = 'width:100%;height:100%;object-fit:contain'; badge.append(img);
        } else {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          svg.setAttribute('viewBox', '0 0 24 24'); svg.style.cssText = 'width:25px;height:25px;display:block';
          shape.setAttribute('d', TRAVEL[look!.icon]); shape.setAttribute('fill-rule', 'evenodd'); shape.setAttribute('fill', look!.ink ?? ring);
          svg.append(shape); badge.append(svg);
        }
        traveler = new gl.Marker({ element: badge, rotationAlignment: look!.icon === 'plane' && !look!.picture ? 'map' : 'auto' }).setLngLat(point).addTo(map);
      }
      if (!traveler) {
        const dot = document.createElement('span');
        dot.setAttribute('aria-hidden', 'true');
        dot.style.cssText = 'width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 9px #0007;z-index:20;pointer-events:none;background:' + (color ?? paint(theme).arcEnd);
        traveler = new gl.Marker({ element: dot }).setLngLat(point).addTo(map);
      }
      traveler.setLngLat(point);
      if (look && !look.picture) {
        if (look.icon === 'plane') traveler.setRotation(look.bearing);
        else if (look.icon === 'walk' || look.icon === 'bike') (traveler.getElement().firstChild as SVGElement).style.transform = look.bearing < 0 ? 'scaleX(-1)' : '';
      }
    },
    flyTo(lng, lat, zoom) { map.flyTo({ center: [lng, lat], ...(zoom === undefined ? {} : { zoom }), duration: reduced(600) }); },
    jumpTo(lng, lat, zoom) { map.jumpTo({ center: [lng, lat], ...(zoom === undefined ? {} : { zoom }) }); },
    zoomBy(delta) { map.easeTo({ zoom: map.getZoom() + delta, duration: reduced(250) }); },
    setPitch(pitch) { map.easeTo({ pitch, duration: reduced(350) }); },
    fitMarkers,
    resize() { map.resize(); },
    dispose() {
      if (disposed) return;
      disposed = true; clearTimeout(startup);
      while (attached.length) attached.pop()!.remove();
      traveler?.remove(); map.remove();
    },
  };
}

/** Continue past ±180 instead of drawing across the whole world. */
export function unwrap(path: [number, number][]): [number, number][] {
  let shift = 0;
  return path.map(([lng, lat], i) => {
    if (i) { const step = lng - path[i - 1][0]; if (step > 180) shift -= 360; else if (step < -180) shift += 360; }
    return [lng + shift, lat];
  });
}

type StyleLayer = { id: string; type: string; source?: string; 'source-layer'?: string; paint?: object };
/** Palette colours for one layer of an OpenMapTiles style. Works without a map, so apps can recolour the style file itself. */
export function openMapTilesPaint(layer: StyleLayer, mode: MapThemeMode, p: MapPalette): Record<string, string> {
  const id = layer.id.toLowerCase(), { type } = layer, out: Record<string, string> = {};
  // Dark provider styles draw black roads and dim names. The palette keeps both readable.
  if (mode === 'dark' && type === 'line' && /highway|road|street/.test(id) && !/area/.test(id)) out['line-color'] = /casing/.test(id) ? p.land : /motorway|major|trunk|primary/.test(id) ? p.roadMain : p.roadMinor;
  else if (mode === 'dark' && type === 'line' && /boundary|border/.test(id)) out['line-color'] = p.border;
  else if (mode === 'dark' && type === 'fill' && /residential|suburb/.test(id)) out['fill-color'] = p.buildingBase;
  else if (mode === 'dark' && type === 'symbol') { out['text-color'] = p.labelText; out['text-halo-color'] = p.labelHalo; }
  if (type === 'background') out['background-color'] = p.land;
  else if (type === 'fill' && id.includes('water')) out['fill-color'] = p.ocean;
  else if (type === 'fill' && /park|wood|grass|landcover/.test(id)) out['fill-color'] = p.park;
  else if (type === 'fill' && id.includes('building')) { out['fill-color'] = p.buildingBase; out['fill-outline-color'] = p.buildingAccent; }
  return out;
}
const buildings = (style: { layers: StyleLayer[]; sources?: object }) => style.layers.find(l => l['source-layer'] === 'building')?.source
  ?? Object.keys(style.sources ?? {}).find(k => k.includes('openmaptiles') || k.includes('planet'));
const extrusion = (id: string, source: string, p: MapPalette) => ({
  id, source, 'source-layer': 'building', type: 'fill-extrusion' as const, minzoom: 13.5,
  paint: {
    'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 12], 0, p.buildingBase, 60, p.buildingAccent],
    'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, ['coalesce', ['get', 'render_height'], 10]],
    'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
    'fill-extrusion-opacity': .7,
  },
});
/** Paint an OpenMapTiles based style with palette tokens and extrude buildings. */
export function tintOpenMapTiles(map: any, mode: MapThemeMode, p: MapPalette, prefix = 'nm') {
  const style = map.getStyle();
  if (!style?.layers) return;
  for (const layer of style.layers as StyleLayer[]) for (const [key, value] of Object.entries(openMapTilesPaint(layer, mode, p))) {
    try { map.setPaintProperty(layer.id, key, value); } catch { /* unsupported */ }
  }
  const source = buildings(style), id = prefix + '-3d-buildings';
  if (!source || map.getLayer(id)) return;
  try { map.addLayer(extrusion(id, source, p), (style.layers as StyleLayer[]).find(l => l.type === 'symbol')?.id); } catch { /* Flat buildings remain. */ }
}
/** The same colours written into a style file, for map engines that load a finished style, such as MapLibre React Native. */
export function streetStyle<T extends object>(style: T, mode: MapThemeMode, p: MapPalette = defaultPalette(mode), prefix = 'nm'): T {
  const raw = style as { layers?: StyleLayer[]; sources?: object };
  if (!Array.isArray(raw.layers)) return style;
  const layers: StyleLayer[] = raw.layers.map(l => { const paint = openMapTilesPaint(l, mode, p); return Object.keys(paint).length ? { ...l, paint: { ...l.paint, ...paint } } : l; });
  const source = buildings({ layers, sources: raw.sources }), id = prefix + '-3d-buildings', at = layers.findIndex(l => l.type === 'symbol');
  if (source && !layers.some(l => l.id === id)) layers.splice(at < 0 ? layers.length : at, 0, extrusion(id, source, p));
  return { ...style, layers };
}
