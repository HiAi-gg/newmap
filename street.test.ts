import {test, expect} from "bun:test";
import {mountWithStreets, search} from "./standalone";

test("street selection, attribution, timeout, late cleanup and fallback", async () => {
  const noop = () => {};
  const ctx = new Proxy({}, {get: () => noop});
  const el = () => ({clientWidth:360,style:{},closest:()=>null,getContext:()=>ctx,
    remove:noop,append:noop,setAttribute:noop,querySelectorAll:()=>[],replaceChildren:noop});
  const globals = {document:{createElement:el},ResizeObserver:class {observe(){} disconnect(){}}, cancelAnimationFrame:noop};
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis,globals);
  try {
    let children: any[] = [];
    const host = {...el(),replaceChildren:(...nodes:any[])=>{ children = nodes }};
    const map = mountWithStreets(host as unknown as HTMLElement,{version:1,markers:search("Lisbon")});
    let id: string | null = null, destroyed = 0;
    const instance = {select:(v:string|null)=>{id=v},destroy:()=>{destroyed++}};
    map.select("Lisbon");
    expect(await map.streets({attribution:"Demo",open:async()=>instance})).toBe(true);
    expect<string | null>(id).toBe("Lisbon");
    expect(children[2].textContent).toBe("Demo");
    expect(await map.streets({attribution:"Demo",open:async()=>{throw Error("offline")}})).toBe(false);
    expect(children[0].hidden).toBe(false);
    expect(destroyed).toBe(1);
    expect(await map.streets({attribution:"Demo",open:async()=>{await Bun.sleep(20);return instance}},1)).toBe(false);
    await Bun.sleep(30);
    expect(destroyed).toBe(2);
    expect(children[2].textContent).toBe("");
    map.destroy();
  } finally {
    for(const key of Object.keys(globals)) {
      if(old[key]) Object.defineProperty(globalThis,key,old[key]);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
