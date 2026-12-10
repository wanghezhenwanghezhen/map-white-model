// Embedded reports share a selection with their immediate, same-origin host.
if(parent!==window&&/^https?:$/.test(location.protocol)){
  const modules=new Set(['city','atlas','rules','workflow','evidence']);
  const identity={mapId:scene.mapId,revision:scene.revision,sceneHash:payload.sceneHash};
  const byId=new Map(scene.parcels.map(p=>[p.id,p]));
  const panel=document.createElement('section'),main=document.querySelector('main');
  panel.className='sheet inspector';panel.hidden=true;main.before(panel);
  let active='city',previous;
  const emit=fields=>parent.postMessage({kind:'qianyu-map-selection',...identity,...fields},location.origin);
  function showPanel(){
    main.hidden=active!=='city';main.style.display=main.hidden?'none':'';panel.hidden=!main.hidden;
    if(panel.hidden)return;
    const p=byId.get(view.selected);panel.replaceChildren();
    function line(tag,text){const node=document.createElement(tag);node.textContent=text;panel.append(node);return node;}
    line('h2',{atlas:'逐地块制作单',rules:'建筑分类',workflow:'规划与制作状态',evidence:'依据与来源'}[active]);
    const pick=line('select','');pick.setAttribute('aria-label','查看地块');for(const row of scene.parcels)pick.add(new Option(row.name+' · '+(row.no??row.id),row.id));
    pick.value=p?.id??'';pick.onchange=()=>locate(pick.value);
    if(!p)return;
    line('h3',p.name);
    if(active==='atlas'||active==='evidence')for(const note of informationFor(p))line('p',noteText(note));
    if(active==='rules'){
      const c=normalizeParcelClassification(p.classification);
      for(const [key,title] of Object.entries({category:'建筑类别',space:'空间构成',design:'设计取向'})){
        const value=key==='design'?designPath({value:c.design,subtype:c.designSubtype,detail:c.designDetail}):c[key];
        line('p',title+' · '+value+'　'+(p.classificationEvidence?.axes?.[key]?.reason??''));
      }
      for(const s of c.secondary??[])line('p','辅助取向 · '+designPath(s)+' · '+s.part);
      for(const i of c.influences??[])line('p','影响元素 · '+i.value+' · '+i.part);
      line('button','查看分类与审核依据').onclick=()=>el('classReview').click();
    }else if(active==='evidence'){
      for(const s of p.classificationEvidence?.sources??[]){line('p',s.note??'');if(s.url&&/^https?:\/\//i.test(s.url)){const a=line('a',s.title);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';}else line('p',s.title+' '+(s.citation??''));}
      for(const f of p.facts??[])line('p',[f.field,f.value,f.unit,f.source].filter(v=>v!=null).join(' · '));
    }else if(active==='workflow'){
      line('p','规划动作 · '+p.planningAction);line('p','位置 · '+(p.placement??(p.rect?'supplied':'unplaced')));
      line('p','待补 · '+(p.gaps.join('、')||'无'));
    }else{
      const task=payload.inventory.find(i=>i.id===p.id);line('p','构件数 · '+(task?.members.length??0));
      for(const m of task?.members??[])line('p',m.name+' · '+m.id);
      for(const t of task?.productionTasks??[])line('p',t.name+' · '+t.componentId);
    }
  }
  function locate(id){
    if(!byId.has(id))return;
    if(!visible.some(p=>p.id===id)){el('clear').click();}
    select(id);
  }
  document.addEventListener('map-view-updated',()=>{
    const id=view.selected??'';if(previous===id)return;previous=id;showPanel();emit({parcel:id});
  });
  window.addEventListener('message',event=>{
    const d=event.data;
    if(event.source!==parent||event.origin!==location.origin||d?.kind!=='qianyu-map-command'||!modules.has(d.module))return;
    if(Object.entries(identity).some(([k,v])=>d[k]!==undefined&&d[k]!==v))return;
    if(d.parcel&&!byId.has(d.parcel))return;
    active=d.module;if(d.parcel)locate(d.parcel);showPanel();emit({module:active,parcel:view.selected??''});
  });
  emit({ready:true});
}
