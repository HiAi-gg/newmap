import { expect, test } from 'bun:test';
import { geoOrthographic, geoPath } from 'd3-geo';
import { coarseAtlas } from '../map/atlas';
import { palette } from '../map/palette';
import { streetStyle } from '../map/streets';
import { lens, shapeOf, type Pen } from '../map/shapes';
import { packLink, unpackLink, validate, type MapSpec } from '../spec';
import { createCamera } from './camera';
import { readLink, writeLink } from './links';
import { streetScene } from './streets';

const many: MapSpec = { version: 1, title: 'Каталог', markers: Array.from({ length: 90 }, (_, i) => ({ id: 'p' + i, label: 'Дом ' + i, coordinates: [i / 10, i / 20], text: '€' + i } as never)) };

test('links work without browser features and match the web format', async () => {
  const small = validate({ version: 1, markers: [{ id: 'a', label: 'Лиссабон', coordinates: [-9.14, 38.72] }] });
  expect(readLink(writeLink(small)!)).toEqual(small);
  const long = writeLink(many)!;
  expect(long).toContain('#z=');
  expect(readLink(long)).toEqual(validate(many));
  // A phone reads what the browser wrote, and the other way round.
  expect(readLink((await packLink(many, 'https://newmap.online/studio.html'))!)).toEqual(validate(many));
  expect(await unpackLink(long.slice(long.indexOf('#')))).toEqual(validate(many));
  expect(() => readLink('#z=%%%')).toThrow();
  expect(() => readLink('#z=' + 'A'.repeat(16001))).toThrow();
});

test('prepared outlines draw the same globe as d3', () => {
  const view = { rotLng: 12, rotLat: 30, scale: 1, centerFlat: true };
  const projection = geoOrthographic().rotate([-12, -30]).translate([200, 200]).scale(150).clipAngle(90);
  const draw = lens(projection as never, true, view as never);
  for (const piece of coarseAtlas().pieces.filter(p => ['250', '076', '404'].includes(p.id))) {
    let x0 = 0, y0 = 0, sx = 0, sy = 0, area = 0;
    const pen: Pen = { moveTo(x, y) { sx = x0 = x; sy = y0 = y; }, lineTo(x, y) { area += x0 * y - x * y0; x0 = x; y0 = y; }, closePath() { area += x0 * sy - sx * y0; } } as Pen;
    const rings = piece.geometry.coordinates as [number, number][][];
    if (!draw(pen, shapeOf(rings), true)) continue;
    expect(Math.abs(Math.abs(area / 2) - geoPath(projection).area(piece.geometry))).toBeLessThan(3);
  }
});

test('the camera drags, glides, zooms around a finger and stands still on request', () => {
  let still = false, calls = 0;
  const c = createCamera({ view: { rotLng: 0, rotLat: 0, scale: 1, centerFlat: true }, mode: 'globe', still: () => still, changed: () => { calls++; } });
  c.resize(400, 800); c.grab();
  c.drag(200, 400, 230, 400, 0); c.drag(230, 400, 270, 400, 16);
  const held = c.view.rotLng;
  expect(held).toBeLessThan(0);
  c.release(20);
  expect(c.moving).toBe(true);
  for (let t = 0; t <= 1500; t += 16) c.tick(t);
  expect(c.moving).toBe(false);
  expect(c.view.rotLng).toBeLessThan(held);
  c.zoomAt(2, 100, 300);
  for (let t = 0; t <= 400; t += 16) c.tick(t);
  expect(c.view.scale).toBeCloseTo(2, 5);
  still = true;
  c.animateTo({ lng: 50, lat: 10, scale: 3 });
  expect([c.view.rotLng, c.view.rotLat, c.view.scale, c.moving]).toEqual([50, 10, 3, false]);
  expect(calls).toBeGreaterThan(5);
});

test('street layers are plain data with groups, prices, routes and a tinted style', () => {
  const p = palette('light');
  const { sources, pins } = streetScene(many, { palette: p, selected: 'p1', pictures: true });
  const places = sources.find(s => s.id === 'nm-places')!;
  expect(places.cluster).toBe(true);
  expect(pins.length).toBeGreaterThan(80);
  const trip: MapSpec = { version: 1, markers: [{ id: 'a', label: 'A', coordinates: [0, 0] }, { id: 'b', label: 'B', coordinates: [1, 1] }], routes: [{ id: 'r', mode: 'drive', stops: ['a', 'b'] }] };
  const scene = streetScene(trip, { palette: p, selected: '' });
  expect(scene.sources.some(s => s.layers.some(l => l.type === 'line'))).toBe(true);
  expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
  const style = { version: 8, sources: {}, layers: [{ id: 'water', type: 'fill', source: 'x', 'source-layer': 'water', paint: { 'fill-color': '#000' } }] };
  const tinted = streetStyle(style as never, 'light', p) as unknown as typeof style;
  expect(tinted.layers.find(l => l.id === 'water')!.paint['fill-color']).not.toBe('#000');
  expect(style.layers[0].paint['fill-color']).toBe('#000');
});

test('the light entry never touches the page', async () => {
  const build = await Bun.build({ entrypoints: [import.meta.dir + '/../native.ts'], target: 'browser' });
  const text = (await build.outputs[0].text()).replace(/\/\/.*$/gm, '');
  for (const word of ['localStorage', 'matchMedia', 'HTMLElement', 'createElement(', 'countries-110m']) expect(text).not.toContain(word);
}, 20000);
