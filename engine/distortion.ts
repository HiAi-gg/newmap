import * as d3 from 'd3';
import { localMercatorGain, SCALE_TIERS, UN_TRUE_AREAS, type InspectKey, type ProjectionKey, type TierKey } from './constants';

export type DistortionReadout = {
  lon: number;
  lat: number;
  kArea: number;
  omegaDeg: number;
  a: number;
  b: number;
  kAreaLabel: string;
  areaAccuracyPct: number;
  areaAccuracyLabel: string;
  shapeLabel: string;
  shapeBarPct: number;
  shapeBarClass: 'emerald' | 'sky' | 'rose';
  mercatorGainPct: number;
  mercatorLabel: string;
  mercatorBarPct: number;
  mercatorBarClass: 'emerald' | 'sky' | 'rose';
  scaleRatio: string;
  cellSize: string;
  tierLabel: string;
  kmSpan: number;
};

export type TissotSample = {
  lon: number;
  lat: number;
  kArea: number;
  h: number;
  k: number;
  a: number;
  b: number;
  omegaDeg: number;
};

function buildProjection(key: ProjectionKey): d3.GeoProjection {
  const scale = 200;
  if (key === 'orthographic') {
    return d3.geoOrthographic().scale(scale).translate([0, 0]).clipAngle(90).precision(0.1);
  }
  if (key === 'mercator') {
    return d3.geoMercator().scale(scale).translate([0, 0]).precision(0.1);
  }
  return d3.geoEqualEarth().scale(scale).translate([0, 0]).precision(0.1);
}

export function tissotAt(projection: ProjectionKey, lon: number, lat: number): TissotSample | null {
  const clampedLat = Math.max(-89.5, Math.min(89.5, lat));
  const proj = buildProjection(projection);
  const R = proj.scale();
  const φ = (clampedLat * Math.PI) / 180;
  const cosφ = Math.cos(φ);
  if (Math.abs(cosφ) < 1e-6) return null;
  const d = 0.05;
  const p0 = proj([lon, clampedLat]);
  const pλ = proj([lon + d, clampedLat]);
  const pφ = proj([lon, clampedLat + d]);
  if (!p0 || !pλ || !pφ) return null;
  const dλ = (d * Math.PI) / 180;
  const dφ = (d * Math.PI) / 180;
  const dxdλ = (pλ[0] - p0[0]) / dλ;
  const dydλ = (pλ[1] - p0[1]) / dλ;
  const dxdφ = (pφ[0] - p0[0]) / dφ;
  const dydφ = (pφ[1] - p0[1]) / dφ;
  const jacobian = dxdλ * dydφ - dydλ * dxdφ;
  const kArea = Math.abs(jacobian) / (R * R * Math.abs(cosφ));
  if (!Number.isFinite(kArea) || kArea <= 0) return null;
  const h = Math.hypot(dxdφ, dydφ) / R;
  const k = Math.hypot(dxdλ, dydλ) / (R * Math.abs(cosφ));
  const p = h * h + k * k;
  const disc = Math.max(0, p * p - 4 * kArea * kArea);
  const a = Math.sqrt((p + Math.sqrt(disc)) / 2);
  const b = a > 1e-12 ? kArea / a : 0;
  const omegaDeg = (2 * Math.asin(Math.min(1, Math.abs(a - b) / Math.max(a + b, 1e-12)))) * (180 / Math.PI);
  return { lon, lat: clampedLat, kArea, h, k, a, b, omegaDeg };
}

export function areaAccuracyPct(kArea: number): number {
  if (!Number.isFinite(kArea) || kArea <= 0) return 0;
  return 100 * Math.min(kArea, 1 / kArea);
}

export function mercatorAreaGainPct(kArea: number): number {
  if (!Number.isFinite(kArea) || kArea < 1) return 0;
  return (kArea - 1) * 100;
}

function formatKArea(n: number): string {
  if (n >= 10) return n.toFixed(2);
  return n.toFixed(3);
}

function formatOmega(n: number): string {
  if (n < 1) return n.toFixed(2);
  if (n < 10) return n.toFixed(1);
  return n.toFixed(0);
}

function barClassForGain(pct: number): 'emerald' | 'sky' | 'rose' {
  if (pct < 25) return 'emerald';
  if (pct < 80) return 'sky';
  return 'rose';
}

function barClassForOmega(deg: number): 'emerald' | 'sky' | 'rose' {
  if (deg < 20) return 'emerald';
  if (deg < 40) return 'sky';
  return 'rose';
}

export function distortionReadout(
  projection: ProjectionKey,
  tier: TierKey,
  lon = UN_TRUE_AREAS.africa.center[0],
  lat = UN_TRUE_AREAS.africa.center[1],
): DistortionReadout {
  const scale = SCALE_TIERS[tier];
  const sample = tissotAt(projection, lon, lat);

  const kArea = sample?.kArea ?? 1;
  const omegaDeg = sample?.omegaDeg ?? 0;
  const accuracy = areaAccuracyPct(kArea);
  const gain = localMercatorGain(Math.min(Math.abs(lat), 89.99));
  const latAbs = Math.abs(lat);
  const hem = lat >= 0 ? 'N' : 'S';
  return {
    lon,
    lat,
    kArea,
    omegaDeg,
    a: sample?.a ?? 1,
    b: sample?.b ?? 1,
    kAreaLabel: `k_area = ${formatKArea(kArea)} · ω ${formatOmega(omegaDeg)}°`,
    areaAccuracyPct: accuracy,
    areaAccuracyLabel: `${accuracy.toFixed(1)}% area`,
    shapeLabel: `${formatOmega(omegaDeg)}° Tissot ω`,
    shapeBarPct: Math.min(100, (omegaDeg / 90) * 100),
    shapeBarClass: barClassForOmega(omegaDeg),
    mercatorGainPct: gain,
    mercatorLabel: `+${gain < 10 ? gain.toFixed(1) : gain.toFixed(0)}% at ${latAbs.toFixed(0)}°${hem}`,
    mercatorBarPct: Math.min(100, gain / 10),
    mercatorBarClass: barClassForGain(gain),
    scaleRatio: scale.ratio,
    cellSize: scale.cellKm,
    tierLabel: scale.label,
    kmSpan: scale.kmSpan,
  };
}

export function inspectCenter(key: InspectKey): [number, number] {
  return UN_TRUE_AREAS[key].center;
}

/** Geographic centroid for a clicked country (WGS-84 [lon, lat]). */
export function inspectPointFromFeature(feature: GeoJSON.Feature): [number, number] | null {
  const at = d3.geoCentroid(feature);
  if (!Number.isFinite(at[0]) || !Number.isFinite(at[1])) return null;
  if (at[0] < -180 || at[0] > 180 || at[1] < -90 || at[1] > 90) return null;
  return [at[0], at[1]];
}
