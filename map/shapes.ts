import { geoEqualEarthRaw, geoMercatorRaw, type GeoProjection } from 'd3-geo';
import type { GlobeView } from '../engine/personal';

/** The part of a canvas context, or of a path builder, that outlines need. */
export interface Pen { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void }
type Ring = readonly (readonly number[])[];

const RAD = Math.PI / 180;
const wrap = (n: number) => n - 360 * Math.floor((n + 180) / 360);

/**
 * Outlines prepared once, so that a frame needs only additions and multiplications.
 * General projection code calls trigonometry for every point and every frame, which a phone cannot keep up with.
 */
export interface Shape {
  /** Start of each ring in the point arrays, plus the end. */
  at: number[];
  x: Float64Array; y: Float64Array; z: Float64Array;
  /** Longitude without jumps, in degrees from the first point. */
  lng: Float64Array; lat: Float64Array;
  /** Equal Earth: width factor and height of each point. Mercator: height. */
  wide: Float64Array; high: Float64Array; merc: Float64Array;
  origin: number; min: number; max: number;
  /** Goes around a pole. It has no plain outline on a flat map. */
  polar: boolean;
}
export function shapeOf(rings: readonly Ring[]): Shape {
  const n = rings.reduce((sum, r) => sum + r.length, 0), make = () => new Float64Array(n);
  const s: Shape = { at: [0], x: make(), y: make(), z: make(), lng: make(), lat: make(), wide: make(), high: make(), merc: make(), origin: rings[0]?.[0]?.[0] ?? 0, min: Infinity, max: -Infinity, polar: false };
  let i = 0;
  for (const ring of rings) {
    let last = s.origin, sum = 0;
    ring.forEach(([lng, lat], k) => {
      const l = lng * RAD, p = lat * RAD, c = Math.cos(p);
      s.x[i] = c * Math.cos(l); s.y[i] = c * Math.sin(l); s.z[i] = Math.sin(p);
      sum = k ? sum + wrap(lng - last) : wrap(lng - s.origin);
      last = lng;
      s.lng[i] = sum; s.lat[i] = lat;
      s.min = Math.min(s.min, sum); s.max = Math.max(s.max, sum);
      const [w, h] = geoEqualEarthRaw(1, p);
      s.wide[i] = w * RAD; s.high[i] = h;
      s.merc[i] = geoMercatorRaw(0, Math.max(-85.0511, Math.min(85.0511, lat)) * RAD)[1];
      i++;
    });
    if (ring.length > 2 && Math.abs(s.lng[i - 1] - s.lng[s.at[s.at.length - 1]]) > 180) s.polar = true;
    s.at.push(i);
  }
  return s;
}

const cache = new WeakMap<object, Shape>();
export function shapeFor(key: object, rings: () => readonly Ring[]): Shape {
  let shape = cache.get(key);
  if (!shape) cache.set(key, shape = shapeOf(rings()));
  return shape;
}

/** One camera for many shapes. Matches passportProjection for the same view. */
export function lens(projection: GeoProjection, globe: boolean, view: GlobeView) {
  const k = projection.scale(), [tx, ty] = projection.translate();
  const l = view.rotLng * RAD, p = view.rotLat * RAD, cl = Math.cos(l), sl = Math.sin(l), cp = Math.cos(p), sp = Math.sin(p);
  const mercator = view.flat === 'mercator';
  const middle = !view.centerFlat ? 0 : mercator ? geoMercatorRaw(0, Math.max(-85.0511, Math.min(85.0511, view.rotLat)) * RAD)[1] : geoEqualEarthRaw(0, p)[1];
  // Points closer than this to the last one do not change the picture.
  const step = .75 * .75;

  /** Add the outline. Returns false when this shape needs the general projection, for example across the map edge. */
  return (pen: Pen, s: Shape, closed = true): boolean => {
    if (!globe) {
      const shift = wrap(s.origin - view.rotLng);
      if (s.polar || shift + s.min < -180 || shift + s.max > 180) return false;
      const high = mercator ? s.merc : s.high;
      for (let r = 0; r + 1 < s.at.length; r++) {
        let px = Infinity, py = Infinity;
        for (let i = s.at[r], end = s.at[r + 1]; i < end; i++) {
          const X = tx + k * (shift + s.lng[i]) * (mercator ? RAD : s.wide[i]), Y = ty - k * (high[i] - middle);
          if (px === Infinity) pen.moveTo(X, Y);
          else if ((X - px) ** 2 + (Y - py) ** 2 < step && i + 1 < end) continue;
          else pen.lineTo(X, Y);
          px = X; py = Y;
        }
        if (closed) pen.closePath();
      }
      return true;
    }
    for (let r = 0; r + 1 < s.at.length; r++) {
      const from = s.at[r], end = s.at[r + 1];
      let seen = false;
      if (closed) {
        for (let i = from; i < end && !seen; i++) seen = cp * (cl * s.x[i] + sl * s.y[i]) + sp * s.z[i] > 0;
        if (!seen) continue;
      }
      let px = Infinity, py = Infinity, down = false;
      for (let i = from; i < end; i++) {
        const f = cl * s.x[i] + sl * s.y[i], depth = cp * f + sp * s.z[i];
        let u = cl * s.y[i] - sl * s.x[i], v = cp * s.z[i] - sp * f;
        if (depth <= 0) {
          // A line stops at the horizon. An area follows it: its hidden coast is pushed out to the edge of the disc.
          if (!closed) { down = false; continue; }
          const d = Math.hypot(u, v) || 1; u /= d; v /= d;
        }
        const X = tx + k * u, Y = ty - k * v;
        if (!down) { pen.moveTo(X, Y); down = true; }
        else if ((X - px) ** 2 + (Y - py) ** 2 < step && i + 1 < end) continue;
        else pen.lineTo(X, Y);
        px = X; py = Y;
      }
      if (closed) pen.closePath();
    }
    return true;
  };
}

/** Meridians and parallels every ten degrees, like geoGraticule10. */
export const GRID = (() => {
  let made: Shape[] | undefined;
  return () => made ??= [
    ...Array.from({ length: 36 }, (_, i) => { const lng = i * 10 - 180, top = lng % 90 ? 80 : 90; return Array.from({ length: top / 2 + 1 }, (_, j) => [lng, j * 4 - top]); }),
    // Two halves, so that the edge of a flat map cuts at most one of them.
    ...Array.from({ length: 17 }, (_, i) => i * 10 - 80).flatMap(lat => Array.from({ length: 12 }, (_, h) => Array.from({ length: 11 }, (_, j) => [h * 30 - 180 + j * 3, lat]))),
  ].map(line => shapeOf([line]));
})();
