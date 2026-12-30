import { geoDistance } from 'd3-geo';
import { passportProjection, projectedPoint, unprojectPassport, type FlatProjection } from '../engine/personal';
import { distanceKm, type Point } from '../layers';
import { draft, type MapSpec } from '../spec';
import { coarseAtlas, pieceAt, readAtlas, type Atlas } from './atlas';
import { createMapController, type ControllerState, type GlobeLayer } from './controller';
import { isTravelIcon, TRAVEL_BY_MODE, type TravelIcon } from './icons';
import { atlasOverview, numbered, routePath, routesOf, travelInk, valueScale, visibleMarkers, type Scene } from './overview';
import { palette, type MapPalette, type MapThemeMode } from './palette';
import { track } from './routing';
import { createStreetMap, type MapBounds, type StreetArea, type StreetLine, type StreetMapHandle, type StreetSource } from './streets';

export interface MapView { projection: 'flat' | 'globe'; center: Point; zoom: number }
export interface CreateMapOptions {
  document: MapSpec;
  theme?: MapThemeMode | 'auto';
  palette?: (mode: MapThemeMode) => MapPalette;
  /** Omit to stay fully local. Documents can never enable a network provider. */
  streets?: StreetSource;
  /** Ask before the first request to the street provider. Return false to stay on the overview. */
  confirmStreets?: () => boolean | Promise<boolean>;
  /** Lazily loaded finer borders: a TopoJSON object or a function returning one. */
  detail?: unknown | (() => Promise<unknown>);
  /** Orientation labels: rows of [name, longitude, latitude, population, capital]. */
  context?: Scene['context'] | (() => Promise<Scene['context']>);
  /** More rows for closer zooms. A function is called only when someone zooms in. */
  towns?: Scene['context'] | (() => Promise<Scene['context']>);
  globe?: (host: HTMLElement, lost: () => void, size: { width: number; height: number }) => Promise<GlobeLayer | null>;
  /** Stay on the street map when someone zooms out. By default a far view returns to the overview. */
  keepStreets?: boolean;
  /** Tilt of the street map in degrees. Default 40. Use 0 for listings and search by area. */
  pitch?: number;
  /** Show all buttons, none, or only the listed ones. */
  controls?: boolean | ('zoom' | 'fit' | 'globe' | 'streets')[];
  legend?: boolean; card?: boolean;
  /** Replace the built-in English interface texts. */
  messages?: Partial<typeof MESSAGES>;
  interactive?: boolean;
  editable?: boolean;
  wheel?: boolean | 'ctrl';
  /** Space covered by host panels, in pixels. fit() keeps objects out of it. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  onSelect?: (id: string | null) => void;
  onPoint?: (point: Point) => void;
  onMoveMarker?: (id: string, point: Point, done: boolean) => void;
  onView?: (view: MapView, engine: ControllerState['engine']) => void;
  /** The area in view, a moment after the map stops moving. Null on a globe that shows space around it. */
  onBounds?: (bounds: MapBounds | null) => void;
  onPlay?: (state: { playing: boolean; progress: number; stop: number }) => void;
  onStreets?: (status: 'loading' | 'ready' | 'failed' | 'off') => void;
}

const CSS = `.nm-map{position:relative;overflow:hidden;width:100%;height:100%;min-height:200px;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--nm-ink);background:var(--nm-sea)}
.nm-map[data-theme=light]{--nm-ink:#14262f;--nm-paper:#fff;--nm-line:#cfd9dc;--nm-sea:#c9dfe8;--nm-accent:#0b5c74}.nm-map[data-theme=dark]{--nm-ink:#e6eff5;--nm-paper:#14222f;--nm-line:#31465a;--nm-sea:#0c1a2a;--nm-accent:#5bd0c4}
.nm-map canvas:focus-visible,.nm-map button:focus-visible,.nm-map a:focus-visible{outline:3px solid #e8590c;outline-offset:-3px}
.nm-ctl{position:absolute;right:12px;bottom:34px;z-index:5;display:grid;border-radius:10px;overflow:hidden;background:var(--nm-paper);box-shadow:0 1px 3px #0b1c2a40,0 6px 18px #0b1c2a1f}
.nm-ctl button{all:unset;box-sizing:border-box;width:40px;height:40px;display:grid;place-items:center;cursor:pointer;font-weight:650;color:var(--nm-ink)}.nm-ctl button+button{border-top:1px solid var(--nm-line)}.nm-ctl button:hover{background:color-mix(in srgb,var(--nm-accent) 12%,transparent)}.nm-ctl button[aria-pressed=true]{color:var(--nm-paper);background:var(--nm-accent)}.nm-ctl button:focus-visible{outline:3px solid #e8590c;outline-offset:-3px}
.nm-credit{position:absolute;right:0;bottom:0;z-index:4;max-width:100%;box-sizing:border-box;padding:2px 8px;font-size:11px;background:color-mix(in srgb,var(--nm-paper) 82%,transparent);border-top-left-radius:6px}.nm-credit a{color:inherit}
.nm-legend{position:absolute;left:12px;bottom:14px;z-index:4;padding:8px 12px;border-radius:10px;background:var(--nm-paper);box-shadow:0 1px 3px #0b1c2a40;font-size:12px}.nm-legend i{display:block;height:8px;width:150px;border-radius:4px;margin-bottom:4px}.nm-legend span{display:flex;justify-content:space-between;font-variant-numeric:tabular-nums}
.nm-tip{position:absolute;z-index:6;padding:4px 9px;border-radius:7px;background:var(--nm-ink);color:var(--nm-paper);font-size:12px;pointer-events:none;white-space:nowrap;transform:translate(-50%,-150%)}
.nm-card{position:absolute;left:12px;top:12px;z-index:6;width:min(300px,calc(100% - 24px));max-height:calc(100% - 60px);overflow:auto;box-sizing:border-box;padding:14px 16px;border-radius:12px;background:var(--nm-paper);box-shadow:0 2px 6px #0b1c2a33,0 14px 34px #0b1c2a26;overflow-wrap:anywhere}.nm-card h3{margin:0 28px 2px 0;font-size:16px}.nm-card p{margin:6px 0 0;white-space:pre-line}.nm-card time{font-size:12px;opacity:.75}.nm-card a{color:var(--nm-accent);font-weight:600}.nm-card button{all:unset;position:absolute;right:6px;top:6px;width:34px;height:34px;text-align:center;line-height:34px;cursor:pointer;border-radius:8px}
.nm-note{position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:7;display:flex;gap:10px;align-items:center;max-width:calc(100% - 24px);box-sizing:border-box;padding:8px 14px;border-radius:10px;background:var(--nm-ink);color:var(--nm-paper);font-size:13px}.nm-note button{all:unset;cursor:pointer;font-weight:700;text-decoration:underline;white-space:nowrap;padding:4px}
.nm-list{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0;padding:0}.nm-list:focus-within{z-index:8;width:auto;height:auto;max-height:60%;overflow:auto;clip-path:none;left:12px;bottom:12px;padding:10px 10px 10px 30px;background:var(--nm-paper);border-radius:10px}.nm-map [hidden]{display:none!important}
.nm-streets{transition:opacity .3s}@media(prefers-reduced-motion:reduce){.nm-streets{transition:none}}`;

export const MESSAGES = {
  map: 'Interactive map. Drag to move, plus and minus to zoom.', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Show everything', globe: 'Globe', streets: 'Street detail',
  loading: 'Loading streets…', failed: 'Street detail is unavailable. Your map still works.', retry: 'Retry', close: 'Close',
};

/** Fit a set of coordinates, including routes across the date line. */
export function fitView(points: Point[], width: number, height: number, mode: 'flat' | 'globe', pad = { top: 48, right: 48, bottom: 48, left: 48 }, limit = 90, flat?: FlatProjection) {
  // An empty flat map on a tall screen would be a thin strip, so crop its sides.
  if (!points.length) return { lng: 10, lat: mode === 'flat' ? 14 : 22, scale: mode === 'flat' ? Math.max(1, Math.min(2.1, height / width * 1.15)) : 1 };
  const span = (list: number[]) => Math.max(...list) - Math.min(...list), mid = (list: number[]) => (Math.max(...list) + Math.min(...list)) / 2;
  const plain = points.map(p => p[0]), wrapped = plain.map(x => x < 0 ? x + 360 : x);
  const lngs = span(wrapped) < span(plain) ? wrapped : plain, lats = points.map(p => p[1]);
  const view = { lng: (mid(lngs) + 540) % 360 - 180, lat: mid(lats), scale: 1 };
  const projection = mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const;
  const w = Math.max(60, width - pad.left - pad.right), h = Math.max(60, height - pad.top - pad.bottom);
  const box = (scale: number) => {
    const frame = { rotLng: view.lng, rotLat: view.lat, scale, centerFlat: true, flat };
    const project = passportProjection(projection, width, height, frame).clipExtent(null);
    const at = points.map(p => mode === 'globe' && geoDistance([view.lng, view.lat], p) > 1.45 ? null : project(p)).filter(p => p !== null);
    if (at.length < points.length) return null;
    const xs = at.map(p => p[0]), ys = at.map(p => p[1]);
    return { w: span(xs), h: span(ys), x: mid(xs), y: mid(ys), project };
  };
  let lo = .75, hi = limit;
  for (let i = 0; i < 28; i++) {
    const s = Math.sqrt(lo * hi), b = box(s);
    if (b && b.w <= w && b.h <= h) lo = s; else hi = s;
  }
  // Move the centre so the box sits in the free area, not under a panel.
  view.scale = lo;
  for (let i = 0; i < 3; i++) {
    const b = box(lo);
    const center = b?.project.invert?.([width / 2 + b.x - (pad.left + w / 2), height / 2 + b.y - (pad.top + h / 2)]);
    if (!center?.every(Number.isFinite) || Math.abs(center[1]) > 85) break;
    [view.lng, view.lat] = center;
  }
  return view;
}

/** Draw a document once, for previews and thumbnails. */
export function renderStill(canvas: HTMLCanvasElement, document: MapSpec, options: { width: number; height: number; theme?: MapThemeMode; atlas?: Atlas; context?: Scene['context']; ratio?: number }) {
  const spec = draft(document), { width, height } = options, ratio = options.ratio ?? 2;
  const mode = spec.view?.projection === 'globe' ? 'globe' as const : 'map' as const;
  const view = spec.view ? { lng: spec.view.center[0], lat: spec.view.center[1], scale: spec.view.zoom }
    : fitView(extent(spec), width, height, 'flat', { top: 34, right: 34, bottom: 34, left: 34 }, 9000, spec.projection);
  canvas.width = width * ratio; canvas.height = height * ratio;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(ratio, ratio);
  atlasOverview(() => ({ spec, palette: palette(options.theme ?? (spec.style === 'night' ? 'dark' : 'light')), selected: '', atlas: options.atlas, context: options.context }))
    .draw(ctx, { width, height, mode, moving: false, view: { rotLng: view.lng, rotLat: view.lat, scale: view.scale, centerFlat: true, flat: spec.projection } });
}

/** Every coordinate that should stay visible. */
export function extent(spec: MapSpec): Point[] {
  const all: Point[] = [
    ...visibleMarkers(spec).map(m => m.coordinates), ...(spec.lines ?? []).flat(), ...(spec.polygons ?? []).flat(2),
    ...routesOf(spec).flatMap(r => r.path ?? []),
  ];
  const codes = Object.keys(spec.values ?? {});
  if (!codes.length) return all;
  if (codes.some(c => c.startsWith('PT-'))) return all.length ? all : codes.some(c => c === 'PT-20' || c === 'PT-30') ? [[-31.3, 32.4], [-6.2, 42.2]] : [[-9.6, 36.9], [-6.2, 42.2]];
  // Frame the mainland of each valued country. Overseas parts would always force a world view.
  const { labels, pieces } = coarseAtlas(), wanted = new Set(codes);
  const main = labels.filter(l => wanted.has(l.id)).flatMap(l => pieceAt(pieces.filter(p => p.id === l.id), l.at) ?? []);
  return [...all, ...main.flatMap(p => p.geometry.coordinates[0] as Point[])];
}

/** The unified NewMap 1.1 entry point. One document, one camera, any renderer. */
export function createMap(host: HTMLElement, options: CreateMapOptions) {
  const doc = host.ownerDocument;
  let spec = draft(options.document), selected = '', destroyed = false;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let theme = options.theme;
  const mode = (): MapThemeMode => theme === 'auto' ? (dark.matches ? 'dark' : 'light') : theme ?? (spec.style === 'night' ? 'dark' : 'light');
  const paints = options.palette ?? palette, say = { ...MESSAGES, ...options.messages };
  let atlas: Atlas | undefined, context: Scene['context'];
  let towns: Scene['towns'], asked = false;
  let traveler: Scene['traveler'];
  let covered = (): Scene['reserved'] => undefined;

  const root = doc.createElement('div');
  root.className = 'nm-map';
  const style = doc.createElement('style'); style.textContent = CSS;
  host.replaceChildren(root); root.append(style);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => { const n = doc.createElement(tag); n.className = name; root.append(n); return n; };

  const scene = (): Scene => ({ spec, palette: paints(mode()), selected, atlas, context, towns, traveler, reserved: covered() });
  let granted = false, held = false, frameStreets = false;
  const controller = createMapController(root, {
    overview: atlasOverview(scene),
    globe: options.globe,
    view: { flat: spec.projection, ...(spec.view ? { rotLng: spec.view.center[0], rotLat: spec.view.center[1], scale: spec.view.zoom } : {}) },
    mode: spec.view?.projection === 'globe' ? 'globe' : 'map',
    maxScale: 30000, streetScale: 70, maxHandoverZoom: 9, streetPitch: options.pitch ?? 40, streetExit: !options.keepStreets,
    interactive: options.interactive, wheel: options.wheel,
    label: (spec.title ? spec.title + '. ' : '') + say.map,
    draggable: target => !!options.editable && target.kind === 'marker',
    // Automatic detail starts only after the person agreed to the street provider.
    allowStreets: () => granted && !held,
    streets: options.streets && (request => createStreetMap({
      ...options.streets!, ...request, palette: options.palette ?? options.streets!.palette, controls: false, credit: false, cluster: spec.cluster !== false, clusterFrom: spec.clusterFrom,
      theme: mode(), markers: streetMarkers(), draggable: options.editable,
      onClick: (lng, lat) => options.onPoint?.([lng, lat]),
      onMoveMarker: (id, lng, lat) => options.onMoveMarker?.(id, [lng, lat], true),
    })),
    onStreets(handle) { if (handle) syncStreets(handle); },
    onTarget(target) {
      if (target.kind === 'marker') { choose(target.id); options.onSelect?.(target.id); return; }
      // A shaded country is still a place on the map.
      if (selected) { choose(null); options.onSelect?.(null); }
      options.onPoint?.([target.lng, target.lat]);
    },
    onPoint({ lng, lat }) {
      if (selected) { choose(null); options.onSelect?.(null); }
      options.onPoint?.([lng, lat]);
    },
    onMove: (target, { lng, lat }, done) => options.onMoveMarker?.(target.id, [lng, lat], done),
    onState,
  });

  const tip = el('span', 'nm-tip'), credit = el('div', 'nm-credit'), legend = el('div', 'nm-legend'), note = el('div', 'nm-note');
  const list = el('ol', 'nm-list'), controls = el('div', 'nm-ctl'), card = el('section', 'nm-card');
  tip.hidden = note.hidden = card.hidden = true;
  note.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  const button = (text: string, label: string, action: () => void) => {
    const b = doc.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.title = label; b.onclick = action; controls.append(b); return b;
  };
  controls.hidden = options.controls === false;
  covered = () => controls.hidden ? undefined : [[controls.offsetLeft - 4, controls.offsetTop - 4, controls.offsetLeft + controls.offsetWidth, controls.offsetTop + controls.offsetHeight + 4]];
  const wants = (name: 'zoom' | 'fit' | 'globe' | 'streets') => !Array.isArray(options.controls) || options.controls.includes(name);
  button('+', say.zoomIn, () => zoomBy(1.6)).hidden = !wants('zoom');
  button('−', say.zoomOut, () => zoomBy(1 / 1.6)).hidden = !wants('zoom');
  button('⤢', say.fit, () => fit()).hidden = !wants('fit');
  const globeButton = button('◍', say.globe, () => setProjection(controller.state.mode === 'globe' ? 'flat' : 'globe'));
  const streetButton = button('▦', say.streets, () => { if (controller.state.mode === 'street') world(); else void streets(); });
  streetButton.hidden = !options.streets || !wants('streets');
  globeButton.hidden = !wants('globe');

  let settle: ReturnType<typeof setTimeout> | undefined;
  let status: 'loading' | 'ready' | 'failed' | 'off' = 'off';
  function onState(state: ControllerState) {
    if (!tip) return;
    const next = state.streetFailed ? 'failed' : state.mode === 'street' ? state.streetReady ? 'ready' : 'loading' : 'off';
    if (next !== status) {
      status = next; options.onStreets?.(next);
      if (next === 'ready' && frameStreets) { frameStreets = false; controller.streets?.fitMarkers(points().map(([lng, lat]) => ({ lng, lat })), false, pad()); }
      note.replaceChildren();
      // The overview takes over the framing that the street map did not get to do.
      if (next === 'failed' && frameStreets) { frameStreets = false; requestAnimationFrame(() => { if (!destroyed) fit(false); }); }
      if (next === 'failed') {
        const again = doc.createElement('button');
        again.type = 'button'; again.textContent = say.retry; again.onclick = () => void streets();
        note.append(say.failed, again);
      } else if (next === 'loading') note.append(say.loading);
      note.hidden = next === 'ready' || next === 'off';
    }
    root.dataset.engine = state.engine; root.dataset.theme = mode();
    globeButton.setAttribute('aria-pressed', String(state.mode === 'globe'));
    streetButton.setAttribute('aria-pressed', String(state.mode === 'street'));
    const h = state.hover && !state.dragging && state.mode !== 'street' ? state.hover : undefined;
    const at = h && projectedPoint(passportProjection(state.mode === 'globe' ? 'orthographic' : 'equalEarth', root.clientWidth, root.clientHeight, state.view), state.mode === 'globe' ? 'orthographic' : 'equalEarth', state.view, h.lng, h.lat);
    tip.hidden = !at || (h!.kind === 'marker' && spec.labels !== false && !spec.markers.find(m => m.id === h!.id)?.text);
    if (at) { tip.textContent = h!.name ?? ''; tip.style.left = Math.max(60, Math.min(root.clientWidth - 60, at.x)) + 'px'; tip.style.top = Math.max(34, at.y) + 'px'; }
    credits(state);
    if (!asked && options.towns && context && state.mode !== 'street' && state.view.scale > 9) {
      asked = true;
      lazy(options.towns as (() => Promise<Scene['context']>) | undefined, value => { towns = value; });
    }
    options.onView?.(getView(), state.engine);
    if (options.onBounds) { clearTimeout(settle); settle = setTimeout(() => { if (!destroyed) options.onBounds!(getBounds()); }, 160); }
  }
  /** The area in view. The curved edges of the overview make it the smallest box around that area. */
  function getBounds(): MapBounds | null {
    const s = controller.state;
    if (s.mode === 'street' && controller.streets && s.streetReady) return controller.streets.getBounds();
    const { width, height } = controller.frame(), kind = s.mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const;
    const wrap = (n: number) => n - 360 * Math.floor((n + 180) / 360);
    let west = 0, east = 0, south = 90, north = -90;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const at = unprojectPassport(width * i / 8, height * j / 8, s.view, width, height, kind);
      if (!at) { if (kind === 'orthographic') return null; continue; }
      const d = wrap(at.lng - s.view.rotLng);
      west = Math.min(west, d); east = Math.max(east, d); south = Math.min(south, at.lat); north = Math.max(north, at.lat);
    }
    if (south > north) return null;
    return east - west > 350 ? [-180, south, 180, north] : [wrap(s.view.rotLng + west), south, wrap(s.view.rotLng + east), north];
  }
  function credits(state = controller.state) {
    const roads = [...new Set(routesOf(spec).map(r => r.attribution).filter(Boolean))];
    // MapLibre shows the tile credit itself. Road geometry keeps its own on every renderer.
    const text = ['NewMap', state.mode === 'street' ? options.streets?.attribution : 'Natural Earth · GeoNames', ...roads].filter(Boolean).join(' · ');
    if (credit.dataset.text === text) return;
    credit.dataset.text = text; credit.textContent = text;
    if (/OpenStreetMap/.test(text)) {
      const fix = doc.createElement('a');
      fix.href = 'https://www.openstreetmap.org/copyright'; fix.target = '_blank'; fix.rel = 'noopener noreferrer'; fix.textContent = 'license'; credit.append(' · ', fix);
      const report = doc.createElement('a');
      report.href = 'https://www.openstreetmap.org/fixthemap'; report.target = '_blank'; report.rel = 'noopener noreferrer'; report.textContent = 'fix the map'; credit.append(' · ', report);
    }
  }

  let heated: { handle?: StreetMapHandle; key?: string } = {};
  const streetMarkers = () => {
    const order = numbered(spec);
    return visibleMarkers(spec).map(m => ({
      id: m.id, lng: m.coordinates[0], lat: m.coordinates[1], label: m.label, order: order.get(m.id), color: m.color ?? spec.accent, icon: m.icon,
      kind: order.has(m.id) ? 'stop' as const : 'place' as const, selected: m.id === selected, caption: spec.labels === false ? undefined : m.label, text: m.text,
    }));
  };
  function syncStreets(handle: StreetMapHandle | null = controller.streets) {
    if (!handle) return;
    handle.setTheme(mode());
    handle.setCluster(spec.cluster !== false, spec.clusterFrom);
    const heat = spec.style === 'heat' ? visibleMarkers(spec).map(m => ({ lng: m.coordinates[0], lat: m.coordinates[1], weight: m.weight })) : null, key = JSON.stringify(heat);
    if (handle !== heated.handle || key !== heated.key) { heated = { handle, key }; handle.setHeat(heat); }
    handle.setMarkers(streetMarkers());
    const p = paints(mode()), accent = spec.accent;
    handle.setLines([
      ...(spec.lines ?? []).map((path, i): StreetLine => ({ id: 'line' + i, path, color: accent })),
      ...routesOf(spec).map((r): StreetLine => { const { path, schematic } = routePath(r, spec); return { id: r.id, path, color: r.color ?? accent, dashed: schematic }; }),
      ...(traveler ? [{ id: 'done', path: traveler.done, color: p.arcEnd, width: 5 }] : []),
    ]);
    handle.setAreas((spec.polygons ?? []).map((rings, i): StreetArea => ({ id: 'area' + i, rings, color: accent })));
    handle.setTraveler(traveler?.point ?? null, p.arcEnd, traveler && { icon: traveler.icon, bearing: traveler.bearing, picture: traveler.picture?.src, ink: travelInk(p) });
  }

  function renderPanels() {
    root.dataset.theme = mode();
    const values = spec.values ?? {}, many = Object.keys(values).length > 0;
    legend.hidden = !many || options.legend === false || new Set(Object.values(values)).size < 2;
    if (many) {
      const { min, max, ramp } = valueScale(values, mode()), bar = doc.createElement('i'), row = doc.createElement('span');
      bar.style.background = 'linear-gradient(90deg,' + ramp.map((c, i) => `${c} ${i * 20}% ${i * 20 + 20}%`).join() + ')';
      const format = new Intl.NumberFormat('en', { maximumFractionDigits: 1, notation: Math.abs(max) >= 1e5 ? 'compact' : 'standard' });
      for (const n of [min, max]) { const s = doc.createElement('b'); s.textContent = format.format(n); row.append(s); }
      legend.replaceChildren(bar, row);
    }
    list.replaceChildren(...visibleMarkers(spec).slice(0, 300).map(m => {
      const li = doc.createElement('li'), b = doc.createElement('button');
      b.type = 'button'; b.textContent = m.label; b.setAttribute('aria-pressed', String(m.id === selected));
      b.onclick = () => { choose(m.id); focus(m.id); options.onSelect?.(m.id); };
      li.append(b); return li;
    }));
    credits();
  }
  function renderCard() {
    const m = spec.markers.find(x => x.id === selected);
    card.hidden = !m || options.card === false;
    if (!m) return;
    const title = doc.createElement('h3'), close = doc.createElement('button');
    title.textContent = m.label; close.type = 'button'; close.textContent = '✕'; close.setAttribute('aria-label', say.close);
    close.onclick = () => { choose(null); options.onSelect?.(null); controller.canvas.focus({ preventScroll: true }); };
    card.replaceChildren(title, close);
    if (m.date) { const t = doc.createElement('time'); t.textContent = m.date; card.append(t); }
    if (m.description) { const p = doc.createElement('p'); p.textContent = m.description; card.append(p); }
    if (m.url) { const p = doc.createElement('p'), a = doc.createElement('a'); a.href = m.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; a.textContent = new URL(m.url).hostname + ' ↗'; p.append(a); card.append(p); }
  }
  function choose(id: string | null) {
    if (id !== null && !spec.markers.some(m => m.id === id)) throw Error('Unknown marker');
    selected = id ?? '';
    [...list.querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-pressed', String(visibleMarkers(spec)[i]?.id === selected)));
    renderCard(); controller.streets?.setMarkers(streetMarkers()); controller.invalidate();
  }

  const points = () => extent(spec);
  const pad = () => { const p = options.padding ?? {}; const base = Math.min(56, root.clientWidth / 9); return { top: base + (p.top ?? 0), right: Math.max(base, options.controls === false ? 0 : 74) + (p.right ?? 0), bottom: base + (p.bottom ?? 0), left: base + (p.left ?? 0) }; };
  function fit(animate = true) {
    const all = points();
    if (controller.state.mode === 'street' && !controller.state.streetReady) { frameStreets = all.length > 0; return; }
    if (controller.state.mode === 'street' && controller.streets && all.length) {
      controller.streets.fitMarkers(all.map(([lng, lat]) => ({ lng, lat })), animate, pad());
      return;
    }
    const goal = fitView(all, root.clientWidth, root.clientHeight, controller.state.mode === 'globe' ? 'globe' : 'flat', pad(), all.length > 1 ? 24000 : 24, controller.state.view.flat);
    if (controller.state.mode === 'globe') goal.scale = Math.min(goal.scale, 14);
    controller.animateTo(goal, animate ? 700 : 0);
  }
  function getView(): MapView {
    const { view, mode: m, origin } = controller.state;
    return { projection: (m === 'street' ? origin : m) === 'globe' ? 'globe' : 'flat', center: [Number(view.rotLng.toFixed(5)), Number(view.rotLat.toFixed(5))], zoom: Number(view.scale.toFixed(3)) };
  }
  const zoomBy = (factor: number) => controller.zoomBy(factor);
  /** 'flat' keeps the current flat drawing. 'equalEarth' and 'mercator' choose it. */
  function setProjection(next: 'flat' | 'globe' | FlatProjection) {
    if (next === 'equalEarth' || next === 'mercator') controller.setView({ flat: next === 'mercator' ? next : undefined });
    controller.setMode(next === 'globe' ? 'globe' : 'map');
    if (next === 'globe' && controller.state.view.scale > 3) controller.animateTo({ lng: controller.state.view.rotLng, lat: controller.state.view.rotLat, scale: 1.1 });
  }
  /** Bring a marker into view. With ifHidden the camera stays when the marker is already visible. */
  function focus(id: string, { ifHidden = false } = {}) {
    const m = spec.markers.find(x => x.id === id);
    if (!m) return;
    const s = controller.state;
    if (ifHidden && s.mode !== 'street') {
      const kind = s.mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const, w = root.clientWidth, h = root.clientHeight, p = pad();
      const at = projectedPoint(passportProjection(kind, w, h, s.view), kind, s.view, ...m.coordinates);
      if (at && at.x > p.left / 2 && at.x < w - p.right / 2 && at.y > p.top / 2 && at.y < h - p.bottom / 2) return;
    }
    if (controller.state.mode === 'street') controller.streets?.flyTo(...m.coordinates);
    else controller.animateTo({ lng: m.coordinates[0], lat: m.coordinates[1] });
  }
  /** Open street detail for the current area. Resolves false when declined or unavailable. */
  async function streets(first = false) {
    if (!options.streets || destroyed) return false;
    if (!granted) { granted = await (options.confirmStreets?.() ?? true); if (!granted || destroyed) return false; }
    held = false;
    const { width, height } = controller.frame(), at = points();
    const v = controller.state.view, chosen = spec.markers.find(m => m.id === selected);
    // Frame the author's objects when the overview is still far away.
    const span = at.length > 1 ? Math.max(...at.map(p => geoDistance(at[0], p))) * 6371 : 0;
    const near = chosen ?? (at.length && span < 60 ? undefined : null);
    frameStreets = near === undefined || first && !spec.view && at.length > 0;
    const entered = near === null ? (controller.state.streetFailed ? controller.retryStreets({ lng: v.rotLng, lat: v.rotLat, zoom: 5 }) : controller.enterStreets({ lng: v.rotLng, lat: v.rotLat, zoom: Math.max(4, Math.log2(v.scale * Math.min(width, height * 2) / 205)) }))
      : (() => { const c: Point = near?.coordinates ?? [at.reduce((s, p) => s + p[0], 0) / at.length, at.reduce((s, p) => s + p[1], 0) / at.length]; const target = { lng: c[0], lat: c[1], zoom: chosen ? 14.5 : 13 }; return controller.state.streetFailed ? controller.retryStreets(target) : controller.enterStreets(target); })();
    return entered;
  }
  /** Leave street detail. It stays off while zooming in, until streets() is called again. */
  const world = () => { held = true; if (controller.state.mode === 'street') controller.exitStreets(undefined, false); };

  // Playback
  let play: { frame: number; from: number; base: number } | undefined, progress = 0, stop = -1;
  function timeline() {
    const routes = routesOf(spec).map(r => ({ r, path: routePath(r, spec).path })).filter(x => x.path.length > 1);
    const path = routes.flatMap(x => x.path);
    let end = 0;
    const legs = routes.map(x => ({ end: end += x.path.length, icon: x.r.icon ?? TRAVEL_BY_MODE[x.r.mode] }));
    if (path.length < 2) return;
    const t = track(path), at = new Map(spec.markers.map(m => [m.id, m.coordinates]));
    const stops = [...new Set(routes.flatMap(x => x.r.stops))].flatMap(id => {
      const c = at.get(id);
      if (!c) return [];
      let best = 0, near = Infinity;
      path.forEach((q, i) => { const d = distanceKm([q, c]); if (d < near) { near = d; best = i; } });
      return [{ id, t: t.km ? t.at[best] / t.km : 0 }];
    });
    return { path, t, stops, legs };
  }
  let line: ReturnType<typeof timeline>;
  const pictures = new Map<string, HTMLImageElement>();
  function picture(src: string) {
    let img = pictures.get(src);
    if (!img) { pictures.set(src, img = doc.createElement('img')); img.onload = () => { if (!destroyed) controller.invalidate(); }; img.src = src; }
    return img;
  }
  function place(value: number) {
    line ??= timeline();
    if (!line) return;
    progress = Math.max(0, Math.min(1, value));
    const { point, index, bearing } = line.t.point(progress);
    const icon = (line.legs.find(l => index < l.end) ?? line.legs.at(-1)!).icon, own = isTravelIcon(icon) ? undefined : icon;
    traveler = { point, done: [...line.path.slice(0, index), point], bearing, icon: own ? 'dot' : icon as TravelIcon, picture: own ? picture(own) : undefined };
    stop = line.stops.reduce((last, s, i) => s.t <= progress + 1e-6 ? i : last, 0);
    if (controller.state.mode === 'globe') controller.setView({ rotLng: point[0], rotLat: Math.max(-60, Math.min(60, point[1])) });
    syncTraveler(); controller.invalidate();
    options.onPlay?.({ playing: !!play, progress, stop });
  }
  function syncTraveler() { if (controller.streets) syncStreets(); }
  function pause() { if (play) cancelAnimationFrame(play.frame); play = undefined; options.onPlay?.({ playing: false, progress, stop }); }
  function start(duration?: number) {
    line = timeline();
    if (!line || play) return false;
    if (progress >= 1) progress = 0;
    const ms = duration ?? Math.min(24000, 2600 * Math.max(1, line.stops.length - 1) + 1400);
    // Without motion, step from stop to stop instead of animating.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { const next = line.stops.find(s => s.t > progress + 1e-6); place(next?.t ?? 1); return true; }
    const state = play = { frame: 0, from: performance.now(), base: progress };
    const step = (now: number) => {
      if (play !== state) return;
      const t = state.base + (now - state.from) / ms;
      place(t);
      if (t >= 1) { pause(); return; }
      state.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
    return true;
  }
  function reset() { const moved = !!traveler; progress = 0; stop = -1; traveler = undefined; line = undefined; if (play || moved) pause(); syncTraveler(); controller.invalidate(); }

  const recolor = () => { renderPanels(); syncStreets(); controller.invalidate(); };
  dark.addEventListener('change', recolor);
  renderPanels();
  if (!spec.view) requestAnimationFrame(() => { if (!destroyed) fit(false); });
  const lazy = <T,>(source: T | (() => Promise<T>) | undefined, done: (value: T) => void) => {
    if (!source) return;
    void Promise.resolve(typeof source === 'function' ? (source as () => Promise<T>)() : source).then(value => { if (!destroyed && value) { done(value); controller.invalidate(); } }, () => { /* The bundled atlas stays. */ });
  };
  // Show the bundled map first. Finer borders take a while to read on a phone.
  const refine = () => {
    if (destroyed) return;
    lazy(options.detail, value => { atlas = readAtlas(value); });
    lazy(options.context as (() => Promise<Scene['context']>) | undefined, value => { context = value; });
  };
  requestAnimationFrame(() => setTimeout(refine, 60));
  // A document may ask for streets. Only the host configuration can allow them.
  if (spec.basemap === 'streets' && options.streets) requestAnimationFrame(() => void streets(true));

  return {
    element: root, controller,
    get document() { return spec; },
    update(next: MapSpec, { refit = false } = {}) {
      const clean = draft(next), left = spec.basemap === 'streets' && clean.basemap !== 'streets', playing = JSON.stringify(routesOf(clean)) !== JSON.stringify(routesOf(spec));
      if (clean.projection !== spec.projection) controller.setView({ flat: clean.projection });
      spec = clean;
      if (left && controller.state.mode === 'street') controller.exitStreets(undefined, false);
      if (playing || (traveler && !timeline())) reset(); else line = undefined;
      if (selected && !spec.markers.some(m => m.id === selected)) selected = '';
      renderPanels(); renderCard(); syncStreets(); controller.invalidate();
      if (refit) fit();
    },
    select: choose, focus, fit, getView, zoomBy, setProjection,
    setView(v: Partial<MapView>) {
      if (v.projection) controller.setMode(v.projection === 'globe' ? 'globe' : 'map');
      controller.setView({ ...(v.center ? { rotLng: v.center[0], rotLat: v.center[1] } : {}), ...(v.zoom ? { scale: v.zoom } : {}) });
    },
    setTheme(next: MapThemeMode | 'auto' | undefined) { theme = next; recolor(); },
    setPadding(next: CreateMapOptions['padding']) { options.padding = next; },
    /** Move the camera to a point. zoom is the overview scale, 1 shows the whole world. */
    animate: ([lng, lat]: Point, zoom?: number) => controller.animateTo({ lng, lat, scale: zoom }),
    streets: () => streets(), world, getBounds,
    play: start, pause, reset, seek(value: number) { pause(); place(value); },
    /** Render the current overview, including the visible credit, to PNG. */
    async image() {
      const source = controller.canvas, out = doc.createElement('canvas');
      out.width = source.width; out.height = source.height;
      const ctx = out.getContext('2d')!, k = source.width / root.clientWidth;
      ctx.drawImage(source, 0, 0); ctx.scale(k, k);
      ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = paints(mode()).labelText;
      ctx.fillText('NewMap · Natural Earth · GeoNames', root.clientWidth - 8, root.clientHeight - 8);
      return new Promise<Blob>((resolve, reject) => out.toBlob(b => b ? resolve(b) : reject(Error('Image export failed')), 'image/png'));
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; clearTimeout(settle); if (play) cancelAnimationFrame(play.frame);
      dark.removeEventListener('change', recolor); controller.destroy(); root.remove();
    },
  };
}
export type NewMap = ReturnType<typeof createMap>;
