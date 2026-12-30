/**
 * DOM-free, React Native / Expo / Metro safe entrypoint for @hiai-gg/newmap.
 * Contains pure geodesic, globe-spin, clustering, and orthographic projection helpers.
 * Zero window, document, SVG, or HTMLCanvasElement references.
 */
export {
  EARTH_RADIUS_KM,
  geodesicDistanceKm,
  geodesicAzimuthDeg,
  geodesicLine,
  geodesicMeasure,
  densifyRoute,
  type GeodesicMeasure,
} from './engine/geodesic';

export {
  SPIN_YAW_PER_TICK,
  DRAG_SENSITIVITY,
  applySpinYaw,
  applyDragRotate,
  spinIntentAfterDrag,
  spinIntentAfterLeaveOrthographic,
  type SpinIntent,
  type GlobeRotate,
} from './engine/globe-spin';

export {
  clusterPins,
  screenClusters,
  heatWeights,
  type MapPin,
  type PinCluster,
} from './map/cluster';

export type { LonLat } from './engine/geo';

import { version as release } from './package.json';
/** Same value as the package version. */
export const version: string = release;

const DEG = Math.PI / 180;

export interface OrthographicPoint {
  x: number;
  y: number;
  z: number;
  visible: boolean;
}

/** Wraps longitude into (-180, 180]. */
export function normalizeLongitude(lng: number): number {
  const out = (((lng + 180) % 360) + 360) % 360 - 180;
  return out === -180 ? 180 : out;
}

/** Clamps latitude safely away from the poles to prevent gimbal lock. */
export function clampLatitude(lat: number, maxDeg = 78): number {
  return Math.max(-maxDeg, Math.min(maxDeg, lat));
}

/**
 * Pure orthographic projection for native Canvas / Skia 3D globes.
 * WGS-84 longitude/latitude in degrees; screen origin at top-left.
 */
export function projectOrthographicPoint(
  lng: number,
  lat: number,
  rotLng: number,
  rotLat: number,
  cx: number,
  cy: number,
  radius: number,
): OrthographicPoint {
  const lambda = (lng - rotLng) * DEG;
  const phi = lat * DEG;
  const phi0 = rotLat * DEG;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);
  const cosL = Math.cos(lambda);
  const nx = cosPhi * Math.sin(lambda);
  const ny = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosL;
  const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosL;
  return {
    x: cx + nx * radius,
    y: cy - ny * radius,
    z,
    visible: z > 0,
  };
}

/**
 * Projects a backside coordinate onto the visible horizon limb circle
 * so polygon coastlines wrap cleanly around the sphere without streaking.
 */
export function projectOrthographicLimb(
  lng: number,
  lat: number,
  rotLng: number,
  rotLat: number,
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number } {
  const lambda = (lng - rotLng) * DEG;
  const phi = lat * DEG;
  const phi0 = rotLat * DEG;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);
  const nx = cosPhi * Math.sin(lambda);
  const ny = cosPhi0 * sinPhi - sinPhi0 * cosPhi * Math.cos(lambda);
  const len = Math.hypot(nx, ny) || 1;
  return {
    x: cx + (nx / len) * radius,
    y: cy - (ny / len) * radius,
  };
}
