import { geoDistance } from 'd3-geo';
import { passportProjection, unprojectPassport, type FlatProjection, type GlobeView } from '../engine/personal';
import { distanceKm, type Point } from '../layers';
import type { MapSpec } from '../spec';
import { coarseAtlas, pieceAt } from './atlas';
import { TRAVEL_BY_MODE } from './icons';
import { routePath, routesOf, visibleMarkers } from './overview';
import { track } from './routing';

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

/** The area in view: west, south, east, north. Null on a globe that shows space around it. */
export function viewBounds(view: GlobeView, globe: boolean, width: number, height: number): [number, number, number, number] | null {
  const wrap = (n: number) => n - 360 * Math.floor((n + 180) / 360);
  let west = 0, east = 0, south = 90, north = -90;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const at = unprojectPassport(width * i / 8, height * j / 8, view, width, height, globe ? 'orthographic' : 'equalEarth');
    if (!at) { if (globe) return null; continue; }
    const d = wrap(at.lng - view.rotLng);
    west = Math.min(west, d); east = Math.max(east, d); south = Math.min(south, at.lat); north = Math.max(north, at.lat);
  }
  if (south > north) return null;
  return east - west > 350 ? [-180, south, 180, north] : [wrap(view.rotLng + west), south, wrap(view.rotLng + east), north];
}

/** The whole journey of a map: one path, where each stop lies on it, and what moves along each leg. */
export function timelineOf(spec: MapSpec) {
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
