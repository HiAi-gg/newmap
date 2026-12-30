import {expect,test} from 'bun:test';
import {api} from './server';
import {archive} from './service';
import {resolveView} from './engine/compat';
import example from './examples/legacy.json';
const base='http://127.0.0.1:48591/';
test('saved links are opt-in, read only and fail closed',async()=>{
  const records=archive(example);
  const id=example[0].id;
  const query=new URLSearchParams({map:id});
  const req=new Request(base+'v1/maps/'+id);
  expect((await api(req,base)).status).toBe(404);
  expect(()=>resolveView(query)).toThrow();
  expect(()=>archive([...example,...example])).toThrow();
  expect(()=>archive([{...example[0],markers:[{id:'p',name:'p',lat:91,lon:0}]}])).toThrow();
  const res=await api(req,base,records);
  expect(res.headers.get('cache-control')).toBe('no-store');
  const view=resolveView(query,await res.json());
  expect(view.annotations.markers.map(m=>m.id)).toEqual(['a','b']);
  expect<number[][]>(view.annotations.routes[0].coordinates).toEqual(example[0].routes[0].coordinates);
  expect(view.state.showPhysical).toBe(true);
  expect((await api(new Request(req,{method:'DELETE'}),base,records)).status).toBe(404);
});
test('legacy projection, camera, layers and dateline',async()=>{
  const get=(path:string)=>api(new Request(base+path),base).then(r=>r.json());
  const view=await get('v1/view?projection=orthographic&flip=1&cities=1&lat=35&lon=179&physical=1');
  const resolved=resolveView(new URL(view.embedUrl).searchParams);
  expect(resolved.lookAt).toEqual([179,35]);
  expect(resolved.state).toMatchObject({projection:'orthographic',flipped:true,showCities:true,showPhysical:true});
  expect((await get('v1/places?q=Uluru'))[0].kind).toBe('landmark');
  const line=await get('v1/geodesic?from=179,0&to=-179,0');
  expect(line.path.every((p:number[])=>Math.abs(p[0])>=179)).toBe(true);
});

import {parseData,route,fitMarkers,compose,decode} from './standalone';
test('Portuguese district CSV keeps zeros, disallows duplicates and does not expand geometry into URLs', async()=>{
  const data=parseData(await Bun.file(import.meta.dir+'/examples/portugal.csv').text());
  expect(data.values?.['PT-02']).toBe(0);
  expect(Object.keys(data.values!)).toHaveLength(18);
  expect(decode(new URL(compose(data,base).url!).hash)).toEqual(data);
  for (const input of ['PT-01,1\npt-01,2','PT-01,','PT-01,2\n620,3']) expect(()=>parseData('code,value\n'+input)).toThrow();
});
test('all routing profiles and dateline camera',async()=>{
  for(const mode of ['walk','bike','drive'] as const){
    const provider=await route([[179,12],[-179,12]],mode,async(p,requested)=>{expect(requested).toBe(mode);return p});
    const projection=fitMarkers(provider.path,640,420);
    expect(projection.scale()).toBeGreaterThan(10000);
    for(const p of provider.path)expect(projection(p)![0]).toBeWithin(0,641);
  }
});
test('saved overlays require real booleans',()=>{
  for(const overlays of [null, [], 'false', {cities:'false'}, {physical:1}])
    expect(()=>archive([{...example[0], overlays}])).toThrow('Invalid overlays');
});
