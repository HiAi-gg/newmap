import * as d3 from 'd3';
import type { TierKey } from './constants';
import type { GeoFeatureCollection, GeoPolygon, LonLat } from './geo';

const TISSOT_RADIUS_DEG = 3.8;

export function dggsStep(tier: TierKey): number {
  if (tier === '200M') return 30;
  if (tier === '100M') return 20;
  if (tier === '50M') return 15;
  return 12;
}

export function generateTissotCircles(): GeoFeatureCollection<{ lat: number; lon: number }> {
  const features = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    for (let lon = -150; lon <= 150; lon += 60) {
      const geometry = d3.geoCircle().center([lon, lat]).radius(TISSOT_RADIUS_DEG)();
      if (!geometry || geometry.type !== 'Polygon') continue;
      features.push({
        type: 'Feature' as const,
        geometry: geometry as GeoPolygon,
        properties: { lat, lon },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

export function generateDGGSMesh(tier: TierKey): GeoFeatureCollection<{ cellId: string }> {
  const features = [];
  const step = dggsStep(tier);
  const hexRadius = step * 0.52;

  for (let lat = -70; lat <= 70; lat += step) {
    const offsetLon = Math.abs(Math.round(lat / step)) % 2 === 1 ? step / 2 : 0;
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));

    for (let lon = -180 + offsetLon; lon < 180; lon += step) {
      const hexPts: LonLat[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (i * 60 * Math.PI) / 180;
        const dLat = hexRadius * Math.sin(angle) * 0.85;
        const dLon = (hexRadius * Math.cos(angle)) / cosLat;
        hexPts.push([lon + dLon, Math.max(-88, Math.min(88, lat + dLat))]);
      }
      hexPts.push(hexPts[0]);
      hexPts.reverse();
      if (hexPts.some(([cellLon]) => cellLon < -180 || cellLon > 180)) continue;
      features.push({
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [hexPts] },
        properties: { cellId: `DGGS-${lat}-${Math.round(lon)}` },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}
