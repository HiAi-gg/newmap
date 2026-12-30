import { describe, expect, test } from 'bun:test';
import { UN_TRUE_AREAS } from './constants';
import { areaAccuracyPct, distortionReadout, inspectPointFromFeature, tissotAt } from './distortion';

describe('Tissot at inspect centers', () => {
  test('Equal Earth keeps k_area ≈ 1 at Africa and Greenland', () => {
    const africa = tissotAt('equalEarth', ...UN_TRUE_AREAS.africa.center);
    const greenland = tissotAt('equalEarth', ...UN_TRUE_AREAS.greenland.center);
    expect(africa).toBeTruthy();
    expect(greenland).toBeTruthy();
    expect(africa!.kArea).toBeCloseTo(1, 2);
    expect(greenland!.kArea).toBeCloseTo(1, 2);
    expect(areaAccuracyPct(africa!.kArea)).toBeGreaterThan(99);
    expect(areaAccuracyPct(greenland!.kArea)).toBeGreaterThan(99);
  });

  test('Equal Earth shape distortion is weak near the equator and stronger on Greenland', () => {
    const africa = tissotAt('equalEarth', ...UN_TRUE_AREAS.africa.center)!;
    const greenland = tissotAt('equalEarth', ...UN_TRUE_AREAS.greenland.center)!;
    expect(africa.omegaDeg).toBeGreaterThan(5);
    expect(africa.omegaDeg).toBeLessThan(30);
    expect(greenland.omegaDeg).toBeGreaterThan(africa.omegaDeg + 20);
  });

  test('Mercator area scale matches sec²φ and is ~1 at the equator', () => {
    const equator = tissotAt('mercator', 0, 0)!;
    const sixty = tissotAt('mercator', 0, 60)!;
    expect(equator.kArea).toBeCloseTo(1, 2);
    expect(sixty.kArea).toBeCloseTo(4, 1);
    expect(equator.omegaDeg).toBeLessThan(1);
  });
});

describe('scale and area verifier readout', () => {
  test('Equal Earth Africa is ~100% area with a small angular residual, not a frozen +0% Mercator lie', () => {
    const [lon, lat] = UN_TRUE_AREAS.africa.center;
    const row = distortionReadout('equalEarth', '100M', lon, lat);
    expect(row.kAreaLabel).toContain('k_area');
    expect(row.areaAccuracyPct).toBeGreaterThan(99);
    expect(row.omegaDeg).toBeGreaterThan(5);
    expect(row.mercatorGainPct).toBeLessThan(5);
  });

  test('switching the subject to Greenland raises Mercator gain while Equal Earth area stays ~1', () => {
    const africa = distortionReadout('equalEarth', '100M', ...UN_TRUE_AREAS.africa.center);
    const greenland = distortionReadout('equalEarth', '25M', ...UN_TRUE_AREAS.greenland.center);
    expect(greenland.kArea).toBeCloseTo(1, 2);
    expect(greenland.mercatorGainPct).toBeGreaterThan(africa.mercatorGainPct + 100);
    expect(greenland.omegaDeg).toBeGreaterThan(africa.omegaDeg);
    expect(greenland.shapeBarPct).toBeGreaterThan(africa.shapeBarPct);
    expect(greenland.mercatorBarPct).toBeGreaterThan(africa.mercatorBarPct);
    expect(greenland.mercatorLabel).toContain('72');
    expect(africa.areaAccuracyLabel).not.toEqual(greenland.shapeLabel);
  });

  test('Mercator Greenland is hundreds of percent of false area, not a 100% accuracy bar', () => {
    const row = distortionReadout('mercator', '100M', ...UN_TRUE_AREAS.greenland.center);
    expect(row.kArea).toBeGreaterThan(5);
    expect(row.areaAccuracyPct).toBeLessThan(25);
    expect(row.mercatorGainPct).toBeGreaterThan(400);
  });

  test('country click centroid moves the readout between Egypt and Greenland', () => {
    const egypt: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'Egypt' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [25, 22],
            [35, 22],
            [35, 31],
            [25, 31],
            [25, 22],
          ],
        ],
      },
    };
    const greenland: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'Greenland' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-50, 60],
            [-30, 60],
            [-30, 80],
            [-50, 80],
            [-50, 60],
          ],
        ],
      },
    };
    const egyptAt = inspectPointFromFeature(egypt)!;
    const grlAt = inspectPointFromFeature(greenland)!;
    const a = distortionReadout('equalEarth', '100M', egyptAt[0], egyptAt[1]);
    const b = distortionReadout('equalEarth', '100M', grlAt[0], grlAt[1]);
    expect(a.mercatorGainPct).toBeLessThan(50);
    expect(b.mercatorGainPct).toBeGreaterThan(a.mercatorGainPct + 200);
    expect(b.shapeBarPct).toBeGreaterThan(a.shapeBarPct);
  });

  test('metric tier still drives the scale ratio', () => {
    const row = distortionReadout('equalEarth', '50M', ...UN_TRUE_AREAS.africa.center);
    expect(row.scaleRatio).toBe('1:50,000,000');
    expect(row.cellSize).toBe('200,000 km²');
  });
});
