import { geoDistance, geoGraticule, geoGraticule10, geoPath, type GeoProjection } from 'd3-geo';
import { passportProjection, projectedPoint, unprojectPassport } from '../engine/personal';
import type { MapSpec, Marker, Route } from '../spec';
import { coarseAtlas, districtPieces, pieceAt, type Atlas, type Piece } from './atlas';
import { heatWeights, screenClusters } from './cluster';
import type { Frame, OverviewRenderer, Target } from './controller';
import { ICONS, TRAVEL, type TravelIcon } from './icons';
import { HEAT, inkOn, type MapPalette } from './palette';
import { flightArc } from './routing';
import { GRID, lens, shapeFor } from './shapes';
import type { Point } from '../layers';

export interface Scene {
  spec: MapSpec;
  palette: MapPalette;
  selected: string;
  /** Finer borders, used as soon as the host has loaded them. */
  atlas?: Atlas;
  /** [name, longitude, latitude, population, capital] for orientation labels. */
  context?: [string, number, number, number, number][];
  /** The same rows for smaller places, sorted by population. Used at closer zooms. */
  towns?: Scene['context'];
  /** bearing is in degrees from north. picture is an own image and replaces the icon once loaded. */
  traveler?: { point: Point; done: Point[]; icon: TravelIcon; bearing: number; picture?: HTMLImageElement };
  /** Screen areas under host controls: [left, top, right, bottom]. Names stay out of them. */
  reserved?: [number, number, number, number][];
}
const seats = new WeakMap<object, NonNullable<Scene['context']>>();
function capitals(rows: NonNullable<Scene['context']>) {
  let list = seats.get(rows);
  if (!list) seats.set(rows, list = rows.filter(r => r[4]));
  return list;
}
export const RAMP = { light: ['#dcefee', '#a9d8d3', '#67b5b4', '#2f8794', '#0d5668'], dark: ['#21485a', '#27687a', '#2f8f95', '#57bcae', '#a8ead0'] };

/** The badge is white in both themes, so its glyph needs a dark ink. */
export const travelInk = (p: MapPalette) => p.mode === 'dark' ? '#14262f' : p.arcEnd;

export function visibleMarkers(spec: MapSpec) {
  const hidden = new Set(spec.layers?.filter(l => l.visible === false).map(l => l.id));
  return hidden.size ? spec.markers.filter(m => !m.layer || !hidden.has(m.layer)) : spec.markers;
}
/** Explicit routes, or the classic flight through every marker. */
export function routesOf(spec: MapSpec): Route[] {
  if (spec.routes?.length) return spec.routes;
  return spec.flight && spec.markers.length > 1 ? [{ id: 'flight', mode: 'flight', stops: spec.markers.map(m => m.id) }] : [];
}
/** Drawn geometry of a route. A road without saved geometry stays a dashed schematic. */
export function routePath(route: Route, spec: MapSpec): { path: Point[]; schematic: boolean } {
  if (route.path?.length) return { path: route.path, schematic: false };
  const at = new Map(spec.markers.map(m => [m.id, m.coordinates]));
  const stops = route.stops.map(id => at.get(id)).filter(p => p !== undefined);
  if (stops.length < 2) return { path: stops, schematic: true };
  const path = stops.slice(1).flatMap((b, i) => {
    const leg = route.mode === 'flight' ? flightArc(stops[i], b) : [stops[i], b];
    return i ? leg.slice(1) : leg;
  });
  return { path, schematic: route.mode !== 'flight' && route.mode !== 'line' };
}
export function numbered(spec: MapSpec) {
  const order = new Map<string, number>();
  for (const route of routesOf(spec)) for (const id of route.stops) if (!order.has(id)) order.set(id, order.size + 1);
  return order;
}
export function valueScale(values: Record<string, number>, mode: 'light' | 'dark') {
  const list = Object.values(values), min = Math.min(...list), max = Math.max(...list), ramp = RAMP[mode];
  return { min, max, ramp, color: (v: number) => ramp[Math.min(ramp.length - 1, Math.floor((max === min ? 1 : (v - min) / (max - min)) * ramp.length))] };
}

/** What a drawing surface adds to the canvas commands. The browser is the default. React Native brings its own. */
export interface Surface {
  /** An icon outline from SVG path data. */
  glyph(data: string): Path2D;
  /** Blurred spots, coloured by how much they add up. strength is 0 to 1 per spot. */
  heat(ctx: CanvasRenderingContext2D, spots: { x: number; y: number; strength: number }[], radius: number, width: number, height: number, colors: string[]): void;
  /** Use prepared outlines in still frames too. For devices with a slow script engine. */
  lean?: boolean;
}
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
type Box = [number, number, number, number];
const TEXT_FONT = '700 12px ' + FONT;
/** Half the width of a pin with text, or 0 for a round pin. */
export function textHalf(ctx: CanvasRenderingContext2D, marker: Pick<Marker, 'text'>) {
  if (!marker.text) return 0;
  ctx.font = TEXT_FONT;
  return Math.max(14, ctx.measureText(marker.text).width / 2 + 9);
}
/** Draw one pin. Returns the radius of a round pin, or 0 for a pin with text. */
export function paintTraveler(ctx: CanvasRenderingContext2D, surface: Surface, t: { x: number; y: number; dx: number; dy: number; icon: TravelIcon; picture?: HTMLImageElement; palette: MapPalette }) {
  const { picture, icon, palette: p } = t, dot = icon === 'dot' && !picture, r = dot ? 9 : 18;
  ctx.save(); ctx.shadowColor = 'rgba(8,20,30,.45)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 2;
  ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.fillStyle = dot ? p.arcEnd : '#fff'; ctx.fill(); ctx.restore();
  ctx.strokeStyle = dot ? '#fff' : p.arcEnd; ctx.lineWidth = 3; ctx.stroke();
  if (dot) return;
  ctx.save(); ctx.translate(t.x, t.y);
  if (picture?.complete && picture.naturalWidth) {
    ctx.beginPath(); ctx.arc(0, 0, r - 1.5, 0, 7); ctx.clip();
    const k = 2 * (r - 1.5) / Math.max(picture.naturalWidth, picture.naturalHeight), w = picture.naturalWidth * k, h = picture.naturalHeight * k;
    ctx.drawImage(picture, -w / 2, -h / 2, w, h);
  } else {
    if (icon === 'plane') ctx.rotate(Math.atan2(t.dx, -t.dy)); else if (t.dx < 0 && (icon === 'walk' || icon === 'bike')) ctx.scale(-1, 1);
    ctx.scale(1.04, 1.04); ctx.translate(-12, -12); ctx.fillStyle = travelInk(p); ctx.fill(surface.glyph(TRAVEL[icon]), 'evenodd');
  }
  ctx.restore();
}
export function paintPin(ctx: CanvasRenderingContext2D, surface: Surface, pin: { x: number; y: number; marker: Pick<Marker, 'text' | 'icon' | 'color'>; active: boolean; number?: number; accent?: string; palette: MapPalette }) {
  const { x, y, marker, active, number, accent, palette: p } = pin, half = textHalf(ctx, marker);
  const raised = () => { ctx.shadowColor = 'rgba(8,20,30,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; };
  if (half) {
    const fill = active && !marker.color ? p.pinSelected : marker.color ?? accent ?? p.pinCity, k = active ? 2 : 0;
    ctx.save(); raised();
    ctx.beginPath(); ctx.roundRect(x - half - k, y - 14 - k, 2 * (half + k), 28 + 2 * k, 14 + k); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
    ctx.strokeStyle = active ? p.pinSelected : p.pinStroke; ctx.lineWidth = active ? 3 : 2; ctx.stroke();
    ctx.fillStyle = inkOn(fill); ctx.font = TEXT_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(marker.text!, x, y + .5);
    return 0;
  }
  const big = number !== undefined || !!marker.icon, r = (big ? 13 : 7) + (active ? 2 : 0), fill = marker.color ?? accent ?? p.pinCity;
  if (active) { ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.fillStyle = p.pinSelected + '45'; ctx.fill(); }
  ctx.save(); raised();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  ctx.strokeStyle = active ? p.pinSelected : p.pinStroke; ctx.lineWidth = active ? 3 : 2; ctx.stroke();
  ctx.fillStyle = inkOn(fill);
  if (marker.icon) { ctx.save(); ctx.translate(x - 8, y - 8); ctx.scale(2 / 3, 2 / 3); ctx.fill(surface.glyph(ICONS[marker.icon]), 'evenodd'); ctx.restore(); }
  else if (number !== undefined) { ctx.font = TEXT_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(number), x, y + .5); }
  return r;
}
type Placed = { half?: number; marker: Marker; x: number; y: number; id: string };

export function atlasOverview(scene: () => Scene, surface: Surface = browserSurface()): OverviewRenderer {
  let groups: { anchor: Placed; members: Placed[] }[] = [];
  const modeOf = (f: Frame) => f.mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const;
  const project = (f: Frame) => passportProjection(modeOf(f), f.width, f.height, f.view).precision(f.moving ? .8 : .4);

  /** Angular radius of the visible area, for skipping coastlines outside the frame. */
  function reach(projection: GeoProjection, f: Frame) {
    const center: [number, number] = [f.view.rotLng, f.view.rotLat];
    let far = 0;
    for (const x of [0, f.width / 2, f.width]) for (const y of [0, f.height / 2, f.height]) {
      const p = unprojectPassport(x, y, f.view, f.width, f.height, modeOf(f));
      if (!p) return Math.PI;
      far = Math.max(far, geoDistance(center, [p.lng, p.lat]));
    }
    return far;
  }

  function draw(ctx: CanvasRenderingContext2D, f: Frame) {
    const s = scene(), { spec, palette: p } = s, { width, height } = f, mode = modeOf(f);
    const projection = project(f), path = geoPath(projection, ctx);
    ctx.clearRect(0, 0, width, height);
    const globe = f.mode === 'globe', scale = f.view.scale;
    if (globe || scale < 1.6) {
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, p.spaceTop); sky.addColorStop(1, p.spaceBottom);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
      ctx.beginPath(); path({ type: 'Sphere' });
      if (globe) {
        ctx.save(); ctx.shadowColor = p.atmosphere; ctx.shadowBlur = 42; ctx.fillStyle = p.ocean; ctx.fill(); ctx.restore();
        const r = projection.scale(), cx = width / 2, cy = height / 2;
        const water = ctx.createRadialGradient(cx - r * .35, cy - r * .4, r * .1, cx, cy, r);
        water.addColorStop(0, p.ocean); water.addColorStop(1, p.oceanDeep);
        ctx.fillStyle = water; ctx.fill();
      } else { ctx.fillStyle = p.ocean; ctx.fill(); }
    } else { ctx.fillStyle = p.ocean; ctx.fillRect(0, 0, width, height); }

    // Prepared outlines keep a moving map smooth. A still one gets the exact curves.
    const quick = f.moving || surface.lean ? lens(projection, globe, f.view) : undefined;
    const outline = (q: Piece) => { if (!quick?.(ctx, shapeFor(q, () => q.geometry.coordinates))) path(q.geometry); };
    if (scale < 12) { ctx.beginPath(); if (quick) for (const l of GRID()) quick(ctx, l, false); else path(geoGraticule10()); ctx.strokeStyle = p.graticule; ctx.lineWidth = .7; ctx.stroke(); }

    const values = spec.values ?? {}, codes = Object.keys(values), regional = codes.some(c => c.startsWith('PT-'));
    const ramp = codes.length ? valueScale(values, p.mode) : undefined;
    const atlas = s.atlas && scale > (f.moving ? 3.4 : 1.7) ? s.atlas : coarseAtlas();
    const seen = reach(projection, f), center: [number, number] = [f.view.rotLng, f.view.rotLat];
    const near = (list: Piece[]) => list.filter(q => geoDistance(center, q.center) <= seen + q.radius);
    ctx.lineJoin = 'round';
    const fillPieces = (list: Piece[], stroke: string, weight: number, blank?: string) => {
      // One path per fill colour keeps thousands of islands cheap.
      const batches = new Map<string, Piece[]>();
      for (const q of near(list)) {
        const value = values[q.id], fill = value === undefined || !ramp ? (blank ?? p.land) : ramp.color(value);
        const batch = batches.get(fill);
        if (batch) batch.push(q); else batches.set(fill, [q]);
      }
      for (const [fill, batch] of batches) {
        ctx.beginPath();
        for (const q of batch) outline(q);
        ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = weight; ctx.stroke();
      }
    };
    fillPieces(atlas.pieces, p.border, scale > 3 ? 1 : .6);
    if (atlas.open.coordinates.length) {
      ctx.beginPath(); path(atlas.open);
      ctx.strokeStyle = p.land; ctx.lineWidth = scale > 3 ? 2 : 1.4; ctx.stroke();
      ctx.setLineDash([4, 3]); ctx.strokeStyle = p.border; ctx.lineWidth = scale > 3 ? 1.2 : .8; ctx.stroke(); ctx.setLineDash([]);
    }
    // World borders are kilometres off at city scale and would draw sea over a harbour town. Fade to plain paper with a fine grid.
    const paper = Math.max(0, Math.min(1, (scale - 180) / 220));
    if (paper) {
      ctx.save(); ctx.globalAlpha = paper; ctx.fillStyle = p.land; ctx.fillRect(0, 0, width, height);
      const wide = 360 / (scale * Math.min(1, width / (height * 2.05))), step = [1, .5, .2, .1, .05, .02, .01, .005, .002, .001].find(x => wide / x > 6) ?? .001;
      const [x, y] = center.map(v => Math.round(v / step) * step), r = Math.min(80, wide);
      ctx.beginPath(); path(geoGraticule().step([step, step]).extent([[x - r, Math.max(-89, y - r)], [x + r, Math.min(89, y + r)]]).precision(step)());
      ctx.strokeStyle = p.border; ctx.globalAlpha = paper * .45; ctx.lineWidth = .7; ctx.stroke(); ctx.restore();
    }
    if (regional) fillPieces(districtPieces(), p.pinStroke, 1, p.landWant);

    for (const rings of spec.polygons ?? []) {
      ctx.beginPath();
      for (const ring of rings) {
        ring.forEach((point, i) => {
          const at = projectedPoint(projection, mode, f.view, point[0], point[1]);
          if (at) { if (i) ctx.lineTo(at.x, at.y); else ctx.moveTo(at.x, at.y); }
        });
        ctx.closePath();
      }
      const accent = spec.accent ?? p.routeLine;
      ctx.fillStyle = accent + '3a'; ctx.fill('evenodd'); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
    }

    const markers = visibleMarkers(spec), order = numbered(spec);
    const placed: Placed[] = [];
    for (const marker of markers) {
      const at = projectedPoint(projection, mode, f.view, ...marker.coordinates);
      if (at && at.x > -40 && at.y > -40 && at.x < width + 40 && at.y < height + 40) placed.push({ marker, id: marker.id, ...at });
    }
    const hot = spec.style === 'heat' && placed.length > 0;
    if (hot) heatmap(ctx, placed, width, height, p.heat ?? HEAT);

    const boxes: Box[] = [...s.reserved ?? []];
    const free = (b: Box) => boxes.every(o => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);
    const clustering = spec.cluster !== false && placed.length > (spec.clusterFrom ?? 60);
    // A dense heat map hides plain pins. Pins with text carry a value and stay.
    const shown = hot && !s.selected && placed.length > 12 ? placed.filter(q => q.marker.text) : placed;
    const pinned = clustering ? shown.filter(q => q.id === s.selected || order.has(q.id)) : shown;
    groups = [
      ...pinned.map(anchor => ({ anchor, members: [anchor] })),
      ...(clustering ? screenClusters(shown.filter(q => !pinned.includes(q)), shown.some(q => q.marker.text) ? 56 : 38) : []),
    ].filter(g => !hot || g.members.length === 1 || placed.length <= 12)
      // Groups go first, so the selected pin is never under one.
      .sort((a, b) => Number(a.members.length === 1) - Number(b.members.length === 1));
    // Reserve what is really drawn. A larger box would push away the marker's own name.
    for (const { anchor: a, members } of groups) {
      const half = members.length > 1 ? 0 : textHalf(ctx, a.marker);
      if (half) { a.half = half; boxes.push([a.x - half, a.y - 14, a.x + half, a.y + 14]); continue; }
      const r = members.length > 1 || order.has(a.id) || a.marker.icon ? 13 : 7;
      boxes.push([a.x - r, a.y - r, a.x + r, a.y + r]);
    }

    // Names should not run along a route. A route is only a soft obstacle: see the second pass below.
    const trail: Box[] = [];
    for (const route of routesOf(spec)) {
      const points = routePath(route, spec).path, step = Math.max(1, Math.floor(points.length / 120));
      for (let i = 0; i < points.length; i += step) {
        const at = projectedPoint(projection, mode, f.view, points[i][0], points[i][1]);
        if (at) trail.push([at.x - 3, at.y - 3, at.x + 3, at.y + 3]);
      }
    }
    const offTrail = (b: Box) => trail.every(o => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);

    if (spec.labels !== false) contextLabels(ctx, s, f, projection, atlas, boxes, b => free(b) && offTrail(b));

    const line = (points: Point[], color: string, w: number, dash?: number[]) => {
      if (points.length < 2) return;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); path({ type: 'LineString', coordinates: points });
      ctx.setLineDash([]); ctx.strokeStyle = p.routeGlow; ctx.lineWidth = w + 3.5; ctx.stroke();
      ctx.setLineDash(dash ?? []); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]);
    };
    for (const points of spec.lines ?? []) line(points, spec.accent ?? p.routeLine, 3);
    for (const route of routesOf(spec)) {
      const { path: points, schematic } = routePath(route, spec);
      ctx.globalAlpha = s.traveler ? .38 : 1;
      line(points, route.color ?? spec.accent ?? p.routeLine, 3, schematic ? [1, 7] : undefined);
      ctx.globalAlpha = 1;
    }
    if (s.traveler) line(s.traveler.done, p.arcEnd, 4);

    const pill = (text: string, x: number, y: number, strong: boolean) => {
      ctx.font = (strong ? '700 ' : '600 ') + '13px ' + FONT;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.strokeStyle = p.labelHalo; ctx.lineWidth = 4; ctx.strokeText(text, x, y);
      ctx.fillStyle = p.mode === 'dark' ? '#f0f6fa' : '#14262f'; ctx.fillText(text, x, y);
    };
    for (const { anchor, members } of groups) {
      const { x, y, marker } = anchor, active = marker.id === s.selected;
      if (members.length > 1) {
        const r = Math.min(24, 13 + Math.log2(members.length) * 1.8);
        ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.fillStyle = p.pinCity + '40'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = p.pinCity; ctx.fill(); ctx.strokeStyle = p.pinStroke; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = inkOn(p.pinCity); ctx.font = '700 12px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(members.length), x, y + .5);
        continue;
      }
      const r = paintPin(ctx, surface, { x, y, marker, active, number: order.get(marker.id), accent: spec.accent, palette: p });
      if (!r) continue;
      if (spec.labels === false && !active) continue;
      const text = marker.label.length > 34 ? marker.label.slice(0, 33) + '…' : marker.label;
      ctx.font = '600 13px ' + FONT;
      const w = ctx.measureText(text).width;
      // Try right, left, below, above. Hide the name rather than cover another object.
      const spots = [[x + r + 6, y - 9], [x - r - 6 - w, y - 9], [x - w / 2, y + r + 4], [x - w / 2, y - r - 22]]
        .map(([bx, by]): Box => [bx - 2, by, bx + w + 2, by + 18]).filter(b => b[0] > 0 && b[2] < width && free(b));
      const box = spots.find(offTrail) ?? spots[0];
      if (box) { boxes.push(box); pill(text, box[0] + 2, box[1] + 9, active); }
    }
    if (s.traveler) {
      const at = projectedPoint(projection, mode, f.view, ...s.traveler.point);
      if (at) {
        const { icon, picture, bearing, point: [lng, lat] } = s.traveler;
        // A short step along the bearing gives the heading on this projection.
        const b = bearing * Math.PI / 180, step = .01;
        const next = projectedPoint(projection, mode, f.view, lng + step * Math.sin(b) / Math.max(.05, Math.cos(lat * Math.PI / 180)), lat + step * Math.cos(b));
        paintTraveler(ctx, surface, { ...at, dx: next ? next.x - at.x : 0, dy: next ? next.y - at.y : -1, icon, picture, palette: p });
      }
    }
  }

  function contextLabels(ctx: CanvasRenderingContext2D, s: Scene, f: Frame, projection: GeoProjection, atlas: Atlas, boxes: Box[], free: (b: Box) => boolean) {
    const p = s.palette, scale = f.view.scale;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = p.labelHalo;
    const put = (text: string, lng: number, lat: number, font: string, dot: boolean, alpha: number) => {
      const at = projectedPoint(projection, modeOf(f), f.view, lng, lat);
      if (!at || at.x < 0 || at.y < 0 || at.x > f.width || at.y > f.height) return false;
      ctx.font = font;
      const w = ctx.measureText(text).width, y = at.y + (dot ? 11 : 0), box: Box = [at.x - w / 2 - 5, y - 9, at.x + w / 2 + 5, y + 9];
      if (box[0] < 0 || box[2] > f.width || !free(box) || (dot && !free([at.x - 3, at.y - 3, at.x + 3, at.y + 3]))) return false;
      boxes.push(box); ctx.globalAlpha = alpha; ctx.lineWidth = 3.5; ctx.strokeText(text, at.x, y); ctx.fillStyle = p.labelText; ctx.fillText(text, at.x, y);
      if (dot) { ctx.beginPath(); ctx.arc(at.x, at.y, 2.2, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      return true;
    };
    // Skip far places before projecting them. There are thousands of rows.
    const reachDeg = reach(projection, f) * 57.3 + 1, tall = f.view.rotLat;
    const near = (lng: number, lat: number) => reachDeg > 90 || (Math.abs(lat - tall) < reachDeg && geoDistance([f.view.rotLng, tall], [lng, lat]) * 57.3 < reachDeg);
    const small: Atlas['labels'] = [];
    if (scale < 60) for (const l of (s.atlas ?? atlas).labels) {
      if (l.size * scale * scale < .006) { small.push(l); continue; }
      if (near(...l.at)) put(l.name, ...l.at, '600 ' + (scale > 4 && l.size * scale * scale > .1 ? 13 : 11) + 'px ' + FONT, false, .72);
    }
    // Country values are read against country names. City names would only cover the colors.
    if (s.context && !s.spec.values) {
      const least = 7e6 / scale ** 1.5, max = f.width < 600 ? 26 : 90;
      let shown = 0;
      const city = ([name, lng, lat, , capital]: NonNullable<Scene['context']>[number]) => {
        // A marker already names this place.
        if (!near(lng, lat) || s.spec.markers.some(m => Math.abs(m.coordinates[0] - lng) < .12 && Math.abs(m.coordinates[1] - lat) < .12)) return;
        if (put(name, lng, lat, (capital ? '700 ' : '500 ') + '11.5px ' + FONT, true, .85)) { shown++; return; }
        const at = capital && projectedPoint(projection, modeOf(f), f.view, lng, lat);
        // Without room for the name a capital keeps its dot.
        if (at && free([at.x - 3, at.y - 3, at.x + 3, at.y + 3])) { ctx.beginPath(); ctx.arc(at.x, at.y, 2, 0, 7); ctx.globalAlpha = .6; ctx.fillStyle = p.labelText; ctx.fill(); ctx.globalAlpha = 1; }
      };
      for (const row of capitals(s.context)) if (scale >= 3.5 || row[3] >= least / (scale < 1.5 ? 4 : 12)) city(row);
      for (const rows of [s.context, scale > 9 ? s.towns ?? [] : []]) for (const row of rows) {
        if (shown >= max || row[3] < least) break;
        if (!row[4]) city(row);
      }
    }
    // Island states and microstates come last so that they never replace a neighbouring capital.
    if (scale >= 3.5) for (const l of small) if (near(...l.at)) {
      const at = projectedPoint(projection, modeOf(f), f.view, ...l.at);
      const above = at && projection.invert?.([at.x, at.y - 13]);
      if (!put(l.name, ...l.at, '600 11px ' + FONT, false, .72) && above) put(l.name, ...above, '600 11px ' + FONT, false, .72);
    }
  }

  function heatmap(ctx: CanvasRenderingContext2D, points: Placed[], width: number, height: number, colors: string[]) {
    const r = Math.max(40, Math.min(92, width / 11));
    // Scale by the busiest cell so 20 and 2,000 points both show their structure.
    const weigh = heatWeights(points.map(q => q.marker)), cells = new Map<string, number>();
    points.forEach(({ x, y }, i) => { const k = Math.floor(x / r) + ':' + Math.floor(y / r); cells.set(k, (cells.get(k) ?? 0) + weigh[i]); });
    const strength = Math.max(.02, Math.min(.55, 1.1 / Math.max(.001, ...cells.values())));
    surface.heat(ctx, points.map(({ x, y }, i) => ({ x, y, strength: strength * weigh[i] })).filter(q => q.strength), r, width, height, colors);
  }

  return {
    draw,
    locate: (x, y, f) => unprojectPassport(x, y, f.view, f.width, f.height, modeOf(f)),
    hit(x, y, f): Target | undefined {
      let best: Target | undefined, near = 22;
      for (const { anchor: a, members } of groups) {
        // A wide pin is hit anywhere on its text.
        const d = Math.hypot(Math.max(0, Math.abs(a.x - x) - (members.length > 1 ? 0 : Math.max(0, (a.half ?? 0) - 14))), a.y - y);
        if (d >= near) continue;
        near = d;
        const [lng, lat] = a.marker.coordinates;
        best = members.length > 1 ? { id: 'cluster:' + a.id, kind: 'cluster', lng, lat, count: members.length, name: members.length + ' places' }
          : { id: a.id, kind: 'marker', lng, lat, name: a.marker.label };
      }
      if (best) return best;
      const { spec, atlas } = scene(), codes = Object.keys(spec.values ?? {});
      if (!codes.length) return;
      const point = unprojectPassport(x, y, f.view, f.width, f.height, modeOf(f));
      const area = point && pieceAt(codes.some(c => c.startsWith('PT-')) ? districtPieces() : (atlas ?? coarseAtlas()).pieces, [point.lng, point.lat]);
      const value = area && spec.values![area.id];
      return area && point ? { id: area.id, kind: 'area', ...point, name: area.name + ' · ' + (value ?? 'no data') } : undefined;
    },
  };
}

function browserSurface(): Surface {
  const glyphs = new Map<string, Path2D>();
  let field: { canvas: HTMLCanvasElement; lut: Uint8ClampedArray; colors: string } | undefined;
  return {
    glyph(data) {
      let path = glyphs.get(data);
      if (!path) glyphs.set(data, path = new Path2D(data));
      return path;
    },
    heat(ctx, spots, radius, width, height, colors) {
      if (field?.colors !== colors.join()) {
        const strip = document.createElement('canvas'); strip.width = 256; strip.height = 1;
        const c = strip.getContext('2d')!, g = c.createLinearGradient(0, 0, 256, 0);
        colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
        c.fillStyle = g; c.fillRect(0, 0, 256, 1);
        field = { colors: colors.join(), canvas: document.createElement('canvas'), lut: c.getImageData(0, 0, 256, 1).data };
      }
      // Half resolution is enough for a blurred field.
      const { canvas, lut } = field!, w = Math.ceil(width / 2), h = Math.ceil(height / 2), r = radius / 2;
      canvas.width = w; canvas.height = h;
      const c = canvas.getContext('2d', { willReadFrequently: true })!;
      for (const { x, y, strength } of spots) {
        const g = c.createRadialGradient(x / 2, y / 2, 0, x / 2, y / 2, r);
        g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(x / 2 - r, y / 2 - r, r * 2, r * 2);
      }
      const image = c.getImageData(0, 0, w, h), d = image.data;
      for (let i = 3; i < d.length; i += 4) {
        const a = d[i];
        if (!a) continue;
        d[i - 3] = lut[a * 4]; d[i - 2] = lut[a * 4 + 1]; d[i - 1] = lut[a * 4 + 2]; d[i] = Math.min(215, a * 2.2);
      }
      c.putImageData(image, 0, 0);
      ctx.drawImage(canvas, 0, 0, width, height);
    },
  };
}
