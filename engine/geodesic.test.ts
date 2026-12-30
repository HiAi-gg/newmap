import { describe, expect, test } from 'bun:test';
import { densifyRoute, geodesicDistanceKm, geodesicLine, geodesicMeasure } from './geodesic';

describe('geodesic routes', () => {
  test('Lisbon to New York stays in the northern hemisphere', () => {
    const line = geodesicLine([-9.14, 38.72], [-74.01, 40.71], 20);
    expect(line[0][0]).toBeCloseTo(-9.14, 1);
    expect(line.at(-1)?.[1]).toBeCloseTo(40.71, 1);
    expect(line.every((p) => p[1] > 20)).toBe(true);
    expect(line.length).toBe(21);
  });

  test('quarter equator is ~10,007 km on the mean sphere', () => {
    expect(geodesicDistanceKm([0, 0], [90, 0])).toBeCloseTo(10_007.54, 1);
  });

  test('Lisbon to New York is a northern great-circle of ~5,430 km', () => {
    const m = geodesicMeasure([-9.14, 38.72], [-74.01, 40.71], 20);
    expect(m.distanceKm).toBeGreaterThan(5_200);
    expect(m.distanceKm).toBeLessThan(5_700);
    expect(m.azimuthDeg).toBeLessThan(-50);
    expect(m.path.length).toBe(21);
    expect(m.datum).toContain('WGS-84');
  });

  test('densifyRoute concatenates legs without duplicating joints', () => {
    const pts = densifyRoute(
      [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      4,
    );
    expect(pts[0]).toEqual([0, 0]);
    expect(pts.at(-1)?.[1]).toBeCloseTo(10, 5);
    expect(pts.length).toBe(9);
  });

  test('equatorial antipodes are a half-circumference on the mean sphere', () => {
    expect(geodesicDistanceKm([0, 0], [180, 0])).toBeCloseTo(20_015.09, 1);
  });

  test('pole to pole is the same half-circumference', () => {
    expect(geodesicDistanceKm([0, 90], [0, -90])).toBeCloseTo(20_015.09, 1);
  });

  test('identical points measure ~0 km', () => {
    expect(geodesicDistanceKm([-9.14, 38.72], [-9.14, 38.72])).toBeCloseTo(0, 6);
  });

  test('swapped [lat,lon] for Lisbon–NY is not the northern ~5,430 km great circle', () => {
    const swapped = geodesicDistanceKm([38.72, -9.14], [40.71, -74.01]);
    const correct = geodesicDistanceKm([-9.14, 38.72], [-74.01, 40.71]);
    expect(Math.abs(swapped - correct)).toBeGreaterThan(1_000);
  });
});
