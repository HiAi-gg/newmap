import { DEFAULT_OVERLAYS, type OverlayFlags } from './annotations';
import { parseLon, parseLat } from './camera';
import {
  MAP_THEMES,
  SCALE_TIERS,
  defaultProjection,
  defaultTheme,
  defaultTier,
  parseChromeQuery,
  parseThemeQuery,
  type ChromeMode,
  type ProjectionKey,
  type ThemeKey,
  type TierKey,
} from './constants';

export function parseBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === '1' || value === 'true' || value === 'on') return true;
  if (value === false || value === '0' || value === 'false' || value === 'off') return false;
  return fallback;
}

export function isProjection(v: unknown): v is ProjectionKey {
  return v === 'equalEarth' || v === 'orthographic' || v === 'mercator';
}
export function isTheme(v: unknown): v is ThemeKey {
  return typeof v === 'string' && Object.hasOwn(MAP_THEMES, v);
}
export function isTier(v: unknown): v is TierKey {
  return typeof v === 'string' && Object.hasOwn(SCALE_TIERS, v);
}

export type ParsedViewQuery = {
  projection: ProjectionKey;
  theme: ThemeKey;
  chrome: ChromeMode;
  tier: TierKey;
  overlays: OverlayFlags;
  flipped: boolean;
  lookAt: [number, number] | null;
  mapId: string | null;
};

/** HUD and `/embed` deep-link contract. Invalid lon/lat leave lookAt unset. */
export function parseViewQuery(params: URLSearchParams, storedChrome?: string | null): ParsedViewQuery {
  const nextProjection = params.get('projection');
  const nextTheme = params.get('theme');
  const nextTier = params.get('tier');
  const lon = parseLon(params.get('lon'));
  const lat = parseLat(params.get('lat'));
  const mapRaw = params.get('map');
  return {
    projection: isProjection(nextProjection) ? nextProjection : defaultProjection,
    theme: nextTheme ? parseThemeQuery(nextTheme) : defaultTheme,
    chrome: parseChromeQuery(nextTheme, params.get('chrome'), storedChrome),
    tier: isTier(nextTier) ? nextTier : defaultTier,
    overlays: {
      dggs: parseBool(params.get('dggs'), DEFAULT_OVERLAYS.dggs),
      tissot: parseBool(params.get('tissot'), DEFAULT_OVERLAYS.tissot),
      graticule: parseBool(params.get('graticule'), DEFAULT_OVERLAYS.graticule),
      cities: parseBool(params.get('cities'), DEFAULT_OVERLAYS.cities),
      landmarks: parseBool(params.get('landmarks'), DEFAULT_OVERLAYS.landmarks),
      physical: parseBool(params.get('physical'), DEFAULT_OVERLAYS.physical),
    },
    flipped: parseBool(params.get('flip'), false),
    lookAt: lon != null && lat != null ? [lon, lat] : null,
    mapId: mapRaw && mapRaw.trim() ? mapRaw : null,
  };
}
