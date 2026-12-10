import {kinds} from './geometry.js';
import {designPath} from './classification-orientation.js';
// Positive overlap distinguishes travel along a road from a single corner touch.
function crossesRoad(a,b,rect){
  if(a[0]===b[0]&&a[1]===b[1])return false;
  let start=0,end=1;
  for(let axis=0;axis<2;axis++){
    const step=b[axis]-a[axis],lo=rect[axis],hi=lo+rect[axis+2];
    if(step===0){if(a[axis]<lo||a[axis]>hi)return false;continue;}
    const t0=(lo-a[axis])/step,t1=(hi-a[axis])/step;
    start=Math.max(start,Math.min(t0,t1));end=Math.min(end,Math.max(t0,t1));
  }
  return end-start>1e-8;
}
export function inspectHit(scene,hit,mode,getReport){
  const objects=new Map([...scene.parcels,...(scene.roads??[]),...(scene.sites??[])].map(p=>[p.id,p]));
  const name=id=>objects.get(id)?.name??id;
  const brief=lines=>lines.length>3?lines.slice(0,3).join('；')+'。共 '+lines.length+' 项。':lines.join('；');
  const unit=scene.units.horizontal,zunit=scene.units.vertical,amount=n=>Number(n.toFixed(2));
  const sections=[],ids=new Set(),focusedGroups=new Map();
  let title='',definition='',item=objects.get(hit.id),part=item?.members?.find(m=>m.id===hit.member);
  const focus=(id,group)=>{ids.add(id);if(group!=null){if(!focusedGroups.has(id))focusedGroups.set(id,new Set());focusedGroups.get(id).add(group);}};
  const matches=(id,group)=>ids.has(id)&&(!focusedGroups.has(id)||group==null||focusedGroups.get(id).has(group));
  const who=peak=>name(peak.parcelId)+' · '+(objects.get(peak.parcelId)?.members.find(m=>m.id===peak.member)?.name??peak.group);
  const add=(kind,text)=>{if(text)sections.push({kind,text});};
  const coverText=r=>name(r.frontParcel)+'（'+r.frontParts.join('、')+'）遮住 '+name(r.backParcel)+'（'+r.backParts.join('、')+'）约 '+amount(r.sourceFraction*100)+'% 的投影面积';
  const streetText=e=>name(e.from)+' → '+name(e.to)+'，沿路网 '+amount(e.distance)+' '+unit+(e.function?'，目的地用途为'+e.function:'');
  const mark=hit.pick??'',cut=mark.indexOf(':'),type=cut<0?mark:mark.slice(0,cut),arg=mark.slice(cut+1);
  if(['mesh','rise','peak'].includes(type)){
    const r=getReport('roofElevation'),peaks=arg.split(',').map(i=>r.peaks[Number(i)]);
    if(peaks.some(p=>!p))return;
    for(const p of peaks)focus(p.parcelId,p.group);
    title={mesh:'屋顶三角网边',rise:'屋顶高差连线',peak:'屋顶高点'}[type];
    definition=peaks.map(p=>who(p)+' '+amount(p.z)+' '+zunit).join(' → ')+(peaks.length===2?'，高差 '+amount(Math.abs(peaks[1].z-peaks[0].z))+' '+zunit:'');
  }else if(type==='route'){
    const [a,b]=JSON.parse(arg);const r=getReport('streetConnectivity'),edge=[...r.rows,...r.nearby].find(e=>e.from===a&&e.to===b);
    if(!edge)return;focus(a);focus(b);title='沿街入口之间的路网路径';definition=streetText(edge);
  }else if(type==='cover'){
    const r=getReport('occlusion'),pairs=[...r.rows,...r.roads],found=arg.split(',').map(i=>pairs[Number(i)]).filter(Boolean);
    if(!found.length)return;
    title='当前视角的遮挡区域';definition=found.map(coverText).join('。');
    for(const e of found){focus(e.frontParcel,e.frontGroup);focus(e.backParcel,e.backGroup);}
  }else if(item){
    focus(item.id,part?.group??part?.id);
    const road=scene.roads?.some(r=>r.id===item.id);
    const roles={building:'建筑白模构件',water:'水体',terrain:'地形',site:'场地',ground:'地面'};
    title=part?part.name:item.name??item.id;
    definition=type==='gate'?'沿街入口 · '+name(item.id):part?(roles[part.role]??part.role)+' · '+name(item.id):road?'路网中的道路地块':item.use??item.classification?.category??'场地';
    if(item.classification){
      const c=item.classification,design=designPath({value:c.design,subtype:c.designSubtype,detail:c.designDetail});
      definition+=' · '+[c.category,c.space,design].filter(Boolean).join(' / ');
    }
  }else return;
  for(const k of [mode,...kinds].filter((v,i,a)=>v&&a.indexOf(v)===i)){
    const r=getReport(k);
    if(k==='roofElevation'){
      const peaks=r.peaks.filter(p=>matches(p.parcelId,p.group));
      if(peaks.length)add(k,brief(peaks.map(p=>who(p)+' '+amount(p.z)+' '+zunit)));
    }else if(k==='streetConnectivity'){
      const gates=r.gates.filter(g=>ids.has(g.parcelId));
      const roadBounds=(scene.roads??[]).filter(road=>ids.has(road.id)&&road.rect).map(road=>road.rect);
      const routes=[...r.rows,...r.nearby].filter(e=>ids.has(e.from)||ids.has(e.to)||
        roadBounds.some(rect=>e.path.some((b,i)=>i>0&&crossesRoad(e.path[i-1],b,rect))));
      const seen=new Set(),items=[];
      for(const e of routes){const key=JSON.stringify([e.from,e.to]);if(!seen.has(key)){items.push(streetText(e));seen.add(key);}}
      if(!items.length)items.push(...gates.map(g=>name(g.parcelId)+' 有沿街入口'));
      items.push(...r.isolated.filter(id=>ids.has(id)).map(id=>name(id)+' 缺少可接入路网的沿街入口'));
      add(k,brief(items));
    }else if(k==='functionalZones'){
      const groups=r.rows.filter(row=>row.parcels.some(id=>ids.has(id)));
      add(k,groups.map(row=>row.label+' · '+row.parcels.map(name).join('、')).join('；'));
    }else{
      const related=[...r.rows,...r.roads].filter(e=>matches(e.frontParcel,e.frontGroup)||matches(e.backParcel,e.backGroup));
      if(related.length&&type!=='cover')add(k,related.slice(0,3).map(coverText).join('；')+(related.length>3?'。共 '+related.length+' 组关系，完整结果见关系 JSON。':''));
    }
  }
  const tagLines=[];
  if(item?.classification){
    for(const [scope,owner] of [['地块',item],['构件',part]]){
      for(const tag of owner?.designTags??[]){
        const pack=scene.designPresets?.find(p=>tag.ref.startsWith(p.id+'@'+p.version+'/'));
        const term=pack?.terms.find(t=>tag.ref.endsWith('/'+t.id));
        if(term)tagLines.push(scope+'「'+(owner.name??owner.id)+'」 · '+term.label+' · '+tag.reason+'（'+tag.source+'）');
      }
    }
  }
  return {title,definition,sections,tagLines,ids:[...ids],item,member:part};
}
