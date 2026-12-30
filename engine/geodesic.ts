import type { LonLat } from './geo';

/** IUGG mean Earth radius. Distances are spherical WGS-84, not ellipsoidal Vincenty. */
export const EARTH_RADIUS_KM = 6371.0088;

function toRad(d: number) {
  return (d * Math.PI) / 180;
}
function toDeg(r: number) {
  return (r * 180) / Math.PI;
}

function angularDistanceRad(a: LonLat, b: LonLat): number {
  const lat1 = toRad(a[1]);
  const lon1 = toRad(a[0]);
  const lat2 = toRad(b[1]);
  const lon2 = toRad(b[0]);
  return (
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((lat2 - lat1) / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2,
      ),
    )
  );
}

export function geodesicDistanceKm(a: LonLat, b: LonLat): number {
  return angularDistanceRad(a, b) * EARTH_RADIUS_KM;
}

/** Initial geodesic azimuth, degrees clockwise from north (−180…180). */
export function geodesicAzimuthDeg(a: LonLat, b: LonLat): number {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLon = toRad(b[0] - a[0]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return toDeg(Math.atan2(y, x));
}

export type GeodesicMeasure = {
  from: LonLat;
  to: LonLat;
  distanceKm: number;
  azimuthDeg: number;
  path: LonLat[];
  datum: string;
};

export function geodesicMeasure(a: LonLat, b: LonLat, steps = 32): GeodesicMeasure {
  return {
    from: a,
    to: b,
    distanceKm: geodesicDistanceKm(a, b),
    azimuthDeg: geodesicAzimuthDeg(a, b),
    path: geodesicLine(a, b, steps),
    datum: 'WGS-84 sphere R=6371.0088 km',
  };
}

/** Spherical interpolation so routes stay geodesic on Equal Earth / globe. */
export function geodesicLine(a: LonLat, b: LonLat, steps = 32): LonLat[] {
  const lat1 = toRad(a[1]);
  const lon1 = toRad(a[0]);
  const lat2 = toRad(b[1]);
  const lon2 = toRad(b[0]);
  const d = angularDistanceRad(a, b);
  if (d < 1e-9) return [a, b];
  const out: LonLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    out.push([toDeg(Math.atan2(y, x)), toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
  }
  return out;
}

export function densifyRoute(coordinates: LonLat[], stepsPerLeg = 24): LonLat[] {
  if (coordinates.length < 2) return coordinates;
  const pts: LonLat[] = [];
  for (let i = 0; i < coordinates.length - 1; i++) {
    const seg = geodesicLine(coordinates[i], coordinates[i + 1], stepsPerLeg);
    if (i > 0) seg.shift();
    pts.push(...seg);
  }
  return pts;
}
