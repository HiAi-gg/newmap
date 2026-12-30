import { describe, expect, test } from 'bun:test';
import { fitPoints, worldPins, worldRenderers, type Frame, type WorldScene } from '../core';

const square = (id: string, lng: number, lat: number) => ({ id, name: id, lng, lat, c: [[[[lng - 5, lat - 5], [lng + 5, lat - 5], [lng + 5, lat + 5], [lng - 5, lat + 5], [lng - 5, lat - 5]]]] });
const scene: WorldScene = {
  countries: [square('AA', 0, 0), square('BB', 40, 10)], visited: new Set(['AA']), want: new Set(),
  cities: [{ id: 'town', name: 'Town', lat: 0, lng: 0 }], places: [{ id: 'spot', lat: 10, lng: 40 }], saved: [{ id: 'mine:1', name: 'Mine', lat: 20, lng: 20 }],
  selectedId: '', layer: 'cities', theme: 'light', selectable: ['BB'],
};
const frame: Frame = { width: 800, height: 400, mode: 'map', moving: false, view: { rotLng: 0, rotLat: 0, scale: 1, centerFlat: true } };

describe('world map for host data', () => {
  test('hits pins first, then only selectable countries', () => {
    const { overview, globe } = worldRenderers(() => scene);
    expect(globe).toBeUndefined();
    expect(overview.hit(400, 200, frame)).toMatchObject({ id: 'town', kind: 'city', name: 'Town' });
    const at = (lng: number, lat: number) => {
      for (let x = 0; x < 800; x += 4) for (let y = 0; y < 400; y += 4) {
        const p = overview.locate(x, y, frame);
        if (p && Math.hypot(p.lng - lng, p.lat - lat) < 1.5) return overview.hit(x, y, frame);
      }
    };
    expect(at(43, 12)).toMatchObject({ id: 'BB', kind: 'country' });
    expect(worldRenderers(() => ({ ...scene, cities: [] })).overview.hit(400, 200, frame)).toBeUndefined();
    expect(worldRenderers(() => ({ ...scene, cities: [], selectable: true })).overview.hit(400, 200, frame)?.id).toBe('AA');
  });
  test('layers decide which pins exist', () => {
    expect(worldPins(scene).map(p => p.id)).toEqual(['town', 'mine:1']);
    expect(worldPins({ ...scene, layer: 'countries' }).map(p => p.id)).toEqual(['mine:1']);
    expect(worldPins({ ...scene, layer: 'places' }).map(p => p.kind)).toEqual(['city', 'place', 'saved']);
  });
});

describe('route sketch', () => {
  test('keeps every point inside and the true proportions', () => {
    const points: [number, number][] = [[-9.14, 38.71], [-9.13, 38.71], [-9.14, 38.7178]];
    const at = points.map(fitPoints(points, 390, 300));
    for (const p of at) { expect(p.x).toBeGreaterThanOrEqual(40); expect(p.x).toBeLessThanOrEqual(350); expect(p.y).toBeGreaterThanOrEqual(39.9); expect(p.y).toBeLessThanOrEqual(260.1); }
    // 0.01° of longitude and 0.0078° of latitude are the same distance in Lisbon.
    expect((at[1].x - at[0].x) / (at[0].y - at[2].y)).toBeCloseTo(1, 1);
  });
  test('handles one point, none, and the date line', () => {
    expect(fitPoints([[10, 50]], 200, 100)([10, 50])).toEqual({ x: 100, y: 50 });
    expect(fitPoints([], 200, 100)([0, 0]).x).toBe(100);
    const fiji = fitPoints([[179.9, -17], [-179.9, -17]], 200, 100);
    expect(fiji([-179.9, -17]).x - fiji([179.9, -17]).x).toBeCloseTo(120);
  });
});
