export interface MapPin {
  id: string; lat: number; lng: number;
  name?: string; status?: string;
  kind?: 'city' | 'place' | 'saved';
}
export interface PinCluster<T extends MapPin = MapPin> {
  id: string; lat: number; lng: number; count: number; label: string; members: T[];
}
const single = <T extends MapPin>(pin: T): PinCluster<T> =>
  ({ id: pin.id, lat: pin.lat, lng: pin.lng, count: 1, label: pin.name ?? pin.id, members: [pin] });

/** Deterministic geographic grid. The selected pin always stays separate. */
export function clusterPins<T extends MapPin>(pins: readonly T[], zoomScale: number, selectedId = ''): PinCluster<T>[] {
  if (pins.length <= 80 || zoomScale >= 3.2) return pins.map(single);
  const cell = Math.max(2.5, 14 / Math.max(.75, zoomScale));
  const buckets = new Map<string, T[]>();
  const result: PinCluster<T>[] = [];
  for (const pin of pins) {
    if (pin.id === selectedId) { result.push(single(pin)); continue; }
    const key = Math.floor((pin.lng + 180) / cell) + ':' + Math.floor((pin.lat + 90) / cell);
    const list = buckets.get(key);
    if (list) list.push(pin); else buckets.set(key, [pin]);
  }
  for (const [key, members] of buckets) {
    if (members.length === 1) { result.push(single(members[0])); continue; }
    result.push({
      id: 'cluster:' + key, count: members.length, members,
      lat: members.reduce((s, m) => s + m.lat, 0) / members.length,
      lng: members.reduce((s, m) => s + m.lng, 0) / members.length,
      label: (members[0].name ?? '') + ' +' + (members.length - 1),
    });
  }
  return result;
}

/** Group projected points closer than `radius` pixels. Separate groups survive panning. */
export function screenClusters<T extends { id: string; x: number; y: number }>(points: T[], radius: number, keep?: string) {
  const grid = new Map<string, { anchor: T; members: T[] }[]>();
  const out: { anchor: T; members: T[] }[] = [];
  for (const point of points) {
    if (point.id === keep) { out.push({ anchor: point, members: [point] }); continue; }
    const cx = Math.floor(point.x / radius), cy = Math.floor(point.y / radius);
    let best: { anchor: T; members: T[] } | undefined, distance = radius;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++)
      for (const group of grid.get(x + ',' + y) ?? []) {
        const d = Math.hypot(group.anchor.x - point.x, group.anchor.y - point.y);
        if (d < distance) { distance = d; best = group; }
      }
    if (best) { best.members.push(point); continue; }
    const group = { anchor: point, members: [point] }, key = cx + ',' + cy;
    const list = grid.get(key);
    if (list) list.push(group); else grid.set(key, [group]);
    out.push(group);
  }
  return out;
}

/** Heat of each place from 0 to 1. Without weights every place counts the same. */
export function heatWeights(list: { weight?: number }[]) {
  const top = Math.max(0, ...list.map(m => m.weight ?? 0));
  return list.map(m => top ? (m.weight ?? 0) / top : 1);
}
