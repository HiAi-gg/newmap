import { expect, test } from 'bun:test';
import { parseData, toGeoJSON } from '../layers';
import { validate, type MapSpec } from '../spec';
import * as edit from './edit';
import { integrations } from './integrate';
import templates from './templates.json';

const ids = (s: MapSpec) => s.markers.map(m => m.id).join('');
const base = (): MapSpec => validate({ version: 1, markers: ['a', 'b', 'c'].map((id, i) => ({ id, label: id.toUpperCase(), coordinates: [i, i] })), flight: true });

test('the classic flight flag becomes a route and stays readable for old clients', () => {
  const spec = edit.open(base());
  expect(spec.routes?.[0]).toMatchObject({ mode: 'flight', stops: ['a', 'b', 'c'] });
  expect(edit.moveMarker(spec, 'c', 0)).toMatchObject({ flight: true });
  expect(edit.setMode(spec, 'walk').flight).toBeUndefined();
  expect(edit.setMode(spec, null).routes).toBeUndefined();
});
test('reordering, moving and deleting keep routes valid and drop stale road geometry', () => {
  const road = edit.editRoute(edit.setMode(edit.open(base()), 'walk'), 'route', { path: [[0, 0], [2, 2]], km: 3, minutes: 9 });
  expect(road.routes?.[0].km).toBe(3);
  const moved = edit.moveMarker(road, 'c', 0);
  expect(ids(moved)).toBe('cab'); expect(moved.routes?.[0]).toEqual({ id: 'route', mode: 'walk', stops: ['c', 'a', 'b'] });
  expect(edit.editMarker(road, 'b', { label: 'New' }).routes?.[0].path).toHaveLength(2);
  expect(edit.editMarker(road, 'b', { coordinates: [5, 5] }).routes?.[0].path).toBeUndefined();
  expect(edit.removeMarkers(road, new Set(['b'])).routes?.[0].stops).toEqual(['a', 'c']);
  expect(validate(edit.addMarker(road, { id: 'd', label: 'D', coordinates: [9, 9] }, 'route')).routes?.[0].stops).toEqual(['a', 'b', 'c', 'd']);
});
test('merging renames clashing ids and linked data replaces only its own layer', () => {
  const merged = validate(edit.merge(edit.open(base()), base()));
  expect(new Set(merged.markers.map(m => m.id)).size).toBe(6); expect(merged.routes).toHaveLength(2);
  const layered = { ...edit.open(base()), layers: [{ id: 's', name: 'Feed' }] };
  const one = edit.syncLayer(layered, 's', parseData('id,name,lat,lon\n1,One,1,2\n2,Two,3,4'));
  const two = validate(edit.syncLayer(one, 's', parseData('id,name,lat,lon\n2,Two moved,5,6')));
  expect(two.markers.map(m => m.label)).toEqual(['A', 'B', 'C', 'Two moved']);
});
test('import accepts common spreadsheets and export keeps the details', () => {
  const spec = parseData('\uFEFFName;Latitude;Lng;Colour;Link\nLisbon;38.72;-9.14;#A3265E;javascript:alert(1)');
  expect(spec.markers[0]).toMatchObject({ label: 'Lisbon', coordinates: [-9.14, 38.72] });
  expect(spec.markers[0].url).toBeUndefined();
  const back = parseData(JSON.stringify(toGeoJSON({ ...spec, markers: [{ ...spec.markers[0], description: 'Note', icon: 'camera' }] })));
  expect(back.markers[0]).toMatchObject({ label: 'Lisbon', description: 'Note', icon: 'camera' });
});
test('every template is a valid public map and every code example uses it safely', () => {
  for (const t of templates) expect(validate(t.document).title).toBe(t.name);
  const evil = validate({ version: 1, title: '</script><b>', markers: [{ id: 'x', label: "it's </script>", coordinates: [1, 2] }] });
  const html = integrations(evil, 'https://example.org/studio.html', 'https://example.org').find(i => i.name === 'JavaScript')!.code[0];
  expect(html.split('</script>')).toHaveLength(2);
});
