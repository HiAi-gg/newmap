import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { strict as assert } from 'node:assert';
const endpoint = new URL(process.argv[2] ?? "http://127.0.0.1:48591/mcp");
const client = new Client({name:"newmap-acceptance",version:"1.0.0"});
async function invoke(name:string,args:Record<string,unknown>) {
  const result = await client.callTool({name, arguments:args});
  assert(!result.isError);
  const items = result.content as {type:string;text:string}[];
  assert.equal(items[0].type,'text');
  return JSON.parse(items[0].text);
}
try {
  await client.connect(new StreamableHTTPClientTransport(endpoint));
  const tools=await client.listTools();
  for (const name of ['compose_map','search_cities']) assert(tools.tools.some(t=>t.name===name));
  const markers=[];
  for(const [q,country] of [['Lisbon','PT'],['Porto','PT'],['Madrid','ES']]) {
    const found=await invoke('search_cities',{q,country});
    const url=new URL('v2/places',endpoint);
    url.search=new URLSearchParams({q,country}).toString();
    const direct=await (await fetch(url)).json();
    assert.deepEqual(found,direct);
    assert.equal(found[0].label,q);
    markers.push(found[0]);
  }
  const spec={version:1,markers,flight:true};
  const link=await invoke('compose_map',spec);
  const rest=await (await fetch(new URL('v2/compose',endpoint),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)
  })).json();
  assert.deepEqual(link,rest);
  assert.equal(new URL(link.url).origin,endpoint.origin);
  assert.deepEqual(link.spec.markers.map((m:{coordinates:number[]})=>m.coordinates),markers.map(m=>m.coordinates));
  assert.equal((await fetch(link.url)).status,200);
  console.log(endpoint.host,client.getServerVersion(),tools.tools.length,'tools, REST = MCP, three stops OK');
} finally { await client.close(); }
