export type LonLat = [number, number];

export type GeoPolygon = {
  type: 'Polygon';
  coordinates: LonLat[][];
};

export type GeoFeature<P extends Record<string, unknown> = Record<string, unknown>> = {
  type: 'Feature';
  geometry: GeoPolygon;
  properties: P;
};

export type GeoFeatureCollection<P extends Record<string, unknown> = Record<string, unknown>> = {
  type: 'FeatureCollection';
  features: GeoFeature<P>[];
};

export function geoCircle(center: LonLat, radiusDeg: number, steps = 32): GeoPolygon {
  const [lon, lat] = center;
  const coords: LonLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = radiusDeg * Math.sin(angle);
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const dLon = (radiusDeg * Math.cos(angle)) / cosLat;
    coords.push([
      lon + dLon,
      Math.max(-88, Math.min(88, lat + dLat)),
    ]);
  }
  coords.reverse();
  return { type: 'Polygon', coordinates: [coords] };
}
