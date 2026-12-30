import { createMapEngine } from './engine/engine';
import { legacyMap, resolveView, uuid } from './engine/compat';
const output=document.querySelector('output')!;
async function mount() {
  const params=new URLSearchParams(location.search);
  const id=params.get('map');
  let saved;
  if(id) {
    if(!uuid.test(id) || location.protocol==='file:') throw Error();
    const res=await fetch('/v1/maps/'+id,{credentials:'omit',cache:'no-store',redirect:'error'});
    if(!res.ok) throw Error();
    saved=legacyMap(await res.json());
    document.title=saved.title;
  }
  const {state,annotations,lookAt}=resolveView(params,saved);
  const app=createMapEngine(document.querySelector('svg')!,document.querySelector('main')!,state,{
    onCoords(){},onState(){},onToast(){},onInspect(name,description){output.textContent=name+' · '+description}
  });
  app.setAnnotations(annotations);
  await app.ready;
  if(lookAt) app.lookAt(...lookAt);
  window.addEventListener('pagehide',event=>{if(!event.persisted)app.destroy()});
}
mount().catch(()=>{output.textContent='Map unavailable. Ask the author for its export.'});
