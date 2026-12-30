import type { GlobeView } from '../engine/personal';
import { passportProjection, unprojectPassport } from '../engine/personal';

export type Overview = 'globe' | 'map';
export type Quality = 'full' | 'light' | 'flat';
export type ScreenAnchor = { x: number; y: number; width: number; height: number };
const rad = Math.PI / 180;
const wrap = (n: number) => n - 360 * Math.floor((n + 180) / 360);
const clamp = (n: number) => Math.min(1, Math.max(-1, n));

/** Measure continuous gestures, never the gap between taps or background frames.
 * Only step down during the lifetime of a view to avoid oscillating renderers. */
export class GlobeQuality {
  private last = 0;
  private intervals: number[] = [];
  constructor(public level: Quality = 'full') {}
  resetSampling() {
    this.intervals.length = 0;
    this.last = 0;
  }
  frame(time: number) {
    if (this.level === 'flat') return this.level;
    const dt = time - this.last;
    if (!this.last || dt <= 0 || dt > 250) this.resetSampling();
    else this.intervals.push(dt);
    this.last = time;
    if (this.intervals.length === 30) {
      // Ignore isolated stalls when tiles or textures arrive.
      const threshold = this.level === 'full' ? 26 : 38;
      if (this.intervals.filter(ms => ms > threshold).length >= 20) {
        this.level = this.level === 'full' ? 'light' : 'flat';
      }
      this.intervals.length = 0;
    }
    return this.level;
  }
}

export const fieldOfView = 38;
// Fit the entire globe along the shorter axis. Rendering, picking and
// street handoff share this focal length in CSS pixels.
export function globeFocal(width: number, height: number) {
  return Math.min(width, height) * .46 / Math.tan(fieldOfView * rad / 2);
}

export function zoomBetween(start: number, end: number, elapsed: number, duration: number) {
  if (elapsed >= duration || duration <= 0) return end;
  if (elapsed <= 0) return start;
  const t = 1 - (1 - elapsed / duration) ** 3;
  return start * (end / start) ** t;
}

export function cameraDistance(scale: number) {
  // Keep the near plane outside the sphere at every supported zoom.
  return Math.max(1.16, 3.25 / Math.pow(Math.max(.75, Math.min(6.5, scale)), .55));
}

/** Camera ray / unit sphere intersection in view coordinates, before rotation. */
function spherePoint(anchor: ScreenAnchor, scale: number) {
  const d = cameraDistance(scale);
  const k = 1 / globeFocal(anchor.width, anchor.height);
  const dx = (anchor.x - anchor.width / 2) * k;
  const dy = (anchor.height / 2 - anchor.y) * k;
  const a = 1 + dx * dx + dy * dy;
  const delta = d * d - a * (d * d - 1);
  if (delta < 0) return null;
  const t = (d - Math.sqrt(delta)) / a;
  return { x: dx * t, y: dy * t, z: d - t };
}

export function sphereLocation(view: GlobeView, anchor: ScreenAnchor) {
  const v = spherePoint(anchor, view.scale);
  if (!v) return null;
  const pitch = view.rotLat * rad;
  return {
    lat: Math.asin(clamp(v.y * Math.cos(pitch) + v.z * Math.sin(pitch))) / rad,
    lng: wrap(view.rotLng + Math.atan2(v.x, v.z * Math.cos(pitch) - v.y * Math.sin(pitch)) / rad),
  };
}

/** Keep the same geographic point under a moving pinch midpoint / cursor. */
export function anchoredZoom(view: GlobeView, scale: number, from: ScreenAnchor, to: ScreenAnchor, mode: 'three' | 'map' | 'globe') {
  const next = { ...view, scale };
  if (from.height < 24 || from.width < 24) return next;
  if (mode === 'map') {
    const point = unprojectPassport(from.x, from.y, view, from.width, from.height, 'equalEarth');
    if (!point) return next;
    const proj = passportProjection('equalEarth', to.width, to.height, next);
    const midX = to.width / 2;
    const center = proj([next.rotLng, point.lat]);
    if (!center) return next;
    // Equal Earth's x scale depends on the latitude of the point, not the camera.
    const delta = proj.invert?.([to.x, center[1]]);
    const newCenter = proj.invert?.([midX, center[1] + to.height / 2 - to.y]);
    if (delta && Number.isFinite(delta[0])) next.rotLng = wrap(point.lng - wrap(delta[0] - next.rotLng));
    if (view.centerFlat && newCenter && Number.isFinite(newCenter[1])) next.rotLat = Math.max(-89, Math.min(89, newCenter[1]));
    return next;
  }
  const point = mode === 'three' ? sphereLocation(view, from)
    : unprojectPassport(from.x, from.y, view, from.width, from.height, 'orthographic');
  const radius = (Math.min(to.width, to.height) / 2 - 12) * scale;
  const x = (to.x - to.width / 2) / radius;
  const y = (to.height / 2 - to.y) / radius;
  const v = mode === 'three' ? spherePoint(to, scale) : { x, y, z: Math.sqrt(1 - x*x - y*y) };
  if (!point || !v || !Number.isFinite(v.z)) return next;
  const alpha = Math.atan2(v.y, v.z);
  const beta = Math.asin(clamp(Math.sin(point.lat * rad) / Math.hypot(v.y, v.z)));
  const lat = [(beta - alpha) / rad, wrap((Math.PI - beta - alpha) / rad)]
    .filter(n => Math.abs(n) <= 90)
    .sort((a,b) => Math.abs(a - view.rotLat) - Math.abs(b - view.rotLat))[0];
  if (lat === undefined) return next;
  next.rotLat = lat;
  next.rotLng = wrap(point.lng - Math.atan2(v.x, v.z * Math.cos(lat * rad) - v.y * Math.sin(lat * rad)) / rad);
  return next;
}

export function streetExit(origin: Overview, scale: number, flatOnly: boolean) {
  return { mode: flatOnly ? 'map' as const : origin, scale };
}

/** Match the pixel scale at the centre when switching to Web Mercator.
 * MapLibre zoom zero has a 512px wide projected world. */
export function streetZoom(view: GlobeView, mode: Overview, width: number, height: number, max = 7) {
  const globeWidth = 2 * Math.PI * globeFocal(width, height) * Math.cos(view.rotLat * rad) /
    (cameraDistance(view.scale) - 1);
  const equalEarth = passportProjection('equalEarth', width, height, view);
  const x = equalEarth([view.rotLng + 1, view.rotLat])?.[0] ?? width / 2;
  const pixels = mode === 'map' ? Math.abs(x - width / 2) * 360 : globeWidth;
  return Math.max(1, Math.min(max, Math.log2(pixels / 512)));
}


/** Allow intermittent tile errors. A successful tile ends the failure streak. */
export class TileHealth {
  private failures = 0;
  loaded() { this.failures = 0; }
  failed() { return ++this.failures >= 3; }
}

// A surface point on the unit sphere faces the camera iff n · (camera - n) > 0.
// Shrink markers through the final strip to avoid popping during rotation.
export function horizonScale(worldZ: number, distance: number): number {
  const t = Math.max(0, Math.min(1, (worldZ - 1 / distance) / 0.09));
  return t * t * (3 - 2 * t);
}
