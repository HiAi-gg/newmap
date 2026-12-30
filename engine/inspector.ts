import { lookAtCamera, parseLat, parseLon, type LookAtCamera } from './camera';
import { distortionReadout } from './distortion';
import { geodesicMeasure, type GeodesicMeasure } from './geodesic';
import type { LonLat } from './geo';
import { isProjection, isTier } from './query';
import { defaultProjection,defaultTier } from './constants';

function coordPair(raw: unknown, lonKey?: unknown, latKey?: unknown): LonLat | null {
  if (typeof raw === 'string' && raw.includes(',')) {
    const [a, b] = raw.split(',');
    const lon = parseLon(a);
    const lat = parseLat(b);
    if (lon != null && lat != null) return [lon, lat];
  }
  if (Array.isArray(raw) && raw.length >= 2) {
    const lon = parseLon(raw[0]);
    const lat = parseLat(raw[1]);
    if (lon != null && lat != null) return [lon, lat];
  }
  const lon = parseLon(lonKey);
  const lat = parseLat(latKey);
  if (lon != null && lat != null) return [lon, lat];
  return null;
}

export function measureFromArgs(args: Record<string, unknown>): GeodesicMeasure {
  const from = coordPair(args.from, args.fromLon ?? args.lon1, args.fromLat ?? args.lat1);
  const to = coordPair(args.to, args.toLon ?? args.lon2, args.toLat ?? args.lat2);
  if (!from || !to) throw new Error('from and to WGS-84 [lon,lat] required');
  const steps = typeof args.steps === 'number' && args.steps > 1 ? Math.min(180, Math.floor(args.steps)) : 32;
  return geodesicMeasure(from, to, steps);
}

export function lookAtFromArgs(args: Record<string, unknown>): LookAtCamera {
  const pair = coordPair(args.center, args.lon, args.lat);
  if (!pair) throw new Error('lon and lat required');
  const projection = isProjection(args.projection) ? args.projection : defaultProjection;
  return lookAtCamera(pair[0], pair[1], projection, args.flip === true || args.flip === '1');
}

export function distortionFromArgs(args: Record<string, unknown>) {
  const projection = isProjection(args.projection) ? args.projection : defaultProjection;
  const tier = isTier(args.tier) ? args.tier : defaultTier;
  const pair = coordPair(args.center, args.lon, args.lat);
  const lon = pair?.[0];
  const lat = pair?.[1];
  return { projection, tier, ...distortionReadout(projection, tier, lon, lat) };
}
