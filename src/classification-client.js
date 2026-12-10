// This function is embedded in the offline review sheet and in the preview.
export function mountClassification(board,trigger,{autoOpen=false,submit}={}) {
  const make=(tag,text,attrs={})=>{
    const node=document.createElement(tag);if(text!=null)node.textContent=text;
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));return node;
  };
  const dialog=make('dialog',null,{class:'class-dialog','aria-label':'建筑分类复核'});
  const form=make('form'),heading=make('h2','建筑分类复核'),summary=make('p'),entries=make('div');
  const close=make('button','关闭',{type:'button'}),mode=make('button','检查全部分类',{type:'button'});
  const toolbar=make('div',null,{class:'class-tools'});toolbar.append(heading,close);
  const msg=make('p',null,{role:'status','aria-live':'polite'});
  const actor=make('input',null,{placeholder:'审核人姓名','aria-label':'审核人'});
  const send=make('button',submit?'保存决定并继续':'下载分类决定',{type:'submit'});
  const confirm=make('input',null,{type:'checkbox'}),confirmation=make('label');
  confirmation.append(confirm,' 我已复核本次修改涉及的后续判断');
  const footer=make('div',null,{class:'class-footer'});footer.append(actor,confirmation,send,msg);
  const guide=make('details');guide.append(make('summary','主取向、细分、辅助取向和影响元素有什么区别？'));
  guide.append(make('p','主取向描述整体，细分说明这一取向的具体类型。辅助取向用于另一处有独立依据的实体或部位。影响元素记录可辨认的设计借鉴。'),
    make('p','改造项目保留旧殿时，可据其年代与形制填写“历史建筑 › 中国古建”。现代建筑的具体风格、参数化设计，以及景观中的自然景观，可写在主取向细分中。传统坡顶对当代展馆的影响可注明部位和出处。'));
  form.append(toolbar,summary,guide,mode,entries,footer);dialog.append(form);document.body.append(dialog);
  close.onclick=()=>dialog.close();
  const canEdit=board.state!=='awaiting_research';
  let all=board.state!=='awaiting_human',initialized=false;
  const controls=[];
  function input(label,value='',multi=false) {
    const node=make(multi?'textarea':'input'),wrap=make('label',label);node.value=value??'';wrap.append(node);return {node,wrap};
  }
  function sources(parent,refs,ids) {
    for(const s of refs.filter(s=>!ids||ids.includes(s.id))){
      const line=make('p',null,{class:'class-source'});
      if(s.url&&/^https?:\/\//i.test(s.url)){const a=make('a',s.title,{href:s.url,target:'_blank',rel:'noopener noreferrer'});line.append(a);}
      else line.append(s.title+' · '+(s.citation??''));line.append(' — '+s.note);parent.append(line);
    }
  }
  function relationships(field,initial) {
    const box=make('fieldset'),rows=[];box.append(make('legend',field==='secondary'?'辅助设计取向':'影响元素'));
    const add=make('button','添加一项',{type:'button'});box.append(add);
    function line(v={}){
      const wrap=make('div',null,{class:'class-rel'}),label=input('名称',v.value),detail=input('下级细分',v.detail),part=input('作用部位',v.part),reason=input('判断依据',v.reason);
      const remove=make('button','移除',{type:'button'});wrap.append(label.wrap);if(field==='secondary')wrap.append(detail.wrap);
      wrap.append(part.wrap,reason.wrap,remove);box.insertBefore(wrap,add);
      const rec={wrap,label,detail,part,reason,original:v};rows.push(rec);remove.onclick=()=>{wrap.remove();};
    }
    for(const v of initial??[])line(v);add.onclick=()=>line();
    return {box,read:()=>rows.filter(r=>r.wrap.isConnected).map(r=>{
      const claim={value:r.label.node.value.trim(),part:r.part.node.value.trim(),reason:r.reason.node.value.trim()};
      if(field==='secondary'){
        const detail=r.detail.node.value.trim();if(detail)claim.detail=detail;
        if(r.original.value===claim.value&&r.original.subtype&&detail===r.original.detail)claim.subtype=r.original.subtype;
      }
      if(['value','part','reason','detail'].every(key=>claim[key]===r.original[key]))claim.sourceIds=r.original.sourceIds;
      return claim;
    })};
  }
  function render(){
    if(initialized)return;initialized=true;
    for(const row of board.rows){
      const card=make('section',null,{class:'class-card'});card.dataset.pending=String(!!row.pending.length);
      card.append(make('h3',row.name+' · '+row.id));
      if(row.subject!==row.name)card.append(make('p','现实参照：'+row.subject));
      const editors={};controls.push({row,editors});
      for(const a of board.axes){
        const v=a.axis==='design'?normalizeDesignClaim(row.axes.design):row.axes[a.axis],unresolved=v.status==='unresolved';
        const head=make('h4',a.label+' · '+(v.value==='unknown'?'待核':v.value));card.append(head);
        card.append(make('p',a.question));if(v.landmarkRole)card.append(make('p','现实识别范围：'+v.landmarkRole.scope+' · '+v.landmarkRole.reason));
        if(v.status==='supported'&&row.researcher)card.append(make('small','研究记录：'+row.researcher));
        const t=v.status==='supported'?'有据判断':v.status==='human'?'人工判断':v.status==='human_deferred'?'人工保留未知':'待补依据';
        card.append(make('p',t+' · '+v.reason));if(v.reference)card.append(make('p','人审依据：'+v.reference));
        if(v.detail||v.subtype)card.append(make('p','主取向细分：'+[...new Set([v.subtype,v.detail].filter(Boolean))].join(' › ')));
        for(const [k,label] of [['secondary','辅助取向'],['influences','影响元素']])for(const rel of v[k]??[]){
          card.append(make('p',label+'：'+(k==='secondary'?designPath(rel):rel.value)+' · '+rel.part+' · '+rel.reason));
          sources(card,row.sources,rel.sourceIds);
        }
        sources(card,row.sources,v.sourceIds??[]);
        if(!canEdit)continue;
        const chosen=make('input',null,{type:'checkbox'});chosen.checked=unresolved;
        const toggle=make('label');toggle.append(chosen,unresolved?'处理此项':'更正此项');card.append(toggle);
        const panel=make('div',null,{class:'class-editor'}),value=input('分类结论',v.value==='unknown'?'':v.value);
        if(row.vocabulary?.[a.axis]?.length){
          const list=make('datalist',null,{id:'values-'+controls.length+'-'+a.axis});
          const values=a.axis==='design'?designVocabulary(row.vocabulary.design):row.vocabulary[a.axis];
          for(const word of values)list.append(make('option',null,{value:word}));
          value.wrap.append(list);value.node.setAttribute('list',list.id);
        }
        const reason=input('理由','',true),ref=input('现实来源或现场观察记录','',true),defer=make('input',null,{type:'checkbox'}),lab=make('label');
        lab.append(defer,' 现有依据仍不足，保留未知');panel.append(value.wrap,reason.wrap,ref.wrap,lab);
        const e={chosen,panel,value,reason,ref,defer};editors[a.axis]=e;
        if(a.axis==='category'){e.scope=input('如判为地标，填写现实识别范围',v.landmarkRole?.scope);panel.append(e.scope.wrap);}
        if(a.axis==='design'){
          e.detail=input('主取向细分',v.detail);e.secondary=relationships('secondary',v.secondary);e.influences=relationships('influences',v.influences);
          panel.append(e.detail.wrap,e.secondary.box,e.influences.box);
        }
        chosen.onchange=()=>{panel.hidden=!chosen.checked;};panel.hidden=!chosen.checked;card.append(panel);
      }
      if(row.searches.length){const notes=make('details');notes.append(make('summary','已查资料'));for(const s of row.searches)notes.append(make('p',s.query+' · '+s.outcome));card.append(notes);}
      entries.append(card);
    }
  }
  function show(){
    render();summary.textContent=board.mapId+' · '+board.revision+' · '+(board.state==='awaiting_research'?'等待检索 '+board.researchCount+' 个对象':board.state==='awaiting_human'?'检索后仍待人工判断 '+board.humanCount+' 个对象':'全部对象已完成分类，可抽查并更正');
    for(const c of entries.children)c.hidden=!all&&c.dataset.pending!=='true';
    mode.hidden=board.state!=='awaiting_human';mode.textContent=all?'只看待判对象':'检查全部分类';footer.hidden=!canEdit;
    if(!dialog.open)dialog.showModal();
  }
  mode.onclick=()=>{all=!all;show();};trigger.onclick=show;
  form.onsubmit=async event=>{
    event.preventDefault();msg.textContent='';
    try{
      const records=[];
      for(const {row,editors} of controls){
        const axes={};for(const [axis,e] of Object.entries(editors))if(e.chosen.checked){
          const reason=e.reason.node.value.trim(),reference=e.ref.node.value.trim(),value=e.value.node.value.trim();
          if(!reason||(!e.defer.checked&&(!reference||!value)))throw Error(row.name+'：请填写判断、理由和现实来源，或选择保留未知并说明原因。');
          const d=e.defer.checked?{defer:true,reason}:{value,reason,reference,claim:{}};
          if(!d.defer&&axis==='category'&&/地标|landmark/i.test(value))d.claim.landmarkRole={scope:e.scope.node.value.trim(),reason,sourceIds:['human-reference']};
          if(!d.defer&&axis==='design'){
            const original=normalizeDesignClaim(row.axes.design),detail=e.detail.node.value.trim();
            const subtype=canonicalDesign(value)===original.value&&detail===original.detail?original.subtype:null;
            d.claim={detail:detail||undefined,subtype:subtype??null,secondary:e.secondary.read(),influences:e.influences.read()};
          }
          axes[axis]=d;
        }
        if(Object.keys(axes).length)records.push({id:row.id,axes,confirmFollowing:confirm.checked});
      }
      if(!actor.value.trim()||!records.length)throw Error('请填写审核人并选择需要处理的分类项。');
      const packet={action:'human',revision:board.revision,hash:board.hash,reviewer:actor.value.trim(),records};
      if(submit){
        send.disabled=true;const result=await submit(packet);msg.textContent=result.resumeError?'决定已保存，重算需要处理：'+result.resumeError:'决定已保存 · '+(result.state==='ready'?'已完成分类':'仍有待判项');
        const again=make('button','载入最新判断',{type:'button'});again.onclick=()=>location.reload();footer.append(again);
      }
      else{const a=make('a'),u=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));a.href=u;a.download='classification-decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);msg.textContent='已下载。在交互终端用 classification --job JOB --packet classification-decisions.json 导入并续算。';}
    }catch(err){send.disabled=false;msg.textContent=err.message;}
  };
  if(autoOpen)show();return show;
}
