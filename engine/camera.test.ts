import { describe, expect, test } from 'bun:test';
import { lookAtCamera, parseLat, parseLon, parseWgs84Pair, requireWgs84Pair } from './camera';

describe('look-at camera', () => {
  test('orthographic rotate puts Lisbon on the globe center', () => {
    const cam = lookAtCamera(-9.14, 38.72, 'orthographic');
    expect(cam.rotate).toEqual([9.14, -38.72, 0]);
    expect(cam.center).toEqual([-9.14, 38.72]);
    expect(cam.angle).toBe(0);
  });

  test('planar maps recenter the meridian only', () => {
    const cam = lookAtCamera(139.69, 35.68, 'equalEarth', true);
    expect(cam.rotate).toEqual([-139.69, 0, 0]);
    expect(cam.angle).toBe(180);
  });

  test('rejects out-of-range lon/lat', () => {
    expect(parseLon('181')).toBeNull();
    expect(parseLat('-91')).toBeNull();
    expect(parseLon('-9.14')).toBe(-9.14);
    expect(parseLat('38.72')).toBe(38.72);
  });

  test('parseWgs84Pair keeps Lisbon and drops invalid or swapped-range pairs', () => {
    expect(parseWgs84Pair(-9.14, 38.72)).toEqual([-9.14, 38.72]);
    expect(parseWgs84Pair('181', '0')).toBeNull();
    expect(parseWgs84Pair('0', '91')).toBeNull();
    expect(parseWgs84Pair('not-a-number', '38.72')).toBeNull();
    expect(parseWgs84Pair(NaN, 0)).toBeNull();
    expect(() => requireWgs84Pair(200, 0)).toThrow(/WGS-84/);
  });
});
