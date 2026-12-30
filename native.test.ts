import { describe, expect, test } from 'bun:test';
import {
  applyDragRotate,
  applySpinYaw,
  clampLatitude,
  clusterPins,
  geodesicDistanceKm,
  normalizeLongitude,
  projectOrthographicLimb,
  projectOrthographicPoint,
  version,
} from './native';

describe('@hiai-gg/newmap/native (DOM-free)', () => {
  test('projects visible and hidden hemisphere points accurately', () => {
    const front = projectOrthographicPoint(0, 0, 0, 0, 200, 200, 100);
    expect(front.visible).toBe(true);
    expect(Math.round(front.x)).toBe(200);
    expect(Math.round(front.y)).toBe(200);
    expect(front.z).toBeCloseTo(1, 5);

    const back = projectOrthographicPoint(180, 0, 0, 0, 200, 200, 100);
    expect(back.visible).toBe(false);
    expect(back.z).toBeCloseTo(-1, 5);

    const limb = projectOrthographicLimb(120, 0, 0, 0, 200, 200, 100);
    expect(Math.hypot(limb.x - 200, limb.y - 200)).toBeCloseTo(100, 5);
  });

  test('normalizes longitude, clamps latitude, and spins/drags cleanly', () => {
    expect(normalizeLongitude(190)).toBe(-170);
    expect(normalizeLongitude(-180)).toBe(180);
    expect(clampLatitude(95)).toBe(78);
    expect(clampLatitude(-95)).toBe(-78);

    const spun = applySpinYaw([10, 20, 0], 0.5);
    expect(spun).toEqual([10.5, 20, 0]);
    const dragged = applyDragRotate([10, 20, 0], 10, -5, false, 0.3);
    expect(dragged[0]).toBeCloseTo(13, 5);
    expect(dragged[1]).toBeCloseTo(21.5, 5);
  });

  test('computes WGS-84 geodesic distance and clusters pins', () => {
    // Lisbon -> Madrid (~502 km)
    const km = geodesicDistanceKm([-9.1393, 38.7223], [-3.7038, 40.4168]);
    expect(km).toBeGreaterThan(490);
    expect(km).toBeLessThan(515);

    const clusters = clusterPins(
      [
        { id: 'lis', lat: 38.72, lng: -9.14, name: 'Lisbon' },
        { id: 'opo', lat: 41.15, lng: -8.62, name: 'Porto' },
      ],
      1.5,
      'lis',
    );
    expect(clusters.length).toBe(2);
    expect(version.length).toBeGreaterThan(0);
  });
});
