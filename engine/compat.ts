import { parseViewQuery, isProjection, isTier } from './query';
import { parseThemeQuery } from './constants';
import { lookAtCamera } from './camera';
import { PLACE_SEED } from './poi';
import { line, point } from '../layers';
import type { MapMarker, MapRoute } from './annotations';
import type { MapEngineState } from './engine';

export const places = PLACE_SEED.map(p => ({...p, id: p.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+p.lon.toFixed(2)+'-'+p.lat.toFixed(2)}));
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function text(input:unknown, max = 256):string {
  if(typeof input !== 'string' || input.length>max || !input.trim()) throw Error('Invalid map text');
  return input;
}
function item(input: Record<string,unknown>) {
  const color = input.color == null ? undefined : text(input.color);
  if(color && !/^#[a-f0-9]{6}$/i.test(color)) throw Error('Invalid color');
  return {id:text(input.id),name:text(input.name),color};
}
export function legacyMap(input:unknown) {
  const m = input as Record<string,unknown>;
  if(!m || typeof m.id!=='string' || !uuid.test(m.id) || !isProjection(m.projection) || !isTier(m.tier)
    || !Array.isArray(m.markers) || !Array.isArray(m.routes) || m.markers.length>10000 || m.routes.length>1000)
    throw Error('Invalid saved map');
  const markers:MapMarker[] = m.markers.map(p=>{
    const [lon,lat] = point([p.lon,p.lat]);
    return {...item(p),lon,lat,kind:p.kind == null ? undefined : text(p.kind)};
  });
  const routes:MapRoute[] = m.routes.map(r=>({...item(r),coordinates:line(r.coordinates)}));
  if(new Set(markers.map(p=>p.id)).size!==markers.length || new Set(routes.map(r=>r.id)).size!==routes.length)
    throw Error('Duplicate object');
  if (m.overlays !== undefined && (!m.overlays || typeof m.overlays !== "object" || Array.isArray(m.overlays) || Object.values(m.overlays).some(v => typeof v !== "boolean"))) throw Error("Invalid overlays");
  const {dggs,tissot,cities,landmarks,physical,graticule} = (m.overlays ?? {}) as Record<string,unknown>;
  const overlays = {dggs:!!dggs,tissot:!!tissot,cities:!!cities,landmarks:!!landmarks,physical:!!physical,graticule:!!graticule};
  return {id:m.id,title:text(m.title),projection:m.projection,tier:m.tier,theme:parseThemeQuery(text(m.theme)),overlays,markers,routes};
}
export function resolveView(params:URLSearchParams, data?:ReturnType<typeof legacyMap>) {
  const q = parseViewQuery(params);
  if(q.mapId && q.mapId !== data?.id) throw Error('Map unavailable. Ask the author for its export.');
  const flags=data?.overlays ?? q.overlays;
  const state:MapEngineState = {
    projection:data?.projection ?? q.projection,theme:data?.theme ?? q.theme,tier:data?.tier ?? q.tier,
    chrome:q.chrome,flipped:q.flipped,showCities:flags.cities,showPhysical:flags.physical,
    showDggs:flags.dggs,showGraticule:flags.graticule,showLandmarks:flags.landmarks,showTissot:flags.tissot,
  };
  return {state,lookAt:q.lookAt,annotations:{places,markers:data?.markers ?? [],routes:data?.routes ?? []}};
}
export function viewResult(params:URLSearchParams, base:string) {
  const q=parseViewQuery(params);
  const {projection,theme,chrome,tier,flipped:flip,overlays}=q;
  const url=new URL('/embed',base);
  const query=new URLSearchParams({projection,theme,chrome,tier});
  if(flip) query.set('flip','1');
  for(const [key,yes] of Object.entries(overlays)) if(yes) query.set(key,'1');
  const camera=q.lookAt?lookAtCamera(...q.lookAt,projection,flip):null;
  if(camera) {query.set('lon',String(camera.lon));query.set('lat',String(camera.lat));}
  if(q.mapId) {
    if(!uuid.test(q.mapId)) throw Error('Invalid map ID');
    query.set('map',q.mapId);
  }
  url.search=query.toString();
  return {projection,theme,chrome,tier,flip,overlays,camera,embedUrl:url.href};
}
