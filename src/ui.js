const payload=JSON.parse(document.getElementById('payload').textContent),scene=payload.scene;
const el=id=>document.getElementById(id), dataUri=(type,data)=>'data:'+type+';base64,'+data;
const defaultCam={azimuth:45,elevation:32,...scene.camera},initial={camera:defaultCam,mode:'orbit',zoneMode:'function',zoom:1,pan:[0,0]};
let view={...initial,...payload.view,camera:{...defaultCam,...payload.view?.camera}},kind=payload.kind??'',hidden=new Set(),query='',zoneFilter='',report,matched=[],visible=[],drag,filters={};

let inspected=null;
const presetAxes={city:'城市特色',design:'设计补充'};
function tags(p,axis){
  if(axis==='design')return designFilterTags(p.classification);
  if(axis==='category'||axis==='space')return [p.classification[axis]];
  return [...(p.designTags??[]),...(p.members??[]).flatMap(m=>m.designTags??[])].map(t=>t.ref);
}
function groupButtons(parent,key,title,options){
  const field=document.createElement('fieldset'),legend=document.createElement('legend'),chips=document.createElement('div');
  field.className='filter-set';legend.textContent=title;chips.className='chips';field.append(legend,chips);
  for(const {value,label,description} of options){
    const b=document.createElement('button');b.type='button';b.dataset.axis=key;b.dataset.value=value;b.textContent=label;
    b.setAttribute('aria-pressed','false');if(description)b.title=description;
    b.onclick=()=>{
      const active=new Set(filters[key]??[]);
      if(!value)active.clear();else if(active.has(value))active.delete(value);else active.add(value);
      filters[key]=[...active];refresh();
    };
    chips.append(b);
  }
  parent.append(field);
}
for(const [key,title] of Object.entries({category:'建筑类别',space:'空间构成',design:'设计取向'})){
  const values=key==='design'?designVocabulary(payload.vocabulary.design):payload.vocabulary[key];
  groupButtons(el('axes'),key,title,[{value:'',label:'全部'},...values.map(value=>({value,label:value}))]);
}
const restoredSubtypes=document.createElement('div');el('axes').append(restoredSubtypes);
const extras=document.createElement('details'),summary=document.createElement('summary'),hint=document.createElement('p');
summary.textContent='设计取向补充项（可选）';
hint.className='meta';hint.textContent='城市特色和设计补充用于细化设计取向。两组均可留空，也可多选。';
extras.append(summary,hint);el('axes').append(extras);
for(const [axis,title] of Object.entries(presetAxes)){
  const pack=scene.designPresets?.find(p=>p.kind===axis),sub=document.createElement('details'),head=document.createElement('summary');head.textContent=title;sub.append(head);extras.append(sub);
  if(pack){
    const buttons=(title,terms)=>groupButtons(sub,'preset-'+axis,title,terms.map(t=>({value:pack.id+'@'+pack.version+'/'+t.id,label:t.label,description:t.definition+' · '+t.guidance})));
    if(axis==='city'&&pack.terms.some(t=>t.group)){
      for(const family of designFamilies)buttons(family,pack.terms.filter(t=>t.group===family));
      const ungrouped=pack.terms.filter(t=>!designFamilies.includes(t.group));
      if(ungrouped.length)buttons(pack.title,ungrouped);
    }else buttons(pack.title,pack.terms);
  }
  else{const hint=document.createElement('small');hint.textContent='本图尚未接入'+title+'预制包';sub.append(hint);}
}
function syncChips(){
  const saved=(filters.design??[]).filter(knownDesignSubtype);
  if(restoredSubtypes.dataset.values!==JSON.stringify(saved)){
    restoredSubtypes.dataset.values=JSON.stringify(saved);restoredSubtypes.replaceChildren();
    if(saved.length)groupButtons(restoredSubtypes,'design','已恢复的细分筛选',saved.map(value=>({value,label:value})));
  }
  for(const b of el('axes').querySelectorAll('button[data-axis]')){
    const active=filters[b.dataset.axis]??[];
    b.setAttribute('aria-pressed',b.dataset.value?active.includes(b.dataset.value):active.length===0);
  }
}
function download(filename,data,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function state(){return {mapId:scene.mapId,revision:scene.revision,view:{...view,visible:visible.map(p=>p.id)},kind,query,filters,hidden:[...hidden],zoneFilter};}
function select(id){view.selected=id;inspected={id};refresh();}
function section(){
  const ps=visible.filter(p=>p.rect);if(!ps.length){el('profile').textContent='无可见地块';return;}
  const k=el('axis').value==='EW'?0:1,t=1-k, lo=[0,1].map(n=>Math.min(...ps.map(p=>p.rect[n]))),hi=[0,1].map(n=>Math.max(...ps.map(p=>p.rect[n]+p.rect[n+2])));
  const at=lo[t]+(hi[t]-lo[t])*Number(el('cut').value)/100;
  const poly=[];for(const p of ps)for(const m of p.members)for(const f of faces(m.rings)){for(let j=1;j+1<f.length;j++){const tri=[f[0],f[j],f[j+1]],cuts=[];
    for(let i=0;i<3;i++){const a=tri[i],b=tri[(i+1)%3];if((a[t]<=at&&b[t]>at)||(b[t]<=at&&a[t]>at)){const u=(at-a[t])/(b[t]-a[t]);cuts.push([a[k]+(b[k]-a[k])*u,a[2]+(b[2]-a[2])*u]);}}
    if(cuts.length===2)poly.push(cuts);}}
  const peak=Math.max(1,...scene.parcels.flatMap(p=>p.members.flatMap(m=>m.rings.flat().map(v=>v[2]))));
  el('profile').innerHTML='<svg viewBox="0 0 900 76" class="section-chart">'+poly.map(s=>'<line stroke="#47796a" x1="'+((s[0][0]-lo[k])*890/(hi[k]-lo[k]))+'" x2="'+((s[1][0]-lo[k])*890/(hi[k]-lo[k]))+'" y1="'+(70-s[0][1]*65/peak)+'" y2="'+(70-s[1][1]*65/peak)+'"/>').join('')+'</svg><small>'+el('axis').value+' · '+at.toFixed(2)+' '+esc(scene.units.horizontal)+' · 纵轴 0–'+peak+' '+esc(scene.units.vertical)+'</small>';
}
function informationFor(p){return [...(p.skillNotes??[]),...(payload.previewNotes??[]).filter(n=>n.parcelId===p.id)];}
function noteText(n){return n.label+' · '+(typeof n.value==='object'?JSON.stringify(n.value):n.value)+(n.unit?' '+n.unit:'')+' — '+n.reason+'（'+n.source+'，'+n.skillId+' '+n.version+'）';}
if(payload.board)mountClassification(payload.board,el('classReview'));
const reportCache=new Map();
function reportFor(k){
  const key=JSON.stringify([view.visible,k==='functionalZones'&&view.zoneMode,k==='streetConnectivity'&&view.selected,k==='occlusion'&&[view.camera,view.roads,view.buildings,view.samplesPerUnit]]);
  if(reportCache.get(k)?.key!==key)reportCache.set(k,{key,value:analyze(k,scene,{...view,pickable:k==='occlusion'})});
  return reportCache.get(k).value;
}
function drawDetail(){
  const container=el('detail');container.replaceChildren();container.hidden=true;if(!inspected)return;
  const info=inspectHit(scene,inspected,kind,reportFor);if(!info)return;
  container.hidden=false;
  function line(tag,txt){const node=document.createElement(tag);node.textContent=txt;container.append(node);}
  line('h2',info.title);line('p',info.definition);
  for(const row of info.sections){line('h3',names[row.kind]);line('p',row.text);}
  if(info.item?.classification){
    for(const text of info.tagLines)line('p',text);
    for(const n of informationFor(info.item))line('p',noteText(n));
  }
}
function refresh(){
  matched=scene.parcels.filter(p=>[p.id,p.no,p.name,...p.members.map(m=>m.name)].join(' ').toLowerCase().includes(query.toLowerCase())&&Object.entries(filters).every(([k,values])=>!values?.length||tags(p,k).some(v=>values.includes(v))));
  if(zoneFilter)matched=matched.filter(p=>{
    const rows=zones([p],view.zoneMode).rows;
    if(rows.some(r=>r.label===zoneFilter))return true;
    if(!rows.length||view.zoneMode==='function')return false;
    const c=normalizeParcelClassification(p.classification),prefix=view.zoneMode==='combined'?(p.zone??p.use)+' · ':'';
    return [c.design,c.designSubtype,c.designDetail].some(v=>v&&prefix+v===zoneFilter);
  });
  visible=matched.filter(p=>!hidden.has(p.id));view.visible=visible.map(p=>p.id);
  if(!visible.some(p=>p.id===view.selected))view.selected=visible[0]?.id;
  if(inspected?.pick&&inspected.key!==JSON.stringify([kind,view.visible,view.zoneMode,!!view.nearby,view.camera,view.roads,view.buildings,view.mode]))inspected=inspected.id?{id:inspected.id}:null;
  syncChips();
  if(inspected?.id&&scene.parcels.some(p=>p.id===inspected.id)&&!visible.some(p=>p.id===inspected.id))inspected=null;
  report=kind?reportFor(kind):null;
  el('analysisControls').hidden=!['functionalZones','streetConnectivity'].includes(kind);
  el('zoneControl').hidden=kind!=='functionalZones';el('allZones').hidden=kind!=='functionalZones';
  el('nearControl').hidden=kind!=='streetConnectivity';
  el('map').innerHTML=drawing(scene,view,report);
  el('plan').setAttribute('aria-pressed',view.mode==='plan');el('orbit').setAttribute('aria-pressed',view.mode!=='plan');
  el('az').value=view.camera.azimuth;el('el').value=view.camera.elevation;el('theme').value=kind;el('zone').value=view.zoneMode;
  for(const k of ['roads','buildings'])el(k).checked=view[k]!==false;el('labels').checked=!!view.labels;el('nearby').checked=!!view.nearby;
  el('count').textContent=visible.length+' / '+scene.parcels.length+' 地块可见';
  el('list').innerHTML=matched.map(p=>'<div class="row"><input type="checkbox" data-toggle="'+esc(p.id)+'" aria-label="显隐 '+esc(p.name)+'" '+(!hidden.has(p.id)?'checked':'')+'><button data-select="'+esc(p.id)+'" aria-current="'+(p.id===view.selected)+'">'+esc([p.no,p.name].filter(Boolean).join(' · '))+'</button></div>').join('');
  drawDetail();
  if(el('cut').closest('details').open)section();
  document.dispatchEvent(new CustomEvent('map-view-updated',{detail:view.selected}));
}
const heading=mapHeading(scene);el('title').textContent=document.title=heading.title;el('subtitle').textContent=heading.subtitle;el('units').textContent='水平 '+scene.units.horizontal+' / 高程 '+scene.units.vertical+' · 拖动旋转，Shift 拖动平移';
el('model').href=dataUri('model/gltf-binary',payload.model);if(view.visible){const active=new Set(view.visible);hidden=new Set(scene.parcels.filter(p=>!active.has(p.id)).map(p=>p.id));}
el('list').onclick=e=>{const b=e.target;if(b.dataset.select)select(b.dataset.select);if(b.dataset.toggle){b.checked?hidden.delete(b.dataset.toggle):hidden.add(b.dataset.toggle);refresh();}};
for(const mode of ['plan','orbit'])el(mode).onclick=()=>{view.mode=mode;refresh();};
el('search').oninput=e=>{query=e.target.value;refresh();};el('theme').onchange=e=>{kind=e.target.value;if(inspected?.pick)inspected=inspected.id?{id:inspected.id}:null;zoneFilter='';refresh();};
el('zone').onchange=e=>{view.zoneMode=e.target.value;zoneFilter='';refresh();};el('allZones').onclick=()=>{zoneFilter='';refresh();};
for(const id of ['labels','roads','buildings','nearby'])el(id).onchange=e=>{view[id]=e.target.checked;refresh();};
for(const [id,k] of [['az','azimuth'],['el','elevation']])el(id).oninput=e=>{view.camera={...view.camera,[k]:+e.target.value};refresh();};
el('axis').onchange=el('cut').oninput=section;el('cut').closest('details').ontoggle=e=>{if(e.target.open)section();};
for(const [id,ratio] of [['minus',.83],['plus',1.2]])el(id).onclick=()=>{view.zoom=Math.max(.15,Math.min(8,view.zoom*ratio));refresh();};
el('reset').onclick=()=>{Object.assign(view,{camera:{...defaultCam},pan:[0,0],zoom:1});refresh();};
el('hideAll').onclick=()=>{matched.forEach(p=>hidden.add(p.id));refresh();};el('showAll').onclick=()=>{matched.forEach(p=>hidden.delete(p.id));refresh();};
el('clear').onclick=()=>{filters={};hidden.clear();inspected=null;zoneFilter='';query=el('search').value='';refresh();};
const map=el('map');map.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,target:e.target.closest('[data-id]')?.dataset.id,member:e.target.closest('[data-member]')?.dataset.member,pick:e.target.closest('[data-pick]')?.dataset.pick,legend:e.target.closest('[data-legend]')?.dataset.legend};map.setPointerCapture(e.pointerId);};
map.onpointerup=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)<4){if(kind==='functionalZones'&&drag.legend)zoneFilter=drag.legend;else if(drag.target||drag.pick){inspected={id:drag.target,member:drag.member,pick:drag.pick,key:JSON.stringify([kind,view.visible,view.zoneMode,!!view.nearby,view.camera,view.roads,view.buildings,view.mode])};if(visible.some(p=>p.id===drag.target))view.selected=drag.target;}else inspected=null;}
  else if(view.mode==='plan'||e.shiftKey)view.pan=[view.pan[0]+dx*1040/map.clientWidth,view.pan[1]+dy*1040/map.clientWidth];
  else view.camera={azimuth:((view.camera.azimuth+dx*.5+540)%360)-180,elevation:Math.max(5,Math.min(85,view.camera.elevation-dy*.35))};
  drag=null;refresh();};
map.onwheel=e=>{e.preventDefault();view.zoom=Math.max(.15,Math.min(8,view.zoom*(e.deltaY<0?1.1:.91)));refresh();};
map.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();view.camera={azimuth:((view.camera.azimuth+(e.key==='ArrowLeft'?-5:e.key==='ArrowRight'?5:0)+540)%360)-180,elevation:Math.max(5,Math.min(85,view.camera.elevation+(e.key==='ArrowUp'?5:e.key==='ArrowDown'?-5:0)))};refresh();};
el('tasks').onclick=()=>download('inventory.json',JSON.stringify(payload.inventory??scene.parcels,null,2));
el('sources').onclick=()=>download('sources.json',JSON.stringify(scene.parcels.map(p=>({id:p.id,classification:p.classificationEvidence,facts:p.facts})),null,2));
el('saveView').onclick=()=>download('view.json',JSON.stringify(state(),null,2));
el('loadView').onchange=async e=>{try{const saved=JSON.parse(await e.target.files[0].text());if(saved.mapId!==scene.mapId||saved.revision!==scene.revision)throw Error('地图版本不匹配');
    inspected=null;view={...initial,...saved.view};kind=saved.kind;query=el('search').value=saved.query??'';filters=Object.fromEntries(Object.entries(saved.filters??{}).filter(([k,v])=>Array.isArray(v)&&['category','space','design','preset-city','preset-design'].includes(k)));hidden=new Set(saved.hidden??[]);zoneFilter=saved.zoneFilter??'';
    if(filters.design)filters.design=[...new Set(filters.design.map(designFilterValue))];
    if(zoneFilter&&view.zoneMode!=='function'){
      const parts=zoneFilter.split(' · ');parts[parts.length-1]=designFilterValue(parts.at(-1));zoneFilter=parts.join(' · ');
    }
    refresh();
  }catch(err){alert(err.message);}};
el('relations').onclick=()=>download('relations.json',JSON.stringify({state:state(),report},null,2));
el('png').onclick=()=>{const svg=map.querySelector('svg'),im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);c.toBlob(b=>download((kind||'map')+'.png',b,'image/png'));URL.revokeObjectURL(im.src);};im.src=URL.createObjectURL(new Blob([svg.outerHTML],{type:'image/svg+xml'}));};
refresh();
