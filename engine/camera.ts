import type { ProjectionKey } from './constants';
import type { GlobeRotate } from './globe-spin';

export type LookAtCamera = {
  lon: number;
  lat: number;
  projection: ProjectionKey;
  flip: boolean;
  /** d3.geo rotation that puts [lon, lat] on the visual center. */
  rotate: GlobeRotate;
  angle: number;
  center: [number, number];
};

export function clampLon(lon: number): number {
  if (!Number.isFinite(lon)) return 0;
  if (lon >= -180 && lon <= 180) return lon;
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function clampLat(lat: number): number {
  if (!Number.isFinite(lat)) return 0;
  return Math.max(-90, Math.min(90, lat));
}

export function parseLon(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < -180 || n > 180) return null;
  return n;
}

export function parseLat(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < -90 || n > 90) return null;
  return n;
}

/** WGS-84 [lon, lat] in degrees, or null when either component is missing/out of range. */
export function parseWgs84Pair(lon: unknown, lat: unknown): [number, number] | null {
  const λ = parseLon(lon);
  const φ = parseLat(lat);
  if (λ == null || φ == null) return null;
  return [λ, φ];
}

export function requireWgs84Pair(lon: unknown, lat: unknown): [number, number] {
  const pair = parseWgs84Pair(lon, lat);
  if (!pair) {
    throw new Error('lon and lat must be WGS-84 degrees (lon -180…180, lat -90…90)');
  }
  return pair;
}

/** Globe: yaw/pitch to the point. Planar maps: recenter the meridian only. */
export function lookAtCamera(
  lon: number,
  lat: number,
  projection: ProjectionKey,
  flip = false,
): LookAtCamera {
  const λ = clampLon(lon);
  const φ = clampLat(lat);
  const rotate: GlobeRotate = projection === 'orthographic' ? [-λ, -φ, 0] : [-λ, 0, 0];
  return {
    lon: λ,
    lat: φ,
    projection,
    flip,
    rotate,
    angle: flip ? 180 : 0,
    center: [λ, φ],
  };
}
