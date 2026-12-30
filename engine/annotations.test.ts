import { describe, expect, test } from 'bun:test';
import * as d3 from 'd3';
import { DEFAULT_OVERLAYS, labelPlace, placeVisibleAtTier, screenPoint, type MapPlace } from './annotations';

const tokyo: MapPlace = {
  id: 'tokyo',
  name: 'Tokyo',
  kind: 'capital',
  lon: 139.69,
  lat: 35.68,
  minTier: '200M',
};

const porto: MapPlace = {
  id: 'porto',
  name: 'Porto',
  kind: 'city',
  lon: -8.61,
  lat: 41.15,
  minTier: '10M',
};

const giza: MapPlace = {
  id: 'giza',
  name: 'Great Pyramid',
  kind: 'landmark',
  lon: 31.13,
  lat: 29.98,
  minTier: '50M',
};

describe('overlay flags', () => {
  test('include Natural Earth physical as a toggleable layer', () => {
    expect(Object.keys(DEFAULT_OVERLAYS)).toContain('physical');
  });

  test('all overlay checkboxes start off', () => {
    expect(DEFAULT_OVERLAYS).toEqual({
      dggs: false,
      tissot: false,
      graticule: false,
      cities: false,
      landmarks: false,
      physical: false,
    });
  });
});

describe('place density by metric tier', () => {
  test('capitals stay on even at Tier 0 orbital', () => {
    expect(placeVisibleAtTier(tokyo, '200M')).toBe(true);
    expect(labelPlace(tokyo, '200M')).toBe(true);
  });

  test('regional cities wait for 1:10M', () => {
    expect(placeVisibleAtTier(porto, '50M')).toBe(false);
    expect(placeVisibleAtTier(porto, '10M')).toBe(true);
    expect(labelPlace(porto, '10M')).toBe(true);
  });

  test('landmarks appear from hemispheric scale, labels from 1:50M', () => {
    expect(placeVisibleAtTier(giza, '100M')).toBe(false);
    expect(placeVisibleAtTier(giza, '50M')).toBe(true);
    expect(labelPlace(giza, '50M')).toBe(true);
  });
});

describe('place screen positions', () => {
  test('follow the projection when the map is panned', () => {
    const projection = d3.geoEqualEarth().scale(200).translate([720, 418]);
    const before = screenPoint((p) => projection(p), tokyo.lon, tokyo.lat);
    projection.translate([820, 468]);
    const after = screenPoint((p) => projection(p), tokyo.lon, tokyo.lat);
    expect(before).toBeTruthy();
    expect(after).toBeTruthy();
    expect(after![0] - before![0]).toBeCloseTo(100, 5);
    expect(after![1] - before![1]).toBeCloseTo(50, 5);
  });

  test('hide points on the far side of the orthosphere', () => {
    const projection = d3.geoOrthographic().scale(200).translate([720, 418]).rotate([0, 0]);
    const project = (p: [number, number]) => projection(p);
    const rotate = projection.rotate();
    const front = screenPoint(project, 0, 0, rotate);
    const back = screenPoint(project, 180, 0, rotate);
    expect(front).toBeTruthy();
    expect(back).toBeNull();
  });
});
