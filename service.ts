import { legacyMap, places, viewResult } from './engine/compat';
import { distortionFromArgs, lookAtFromArgs, measureFromArgs } from './engine/inspector';
import { UN_TRUE_AREAS, SCALE_TIERS, MAP_THEMES } from './engine/constants';
import { DEFAULT_OVERLAYS } from './engine/annotations';

export function archive(input:unknown) {
  if(!Array.isArray(input)) throw Error('Expected an array of public exports');
  const records = new Map<string,ReturnType<typeof legacyMap>>();
  for(const entry of input){
    const row=legacyMap(entry);
    if(records.has(row.id)) throw Error('Duplicate map ID');
    records.set(row.id,row);
  }
  return records;
}
export const routes:Record<string,string> = {
  '/health':'health','/v1/catalog':'catalog','/v1/view':'get_view','/v1/places':'places',
  '/v1/areas':'true_areas','/v1/lookat':'look_at','/v1/geodesic':'geodesic','/v1/distortion':'distortion'
};
const number={type:'number'};
const string={type:'string'};
const pair={type:'array',items:number,minItems:2,maxItems:2};
const options = {projection:string, tier:string, lon:number,lat:number,flip:{type:'boolean'}};
/** Every local tool only reads or calculates. Nothing is stored and no outside service is called. */
export const readOnly={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
function tool(name:string, description:string,properties:Record<string,unknown>,required:string[]=[]){
  return {name,description,inputSchema:{type:'object',properties,required},annotations:readOnly};
}
export const readTools = [
  tool('health','Check local service health',{}),
  tool('catalog','List available projections and routes',{}),
  tool('get_view','Build a map view and embed URL',{...options,theme:string,chrome:string,...Object.fromEntries(Object.keys(DEFAULT_OVERLAYS).map(k=>[k,{type:'boolean'}]))}),
  tool('look_at','Point the camera at a location',options,['lon','lat']),
  tool('geodesic','Measure an arc between [longitude, latitude] points',{from:pair,to:pair,steps:number},['from','to']),
  tool('distortion','Calculate projection distortion',options),
  tool('true_areas','Read reference areas',{}),
  tool('places','Find overview cities and landmarks',{q:string,kind:string,limit:number})
];
export function read(name:string,args:Record<string,unknown>,base:string) {
  const params=new URLSearchParams(Object.entries(args).map(([k,v])=>[k,String(v)]));
  switch(name){
    case 'health': return {ok:true,app:'newmap'};
    case 'catalog': return {projections:['equalEarth','mercator','orthographic'],tiers:Object.keys(SCALE_TIERS),themes:Object.keys(MAP_THEMES),overlays:DEFAULT_OVERLAYS,rest:[...Object.keys(routes),'/v2/compose','/v2/places'],endpoints:{mcp:new URL('/mcp',base).href}};
    case 'get_view': return viewResult(params,base);
    case 'true_areas': return UN_TRUE_AREAS;
    case 'geodesic': return measureFromArgs(args);
    case 'distortion': return distortionFromArgs(args);
    case 'look_at': {
      const cam=lookAtFromArgs(args);
      const url=new URL('/embed',base);
      url.search=new URLSearchParams({projection:cam.projection,lon:String(cam.lon),lat:String(cam.lat)}).toString();
      if(cam.flip)url.searchParams.set('flip','1');
      return {...cam,embedUrl:url.href};
    }
    case 'places': {
      const term=String(args.q??'').toLowerCase();
      return places.filter(p=>(!args.kind || args.kind==='all' || p.kind===args.kind) &&
        (p.name+' '+p.country).toLowerCase().includes(term)).slice(0,Math.min(200,Math.max(1,Number(args.limit)||50)));
    }
    default: throw Error('Unknown view');
  }
}
