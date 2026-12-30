import { describe, expect, test } from 'bun:test';
import { geoArea } from 'd3-geo';
import { passportCountryFeature, passportProjection, pickPassportPin, projectedPoint, unprojectPassport, type PassportProjection } from './personal';

const view = { rotLng: 10, rotLat: 18, scale: 1 };
const cities = [
  { id: 'lisbon', lng: -9.14, lat: 38.71 },
  { id: 'tokyo', lng: 139.69, lat: 35.69 },
  { id: 'sydney', lng: 151.21, lat: -33.87 },
  { id: 'fiji', lng: 178, lat: -17 },
];

describe('pinned local Newmap projection contract', () => {

  for (const width of [390, 768, 1280, 1440]) {
    for (const mode of ['equalEarth', 'orthographic'] as PassportProjection[]) {
      test(`${mode}: picking matches drawing at ${width}px, including rotations and zoom`, () => {
        let checked = 0;
        for (const current of [view, { rotLng: 170, rotLat: -20, scale: .8 }, { rotLng: -120, rotLat: 40, scale: 1.6 }]) {
          const projection = passportProjection(mode, width, 420, current);
          for (const city of cities) {
            const point = projectedPoint(projection, mode, current, city.lng, city.lat);
            if (!point || point.x < 0 || point.x > width || point.y < 0 || point.y > 420) continue;
            const inverse = unprojectPassport(point.x, point.y, current, width, 420, mode);
            expect(inverse).not.toBeNull();
            expect(inverse!.lng).toBeCloseTo(city.lng, 6);
            expect(inverse!.lat).toBeCloseTo(city.lat, 6);
            expect(pickPassportPin(cities, point.x, point.y, current, width, 420, mode)?.id).toBe(city.id);
            checked++;
          }
        }
        expect(checked).toBeGreaterThan(1);
      });
    }
  }

  test('keeps a selected Explore city centred and clickable while zooming the flat map', () => {
    const york = { id: 'york', lng: -1.08333, lat: 53.9667 };
    for (const scale of [.75, 1, 2.2]) {
      const current = { rotLng: york.lng, rotLat: york.lat, scale, centerFlat: true };
      const projection = passportProjection('equalEarth', 390, 420, current);
      const point = projectedPoint(projection, 'equalEarth', current, york.lng, york.lat)!;
      expect(point.x).toBeCloseTo(195, 6);
      expect(point.y).toBeCloseTo(210, 6);
      expect(pickPassportPin([york], 195, 210, current, 390, 420, 'equalEarth')?.id).toBe('york');
    }
  });

  test('Equal Earth preserves relative area instead of inflating northern countries', () => {
    const projection = passportProjection('equalEarth', 900, 600, { ...view, rotLng: 0 });
    const area = (lat: number) => {
      const delta = .0001;
      const p = projection([10, lat])!;
      const dx = projection([10 + delta, lat])!;
      const dy = projection([10, lat + delta])!;
      return Math.abs((dx[0] - p[0]) * (dy[1] - p[1]) - (dx[1] - p[1]) * (dy[0] - p[0])) / Math.cos(lat * Math.PI / 180);
    };
    expect(area(70) / area(0)).toBeCloseTo(1, 3);
  });

  test('hidden globe pins and padding never create false picks', () => {
    const projection = passportProjection('orthographic', 600, 400, view);
    expect(projectedPoint(projection, 'orthographic', view, -170, -18)).toBeNull();
    expect(unprojectPassport(0, 0, view, 600, 400, 'orthographic')).toBeNull();
    expect(unprojectPassport(-1, 200, view, 600, 400, 'equalEarth')).toBeNull();
    expect(unprojectPassport(NaN, 200, view, 600, 400, 'equalEarth')).toBeNull();
    expect(pickPassportPin(cities, 0, 0, view, 600, 400, 'orthographic')).toBeUndefined();
  });

  test('normalizes the polygon winding without mutating the stored atlas', () => {
    const country = { id: 'test', name: 'Test', lng: 0, lat: 0, c: [[[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]] };
    const before = JSON.stringify(country);
    const feature = passportCountryFeature(country);
    expect(geoArea(feature)).toBeLessThan(2 * Math.PI);
    expect(JSON.stringify(country)).toBe(before);
  });
});

import { screenPins, hitScreenPin } from './personal';
for (const mode of ['equalEarth','orthographic'] as const) {
  test(mode + ' keeps the selected city on top and expands visible clusters when zoomed', () => {
    const pins = Array.from({length:100},(_,i) => ({id:String(i),lng:10+i*.001,lat:18,kind:'city'}));
    pins.push({id:'mine',lng:5,lat:20,kind:'saved'});
    const grouped = screenPins(pins,'2',view,390,500,mode);
    expect(grouped.reduce((n,m)=>n+m.count,0)).toEqual(pins.length);
    expect(grouped[0]!.count).toBe(99);
    expect(grouped.at(-1)!.pin.id).toBe('2');
    const active = grouped.at(-1)!;
    const badge = grouped[0]!;
    expect(Math.hypot(badge.x - active.x, badge.y - active.y)).toBeGreaterThanOrEqual(26);
    expect(hitScreenPin(grouped,badge.x,badge.y,'2')?.count).toBe(99);
    expect(hitScreenPin(grouped,active.x,active.y,'2')?.pin.id).toBe('2');
    expect(grouped.find(m=>m.pin.id==='mine')?.count).toBe(1);
    expect(screenPins(pins,'2',{...view,scale:4.2},390,500,mode).every(m=>m.count===1)).toBeTrue();
    const badges = screenPins(pins,undefined,view,390,500,mode);
    expect(hitScreenPin(badges,badges[0]!.x,badges[0]!.y)?.count).toBe(100);
  });
}
