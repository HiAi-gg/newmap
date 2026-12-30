import { describe, expect, test } from 'bun:test';
import * as d3 from 'd3';
import { dggsStep, generateDGGSMesh, generateTissotCircles } from './overlays';

function equalEarthPath() {
  return d3.geoPath(d3.geoEqualEarth().scale(200).translate([720, 418]));
}

function sphereArea(path: d3.GeoPath) {
  return path.area({ type: 'Sphere' } as d3.GeoPermissibleObjects);
}

describe('Tissot area indicatrix', () => {
  test('places 3.8° circles on a 30°/60° lattice between 60S and 60N', () => {
    const mesh = generateTissotCircles();
    expect(mesh.type).toBe('FeatureCollection');
    expect(mesh.features.length).toBe(5 * 6);
    const first = mesh.features[0];
    expect(first.geometry.type).toBe('Polygon');
    expect(first.properties?.lat).toBe(-60);
    expect(first.properties?.lon).toBe(-150);
  });

  test('projects as small local disks, not the sphere complement', () => {
    const path = equalEarthPath();
    const limit = sphereArea(path) * 0.02;
    for (const feature of generateTissotCircles().features) {
      expect(path.area(feature)).toBeLessThan(limit);
    }
  });
});

describe('DGGS hexagonal mesh', () => {
  test('widens cells at coarser metric tiers', () => {
    expect(dggsStep('200M')).toBe(30);
    expect(dggsStep('100M')).toBe(20);
    expect(dggsStep('50M')).toBe(15);
    expect(dggsStep('5M')).toBe(12);
  });

  test('emits closed hex rings with staggered longitudes', () => {
    const mesh = generateDGGSMesh('100M');
    expect(mesh.features.length).toBeGreaterThan(40);
    const ring = mesh.features[0].geometry.coordinates[0];
    expect(ring.length).toBe(7);
    expect(ring[0]).toEqual(ring[6]);
    const ids = new Set(mesh.features.map((f) => f.properties?.cellId));
    expect(ids.size).toBe(mesh.features.length);
  });

  test('projects as local cells instead of filling the globe', () => {
    const path = equalEarthPath();
    const limit = sphereArea(path) * 0.02;
    const mesh = generateDGGSMesh('100M');
    expect(mesh.features.length).toBeGreaterThan(40);
    for (const feature of mesh.features) {
      expect(path.area(feature)).toBeLessThan(limit);
      const lons = feature.geometry.coordinates[0].map((p) => p[0]);
      expect(Math.min(...lons)).toBeGreaterThanOrEqual(-180);
      expect(Math.max(...lons)).toBeLessThanOrEqual(180);
    }
  });
});
