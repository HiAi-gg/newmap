import {test, expect} from 'bun:test';
import * as sdk from './standalone';
import {createMapEngine} from './engine';
import {api} from './server';
import metadata from './package.json';
import registry from './server.json';

test('1.x opens a pre-existing v1 fragment and preserves author coordinates',()=>{
  const hash='#map=%7B%22version%22%3A1%2C%22markers%22%3A%5B%7B%22id%22%3A%22a%22%2C%22label%22%3A%22Porto%22%2C%22coordinates%22%3A%5B-8.61%2C41.15%5D%7D%5D%7D';
  const spec=sdk.decode(hash);
  expect(spec.markers[0].coordinates).toEqual([-8.61,41.15]);
  expect(sdk.decode(new URL(sdk.compose(spec,'https://example.org/').url!).hash)).toEqual(spec);
  for(const fn of [sdk.mount,sdk.itinerary,sdk.parseData,createMapEngine]) expect(typeof fn).toBe('function');
});

test('release metadata matches the local server and advertised composition inputs',async()=>{
  const rpc=async(method:string)=>(await api(new Request('http://127.0.0.1:48591/mcp',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{}}),
  }),'http://127.0.0.1:48591/')).json();
  expect(registry.version).toBe(metadata.version);
  expect((await rpc('initialize')).result.serverInfo.version).toBe(metadata.version);
  const tools=(await rpc('tools/list')).result.tools;
  for(const tool of tools) expect([tool.name,tool.annotations]).toEqual([tool.name,{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}]);
  const props=tools.find((t:{name:string})=>t.name==='compose_map').inputSchema.properties;
  expect(Object.keys(props)).toEqual(expect.arrayContaining(['version','markers','style','flight','values']));
});
