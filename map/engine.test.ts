import { parseData, toGeoJSON } from '../layers';
import { captionSides } from './labels';
import { expect, test } from 'bun:test';
import { geoDistance } from 'd3-geo';
import { passportProjection, unprojectPassport } from '../engine/personal';
import type { Point } from '../layers';
import { compose, decode, draft, packLink, unpackLink, validate, type MapSpec } from '../spec';
import { coarseAtlas, pieceAt, readAtlas } from './atlas';
import { clusterPins, heatWeights, screenClusters } from './cluster';
import { fitView } from './create';
import { atlasOverview, routePath, routesOf, visibleMarkers } from './overview';
import { contrast, DARK, inkOn, LIGHT } from './palette';
import { flightArc, FOSSGIS, NO_ROAD, osrm, track } from './routing';
import { shareLink } from './share';
import { createSearch, photon, placeContext } from './search';
import { createStore } from './store';
import { unwrap } from './streets';
import { anchoredZoom, TileHealth } from './viewport';

const m = (id: string, lng: number, lat: number, more = {}) => ({ id, label: id, coordinates: [lng, lat] as Point, ...more });
const trip: MapSpec = {
  version: 1, title: 'Iberia', markers: [m('lis', -9.14, 38.72, { icon: 'camera', color: '#aa3300', url: 'https://example.org/a', layer: 'a' }), m('opo', -8.61, 41.15), m('mad', -3.7, 40.42)],
  layers: [{ id: 'a', name: 'Sights', visible: false }],
  routes: [{ id: 'r', mode: 'walk', stops: ['lis', 'opo', 'mad'] }], view: { projection: 'globe', center: [-6, 40], zoom: 3 },
};

test('optional 1.1 fields survive links and a 1.0 document is unchanged', async () => {
  expect(decode(new URL(compose(trip, 'https://example.org/').url!).hash)).toEqual(trip);
  expect(await unpackLink(new URL((await packLink(trip, 'https://example.org/'))!).hash)).toEqual(trip);
  const old = { version: 1 as const, markers: [m('a', 1, 2)], flight: true };
  expect(validate(old)).toEqual(old);
});
test('rejects unsafe links, unknown icons and dangling stops', () => {
  for (const bad of [
    { markers: [m('a', 0, 0, { url: 'javascript:alert(1)' })] }, { markers: [m('a', 0, 0, { url: 'http://example.org' })] },
    { markers: [m('a', 0, 0, { icon: 'toString' })] }, { markers: [m('a', 0, 0, { color: 'red' })] },
    { markers: [m('a', 0, 0)], routes: [{ id: 'r', mode: 'walk', stops: ['b'] }] },
    { markers: [m('a', 0, 0)], view: { projection: 'flat', center: [0, 0], zoom: 0 } },
  ]) expect(() => validate({ version: 1, ...bad })).toThrow();
});
test('a compressed link cannot expand without limit', async () => {
  const packed = await new Response(new Blob([' '.repeat(3_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  const hash = '#z=' + Buffer.from(packed).toString('base64url');
  await expect(unpackLink(hash)).rejects.toThrow('Map too large');
});
test('drafts may be empty, published documents may not', () => {
  expect(draft({ version: 1, markers: [], title: 'New' })).toEqual({ version: 1, markers: [], title: 'New' });
  expect(() => validate({ version: 1, markers: [] })).toThrow();
});
test('hidden layers, classic flights and schematic roads', () => {
  expect(visibleMarkers(trip).map(x => x.id)).toEqual(['opo', 'mad']);
  expect(routesOf({ version: 1, markers: trip.markers, flight: true })[0].stops).toEqual(['lis', 'opo', 'mad']);
  expect(routePath(trip.routes![0], trip).schematic).toBe(true);
  expect(routePath({ ...trip.routes![0], path: [[0, 0], [1, 1]] }, trip)).toEqual({ path: [[0, 0], [1, 1]], schematic: false });
});
test('fit keeps every object inside the free area, also across the date line', () => {
  const pad = { top: 40, right: 40, bottom: 40, left: 340 };
  for (const mode of ['flat', 'globe'] as const) for (const list of [
    [[-9.14, 38.72], [-8.61, 41.15], [-3.7, 40.42]], [[139.7, 35.7], [-157.9, 21.3], [-122.4, 37.8]], [[-9.1366, 38.7077], [-9.1314, 38.7166]],
  ] as Point[][]) {
    const v = fitView(list, 1200, 800, mode, pad, 600);
    const project = passportProjection(mode === 'globe' ? 'orthographic' : 'equalEarth', 1200, 800, { rotLng: v.lng, rotLat: v.lat, scale: v.scale, centerFlat: true });
    for (const p of list) {
      const [x, y] = project(p)!;
      expect(x).toBeGreaterThan(320); expect(x).toBeLessThan(1180); expect(y).toBeGreaterThan(20); expect(y).toBeLessThan(780);
    }
  }
});
test('zoom keeps the place under the pointer', () => {
  const view = { rotLng: -8, rotLat: 40, scale: 10, centerFlat: true }, at = { x: 900, y: 200, width: 1200, height: 800 };
  const next = anchoredZoom(view, 20, at, at, 'map');
  const place = (v: typeof view) => passportProjection('equalEarth', 1200, 800, v).invert!([900, 200])!;
  expect(geoDistance(place(view), place({ ...view, ...next }))).toBeLessThan(1e-4);
});
test('flight arcs keep their ends and long legs follow the great circle', () => {
  for (const [a, b] of [[[-9.14, 38.72], [-8.61, 41.15]], [[139.7, 35.7], [-122.4, 37.8]], [[0, 0], [0, 0]]] as [Point, Point][]) {
    const arc = flightArc(a, b);
    expect(arc[0]).toEqual(a); expect(arc.at(-1)).toEqual(b);
    expect(arc.flat().every(Number.isFinite)).toBe(true);
  }
  const mid = flightArc([139.7, 35.7], [-122.4, 37.8])[24];
  expect(mid[1]).toBeGreaterThan(45);
  expect(track([[0, 0], [1, 0], [2, 0]]).point(.5).point[0]).toBeCloseTo(1, 6);
  expect(track([[179, 0], [-179, 0]]).point(.75).point[0]).toBeCloseTo(-179.5, 6);
  expect(unwrap([[179, 0], [-179, 0]])).toEqual([[179, 0], [181, 0]]);
});

const answer = (distance: number, duration: number) => Response.json({ routes: [{ distance, duration, geometry: { coordinates: [[0, 0], [0, .01]] } }] });
test('routing uses one server per mode, spaces requests and refuses a wrong profile', async () => {
  const urls: string[] = [], at: number[] = [];
  const provider = osrm({ intervalMs: 40, fetch: (async (url: string) => { urls.push(url); at.push(performance.now()); return answer(1100, 880); }) as unknown as typeof fetch });
  const [a] = await Promise.all([provider.route([[0, 0], [0, .01]], 'walk'), provider.route([[0, 0], [0, .02]], 'bike')]);
  expect(a.km).toBe(1.1);
  expect(urls[0].startsWith(FOSSGIS.walk)).toBe(true); expect(urls[1].startsWith(FOSSGIS.bike)).toBe(true);
  expect(at[1] - at[0]).toBeGreaterThan(30);
  await provider.route([[0, 0], [0, .01]], 'walk');
  expect(urls).toHaveLength(2);
  // 1.8 km in 193 s is a car, whatever the URL says.
  const car = osrm({ intervalMs: 0, fetch: (async () => answer(1823, 192.6)) as unknown as typeof fetch });
  await expect(car.route([[0, 0], [0, .01]], 'walk')).rejects.toThrow('another travel mode');
  const down = osrm({ intervalMs: 0, fetch: (async () => new Response('', { status: 503 })) as unknown as typeof fetch });
  await expect(down.route([[0, 0], [0, .01]], 'walk')).rejects.toThrow('503');
});
test('search merges providers and survives a failing one', async () => {
  const find = createSearch([
    { id: 'a', search: () => [m('x', 1, 2, { country: 'US', region: 'Illinois' })] },
    { id: 'b', search: async () => { throw Error('offline'); } },
    { id: 'c', search: async () => [m('x', 1, 2), m('y', 3, 4)] },
  ]);
  const { places, failed } = await find('spr');
  expect(places.map(p => p.id)).toEqual(['x', 'y']); expect(failed).toEqual(['b']);
  expect(placeContext(places[0])).toBe('Illinois, United States');
  expect((await find('-9.1, 38.7')).places[0].coordinates).toEqual([-9.1, 38.7]);
});
test('address search is a separate provider with a clear credit', async () => {
  let asked = '';
  const place = (properties: object, coordinates: unknown = [-9.1, 38.7]) => ({ properties: { osm_type: 'N', osm_id: 7, countrycode: 'PT', ...properties }, geometry: { coordinates } });
  const features = [place({ name: 'Time Out Market', street: 'Praça D. Luís I', housenumber: '49', city: 'Lisbon' }), place({ osm_id: 8, street: 'Rua Augusta', housenumber: '2', city: 'Lisbon' }), place({ name: 'Broken' }, null), place({})];
  const provider = photon({ near: () => [-9.1393, 38.7138], fetch: (async (u: string) => { asked = u; return Response.json({ features }); }) as unknown as typeof fetch });
  const { places } = await createSearch([provider])('time out');
  expect(places.map(p => [p.id, p.label, placeContext(p)])).toEqual([['osm:N7', 'Time Out Market', 'Praça D. Luís I 49, Lisbon, Portugal'], ['osm:N8', 'Rua Augusta 2', 'Lisbon, Portugal']]);
  expect(asked).toContain('lon=-9.1&lat=38.7'); expect(provider.attribution).toContain('OpenStreetMap');
  const down = photon({ fetch: (async () => new Response('', { status: 429 })) as unknown as typeof fetch });
  expect((await createSearch([down])('x')).failed).toEqual(['photon']);
});
test('undo groups typing and drops redo after a new edit', () => {
  const s = createStore(0);
  s.commit(1, 'label'); s.commit(2, 'label'); s.seal(); s.commit(3, 'label');
  s.undo(); expect(s.get()).toBe(2); s.undo(); expect(s.get()).toBe(0);
  s.redo(); expect(s.get()).toBe(2); s.commit(9); expect(s.canRedo()).toBe(false);
});
test('clusters lose no object and keep the selected one separate', () => {
  const pins = Array.from({ length: 200 }, (_, i) => ({ id: String(i), lat: i % 10, lng: i % 20, x: i % 40, y: i % 30 }));
  const a = clusterPins(pins, 1, '7'), b = screenClusters(pins, 30, '7');
  expect(a.reduce((n, c) => n + c.count, 0)).toBe(200); expect(a.find(c => c.id === '7')?.count).toBe(1);
  expect(b.reduce((n, c) => n + c.members.length, 0)).toBe(200); expect(b.find(c => c.anchor.id === '7')?.members).toHaveLength(1);
});
test('atlases resolve countries at both detail levels', async () => {
  const fine = readAtlas(await Bun.file(import.meta.dir + '/../data/countries-50m.json').json());
  for (const [id, at] of [['620', [-8, 39.5]], ['643', [100, 62]], ['242', [178, -17.8]], ['010', [20, -80]]] as [string, Point][])
    expect(pieceAt(fine.pieces, at)?.id).toBe(id);
  expect(pieceAt(coarseAtlas().pieces, [-3.7, 40.4])?.name).toBe('Spain');
  expect(pieceAt(coarseAtlas().pieces, [-40, 30])).toBeUndefined();
});
test('marker text stays readable and tile failures need three misses in a row', () => {
  for (const p of [LIGHT, DARK]) for (const c of [p.pinCity, p.pinPlace, p.pinSaved, p.pinSelected]) expect(contrast(inkOn(c), c)).toBeGreaterThan(4.5);
  const h = new TileHealth();
  expect([h.failed(), h.failed()]).toEqual([false, false]); h.loaded();
  expect([h.failed(), h.failed(), h.failed()]).toEqual([false, false, true]);
});

test('street captions avoid pins, edges and each other', () => {
  const at = (x: number, y: number, width = 100) => ({ x, y, width });
  expect(captionSides([at(200, 200)], 400, 400)).toEqual(['right']);
  expect(captionSides([at(200, 200), at(250, 200)], 400, 400)).toEqual(['left', 'right']);
  expect(captionSides([at(380, 200)], 400, 400)).toEqual(['left']);
  const pile = captionSides(Array.from({ length: 9 }, (_, i) => at(200 + (i % 3) * 30, 200 + Math.floor(i / 3) * 30)), 400, 400);
  expect(pile).toContain(null); expect(pile.some(Boolean)).toBe(true);
});

test('a plain marker shows its name', () => {
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, key) => key in own ? own[key as string] : key === 'fillText' ? (t: string) => texts.push(t) : key === 'measureText' ? (t: string) => ({ width: t.length * 7 }) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => undefined,
    set: (own, key, value) => { own[key as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const spec = validate({ version: 1, markers: [{ id: 'a', label: 'Plain place', coordinates: [-9, 39] }] });
  atlasOverview(() => ({ spec, palette: LIGHT, selected: '' })).draw(ctx, { width: 600, height: 400, mode: 'map', moving: false, view: { rotLng: -9, rotLat: 39, scale: 9, centerFlat: true } });
  expect(texts).toContain('Plain place');
});

test('long road routes are accepted, thinned and still fit in a link', async () => {
  // A real Lisbon-Porto-Madrid cycling route has about 26,000 points.
  const winding: [number, number][] = Array.from({ length: 26000 }, (_, i) => [-9.14 + i * 2.1e-4 + Math.sin(i / 9) * .004, 38.7 + Math.sin(i / 700) * .9 + Math.cos(i / 13) * .003]);
  const provider = (distance: number, duration: number) => osrm({ intervalMs: 0, fetch: (async () => Response.json({ routes: [{ distance, duration, geometry: { coordinates: winding } }] })) as unknown as typeof fetch });
  const road = await provider(868000, 200000).route([winding[0], winding.at(-1)!], 'bike');
  expect(road.km).toBe(868);
  expect(road.path.length).toBeLessThanOrEqual(4000);
  expect(road.path.length).toBeGreaterThan(500);
  expect(road.path[0]).toEqual(winding[0].map(n => Number(n.toFixed(5))) as [number, number]);
  // A ferry lifts a walk to 12 km/h. A short walk at that speed is still a car route.
  expect((await provider(470000, 470 / 11.8 * 3600).route([[12.5, 41.9], [9.5, 40.9]], 'walk')).km).toBe(470);
  await expect(provider(5000, 5 / 11.8 * 3600).route([[12.5, 41.9], [12.55, 41.9]], 'walk')).rejects.toThrow('another travel mode');
  const none = osrm({ intervalMs: 0, fetch: (async () => Response.json({ code: 'NoRoute' }, { status: 400 })) as unknown as typeof fetch });
  await expect(none.route([[0, 0], [1, 1]], 'drive')).rejects.toThrow(NO_ROAD);
  const doc = { version: 1 as const, markers: [{ id: 'a', label: 'A', coordinates: winding[0] }, { id: 'b', label: 'B', coordinates: winding.at(-1)! }], routes: [{ id: 'r', mode: 'bike' as const, stops: ['a', 'b'], path: road.path, km: road.km }] };
  const link = await shareLink(doc, 'https://newmap.online/studio.html');
  expect(link.simplified).toBe(true);
  const back = await unpackLink(new URL(link.url!).hash);
  expect(back.routes![0]).toMatchObject({ km: 868, stops: ['a', 'b'] });
  expect(back.routes![0].path!.length).toBeGreaterThan(50);
});

test('Mercator is a supported flat map next to Equal Earth', () => {
  const base = { rotLng: 0, rotLat: 0, scale: 1, centerFlat: true }, area = (flat: 'equalEarth' | 'mercator', lat: number) => {
    const p = passportProjection('equalEarth', 1200, 800, { ...base, flat }), [w, h] = [p([1, lat])![0] - p([0, lat])![0], p([0, lat])![1] - p([0, lat + 1])![1]];
    return w * h / Math.cos((lat + .5) * Math.PI / 180);
  };
  expect(area('equalEarth', 60) / area('equalEarth', 0)).toBeCloseTo(1, 1);
  expect(area('mercator', 60) / area('mercator', 0)).toBeGreaterThan(3.8);
  // Both share the equator width and invert to the same place.
  for (const flat of ['equalEarth', 'mercator'] as const) {
    const v = { ...base, rotLng: -8, rotLat: 39, scale: 6, flat }, at = passportProjection('equalEarth', 1200, 800, v)([-8.6, 41.1])!;
    const back = unprojectPassport(at[0], at[1], v, 1200, 800, 'equalEarth')!;
    expect([back.lng, back.lat].map(n => Math.round(n * 1e4) / 1e4)).toEqual([-8.6, 41.1]);
    const to = anchoredZoom(v, 9, { x: 700, y: 300, width: 1200, height: 800 }, { x: 700, y: 300, width: 1200, height: 800 }, 'map');
    const before = unprojectPassport(700, 300, v, 1200, 800, 'equalEarth')!, after = unprojectPassport(700, 300, to, 1200, 800, 'equalEarth')!;
    expect(Math.hypot(before.lng - after.lng, before.lat - after.lat)).toBeLessThan(.01);
  }
  const doc = { version: 1, markers: [{ id: 'a', label: 'A', coordinates: [0, 0] }] };
  expect(validate({ ...doc, projection: 'mercator' }).projection).toBe('mercator');
  expect(validate({ ...doc, projection: 'equalEarth' }).projection).toBeUndefined();
  expect(() => validate({ ...doc, projection: 'gall' })).toThrow();
});

test('every UN member and observer has a label and a capital', async () => {
  const atlas = readAtlas(await Bun.file(import.meta.dir + '/../data/countries-50m.json').json());
  const names = new Set(atlas.labels.map(l => l.name));
  const members = 'Afghanistan,Albania,Algeria,Andorra,Angola,Antigua and Barbuda,Argentina,Armenia,Australia,Austria,Azerbaijan,Bahamas,Bahrain,Bangladesh,Barbados,Belarus,Belgium,Belize,Benin,Bhutan,Bolivia,Bosnia and Herzegovina,Botswana,Brazil,Brunei,Bulgaria,Burkina Faso,Burundi,Cabo Verde,Cambodia,Cameroon,Canada,Central African Republic,Chad,Chile,China,Colombia,Comoros,Republic of the Congo,Costa Rica,Côte d\'Ivoire,Croatia,Cuba,Cyprus,Czechia,North Korea,DR Congo,Denmark,Djibouti,Dominica,Dominican Republic,Ecuador,Egypt,El Salvador,Equatorial Guinea,Eritrea,Estonia,Eswatini,Ethiopia,Fiji,Finland,France,Gabon,Gambia,Georgia,Germany,Ghana,Greece,Grenada,Guatemala,Guinea,Guinea-Bissau,Guyana,Haiti,Honduras,Hungary,Iceland,India,Indonesia,Iran,Iraq,Ireland,Israel,Italy,Jamaica,Japan,Jordan,Kazakhstan,Kenya,Kiribati,Kuwait,Kyrgyzstan,Laos,Latvia,Lebanon,Lesotho,Liberia,Libya,Liechtenstein,Lithuania,Luxembourg,Madagascar,Malawi,Malaysia,Maldives,Mali,Malta,Marshall Islands,Mauritania,Mauritius,Mexico,Micronesia,Monaco,Mongolia,Montenegro,Morocco,Mozambique,Myanmar,Namibia,Nauru,Nepal,Netherlands,New Zealand,Nicaragua,Niger,Nigeria,North Macedonia,Norway,Oman,Pakistan,Palau,Panama,Papua New Guinea,Paraguay,Peru,Philippines,Poland,Portugal,Qatar,South Korea,Moldova,Romania,Russia,Rwanda,Saint Kitts and Nevis,Saint Lucia,Saint Vincent and the Grenadines,Samoa,San Marino,São Tomé and Príncipe,Saudi Arabia,Senegal,Serbia,Seychelles,Sierra Leone,Singapore,Slovakia,Slovenia,Solomon Islands,Somalia,South Africa,South Sudan,Spain,Sri Lanka,Sudan,Suriname,Sweden,Switzerland,Syria,Tajikistan,Thailand,Timor-Leste,Togo,Tonga,Trinidad and Tobago,Tunisia,Türkiye,Turkmenistan,Tuvalu,Uganda,Ukraine,United Arab Emirates,United Kingdom,Tanzania,United States,Uruguay,Uzbekistan,Vanuatu,Venezuela,Vietnam,Yemen,Zambia,Zimbabwe,Vatican City,Palestine'.split(',');
  expect(members.length).toBe(195);
  expect(members.filter(m => !names.has(m))).toEqual([]);
  const rows = await Bun.file(import.meta.dir + '/../data/context-cities.json').json() as [string, number, number, number, number][];
  const seats = rows.filter(r => r[4]);
  const far = members.filter(m => { const l = atlas.labels.find(x => x.name === m)!; const own = atlas.pieces.filter(p => p.name === m); return !seats.some(s => own.some(p => geoDistance(p.center, [s[1], s[2]]) <= p.radius + .01) || geoDistance(l.at, [s[1], s[2]]) < .02); });
  expect(far).toEqual([]);
});

test('disputed land follows the United Nations position, and open borders are dashed', async () => {
  for (const name of ['110m', '50m']) {
    const atlas = readAtlas(await Bun.file(import.meta.dir + `/../data/countries-${name}.json`).json());
    const at = (lng: number, lat: number) => pieceAt(atlas.pieces, [lng, lat])?.name;
    expect([at(34.2, 45.3), at(-13.2, 25.5), at(-11, 26.2), at(35.78, 33), at(33.4, 35.3), at(45, 9.7)])
      .toEqual(['Ukraine', 'Western Sahara', 'Western Sahara', 'Syria', 'Cyprus', 'Somalia']);
    expect(at(20.9, 42.6)).toBe('Kosovo');
    expect(atlas.open.coordinates.length).toBeGreaterThan(4);
  }
  // Any other world-atlas file still works.
  const { disputed: _, ...plain } = await Bun.file(import.meta.dir + '/../data/countries-110m.json').json();
  expect(readAtlas(plain).open.coordinates).toEqual([]);
});

test('a route keeps a built-in or own travel icon and refuses anything else', () => {
  const own = 'data:image/webp;base64,UklGRgAA', with_ = (icon?: string): MapSpec => ({ ...trip, routes: [{ ...trip.routes![0], icon }] });
  for (const icon of ['plane', 'car', 'dot', own]) expect(validate(with_(icon)).routes![0].icon).toBe(icon);
  for (const icon of ['bus', 'train', 'ship']) expect(validate(with_(icon)).routes![0].icon).toBeUndefined();
  expect(validate(with_()).routes![0]).not.toHaveProperty('icon');
  for (const icon of ['rocket', 'toString', 'https://example.org/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,' + 'A'.repeat(20000), own + '"><script>']) expect(() => validate(with_(icon))).toThrow('icon');
});

test('pins carry text and weight, and wrong values are refused', () => {
  const base = { version: 1, clusterFrom: 8, markers: [{ id: 'a', label: 'Flat', coordinates: [-9.1, 38.7], text: ' €450K ', weight: 5200 }] };
  const spec = validate(base);
  expect(spec.markers[0]).toMatchObject({ text: '€450K', weight: 5200 }); expect(spec.clusterFrom).toBe(8);
  for (const bad of [{ text: 'x'.repeat(17) }, { weight: -1 }, { weight: Number.NaN }])
    expect(() => validate({ ...base, markers: [{ ...base.markers[0], ...bad }] })).toThrow();
  for (const clusterFrom of [1, 2.5, 1001]) expect(() => validate({ ...base, clusterFrom })).toThrow();
  expect(parseData('name,lat,lon,text,weight\nA,38,-9,€1M,3\nB,39,-9,a long sentence about it,\n').markers.map(m => [m.text, m.weight])).toEqual([['€1M', 3], [undefined, undefined]]);
  expect(parseData(JSON.stringify(toGeoJSON(spec))).markers[0]).toMatchObject({ text: '€450K', weight: 5200 });
});
test('heat is relative to the hottest place', () => {
  expect(heatWeights([{ weight: 10 }, { weight: 5 }, {}])).toEqual([1, .5, 0]);
  expect(heatWeights([{}, {}])).toEqual([1, 1]);
});
