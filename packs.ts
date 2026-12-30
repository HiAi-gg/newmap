import {validate, type Marker} from "./spec";

type Entry = Marker & {kind:string; country:string; aliases:string[]};
const fold = (s:string) => s.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
export function searchPack(raw:unknown) {
  if (!Array.isArray(raw) || raw.length > 50000) throw Error("Invalid pack");
  const ids = new Set<string>();
  const entries = raw.map((entry:Entry) => {
    const marker = validate({version:1, markers:[entry]}).markers[0];
    if (ids.has(marker.id) || !["airport","region","country","poi","city"].includes(entry.kind)
      || typeof entry.country !== "string" || !/^[A-Z]{2}$/.test(entry.country)
      || !Array.isArray(entry.aliases) || entry.aliases.length > 50
      || entry.aliases.some(s=>typeof s !== "string" || s.length > 200)) throw Error("Invalid pack entry");
    ids.add(marker.id);
    return {place:{...marker,country:entry.country,kind:entry.kind},
      keys:[marker.label,...entry.aliases].map(fold)};
  });
  return (q:string,country="") => {
    const term = fold(q);
    if (!term || term.length > 120) return [];
    return entries.filter(e=>(!country || country.toUpperCase()===e.place.country)
      && e.keys.some(k=>k.startsWith(term)))
      .sort((a,b)=>Number(b.keys.includes(term))-Number(a.keys.includes(term)))
      .slice(0,20).map(e=>e.place);
  };
}
export function coordinateQuery(q:string):Marker | undefined {
  if (!/^\s*[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?\s*$/.test(q)) return;
  const [lon,lat] = q.split(",").map(Number);
  if (Math.abs(lon)>180 || Math.abs(lat)>90) return;
  return {id:"pin:"+crypto.randomUUID(),label:lon+", "+lat,coordinates:[lon,lat]};
}
