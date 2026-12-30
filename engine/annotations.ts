import type { LonLat } from './geo';
import type { TierKey } from './constants';

export type PlaceKind = 'capital' | 'city' | 'landmark';

export type MapPlace = {
  id: string;
  name: string;
  kind: PlaceKind;
  lon: number;
  lat: number;
  country?: string;
  population?: number;
  minTier: TierKey;
};

export type MapMarker = {
  id: string;
  name: string;
  lon: number;
  lat: number;
  kind?: string;
  color?: string;
};

export type MapRoute = {
  id: string;
  name: string;
  coordinates: LonLat[];
  color?: string;
};

export type OverlayFlags = {
  dggs: boolean;
  tissot: boolean;
  graticule: boolean;
  cities: boolean;
  landmarks: boolean;
  physical: boolean;
};

export const DEFAULT_OVERLAYS: OverlayFlags = {
  dggs: false,
  tissot: false,
  graticule: false,
  cities: false,
  landmarks: false,
  physical: false,
};

const TIER_RANK: Record<TierKey, number> = {
  '200M': 0,
  '100M': 1,
  '50M': 2,
  '25M': 3,
  '10M': 4,
  '5M': 5,
};

export function placeVisibleAtTier(place: MapPlace, tier: TierKey): boolean {
  return TIER_RANK[tier] >= TIER_RANK[place.minTier];
}

export function labelPlace(place: MapPlace, tier: TierKey): boolean {
  if (place.kind === 'landmark') return TIER_RANK[tier] >= TIER_RANK['50M'];
  if (place.kind === 'capital') return true;
  return TIER_RANK[tier] >= TIER_RANK['25M'];
}

export function labelPhysical(tier: TierKey): boolean {
  return TIER_RANK[tier] >= TIER_RANK['50M'];
}

export function isOnFrontHemisphere(lon: number, lat: number, rotate: [number, number]): boolean {
  const lambda0 = (-rotate[0] * Math.PI) / 180;
  const phi0 = (-rotate[1] * Math.PI) / 180;
  const lambda = (lon * Math.PI) / 180;
  const phi = (lat * Math.PI) / 180;
  const cosc =
    Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lambda - lambda0);
  return cosc > 0;
}

export function screenPoint(
  project: (p: LonLat) => [number, number] | null | undefined,
  lon: number,
  lat: number,
  rotate?: [number, number] | [number, number, number] | null,
): [number, number] | null {
  if (rotate && !isOnFrontHemisphere(lon, lat, [rotate[0], rotate[1]])) return null;
  const xy = project([lon, lat]);
  if (!xy || Number.isNaN(xy[0]) || Number.isNaN(xy[1])) return null;
  return xy;
}
