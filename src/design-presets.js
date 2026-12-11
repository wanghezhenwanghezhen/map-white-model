const textValue=v=>typeof v==='string'&&v.trim().length>0;
const identifier=v=>textValue(v)&&/^[a-z][a-z0-9-]*$/.test(v);
function requireValue(condition,message){if(!condition)throw Error(message);}
function distinct(list,key){return new Set(list.map(v=>v?.[key])).size===list.length;}
export const CITY_CATALOG_SCHEMA='urban-form-keywords/city/5';
export const PREVIOUS_CITY_SCHEMA='urban-form-keywords/city/4';
export const DESIGN_LABELS=Object.freeze(["容积率高","容积率低","退台式","悬挑式","围合式","穿插式","扭转式","流线型","覆土式","架空式","下沉式","廊桥式","向心式","鱼骨式","点式","硬质景观","软质景观","岛链式","台地式","几何式","下凹式","曲折式","空中步道","口袋公园","滨水空间","TOD社区","综合体","立体绿化","过渡空间","构筑物","微地形塑造"]);
export const CITY_PRESET_GROUPS=Object.freeze(['历史建筑','折衷／改造建筑','现代建筑','景观','功能建筑']);
const commonHistoricalDirections=new Set(['地方营造体系','传统建筑类型','遗址']);
export function validateDesignPacks(packs=[],meta={},parcels=[]){
  requireValue(Array.isArray(packs)&&distinct(packs,'id')&&distinct(packs,'kind'),'Use at most one city and one design pack per map');
  const terms=new Set();
  const floorAreaRatios=new Set();
  for(const p of packs){
    requireValue(identifier(p.id)&&textValue(p.version)&&textValue(p.title)&&['design','city'].includes(p.kind),'Invalid design preset identity');
    requireValue(p.kind!=='city'||(textValue(p.city)&&p.city===meta.city),'City preset must match mapMeta.city');
    const grouped=p.kind==='city'&&[CITY_CATALOG_SCHEMA,PREVIOUS_CITY_SCHEMA].includes(p.provenance?.schema);
    const sharedDesign=p.kind==='design'&&p.id==='design-supplement'&&p.version==='1.0.0';
    requireValue(Array.isArray(p.sources)&&(grouped||sharedDesign||p.sources.length)&&distinct(p.sources,'id')&&p.sources.every(s=>textValue(s.id)&&textValue(s.title)&&/^https?:\/\//.test(s.url)),'Invalid preset sources');
    const sources=new Set(p.sources.map(s=>s.id));
    if(grouped){
      const origin=p.provenance;
      requireValue(origin.version===p.version&&origin.city===p.city&&/^[0-9a-f]{64}$/.test(origin.rulesSha256)&&/^[0-9a-f]{64}$/.test(origin.recordSha256),'Invalid city preset provenance');
      requireValue(Array.isArray(p.terms)&&p.terms.length===20&&distinct(p.terms,'id')&&distinct(p.terms,'label')&&p.terms.every(t=>CITY_PRESET_GROUPS.includes(t.group)),'Expected 20 distinct grouped city terms');
      requireValue(new Set(p.terms.map(t=>t.group)).size===CITY_PRESET_GROUPS.length,'City preset must include all five groups');
      const references=p.cityReferences??[];
      requireValue(Array.isArray(references)&&distinct(references,'id')&&references.every(r=>
        textValue(r?.id)&&Array.isArray(r.sourceIds)&&r.sourceIds.every(id=>sources.has(id))),'Invalid city reference or source');
      const referenceIds=new Set(references.map(r=>r.id));
      for(const term of p.terms){
        for(const ids of [term.referenceIds,term.evidenceIds]){
          requireValue(ids===undefined||(Array.isArray(ids)&&ids.every(id=>referenceIds.has(id))),'Unknown city reference on '+term.id);
        }
        if(term.orientations!==undefined)requireValue(Array.isArray(term.orientations)&&term.orientations.every(v=>CITY_PRESET_GROUPS.includes(v)),'Invalid term orientations: '+term.id);
      }
    }else if(sharedDesign){
      requireValue(Array.isArray(p.terms)&&p.terms.length===DESIGN_LABELS.length&&distinct(p.terms,'id')&&
        p.terms.every((term,index)=>term.label===DESIGN_LABELS[index]),'Expected the 31 shared design terms in published order');
    }else{
      requireValue(Array.isArray(p.terms)&&p.terms.length===20&&distinct(p.terms,'id')&&distinct(p.terms,'label'),'City and legacy presets need 20 distinct terms');
    }
    for(const t of p.terms){
      const localClaim=grouped&&(t.group==='功能建筑'||(t.group==='历史建筑'&&!commonHistoricalDirections.has(t.label)));
      requireValue(identifier(t.id)&&[t.label,t.definition,t.guidance].every(textValue)&&Array.isArray(t.sourceIds)&&(sharedDesign||(grouped&&!localClaim)||t.sourceIds.length)&&t.sourceIds.every(id=>sources.has(id)),'Missing definition, generation guidance or sources: '+t.id);
      const ref=p.id+'@'+p.version+'/'+t.id;
      terms.add(ref);
      if(sharedDesign&&['容积率高','容积率低'].includes(t.label))floorAreaRatios.add(ref);
    }
  }
  function checkTags(tags,owner,plotRatios){
    const refs=tags??[];
    requireValue(Array.isArray(refs)&&distinct(refs,'ref'),'Invalid designTags on '+owner);
    for(const t of refs){
      requireValue(terms.has(t.ref)&&textValue(t.reason)&&textValue(t.source),'Unknown preset term or missing object evidence on '+owner);
      if(floorAreaRatios.has(t.ref))plotRatios.add(t.ref);
    }
  }
  for(const row of parcels){
    const plotRatios=new Set();
    checkTags(row.designTags,row.id,plotRatios);
    for(const member of row.members??[]){
      if(member.designTags!==undefined)checkTags(member.designTags,row.id+'/'+(member.buildingId??member.id),plotRatios);
    }
    requireValue(plotRatios.size<2,'Conflicting floor area ratio tags on '+row.id);
  }
}
export function mapHeading(scene){
  const m=scene.mapMeta??{},sample=m.example===true,city=m.city?.trim();
  const place=city?(city.endsWith('市')?city:city+'市')+'地图':(scene.title??scene.mapId);
  const title='地图编辑辅助工具·'+(sample?'使用示意·':'')+place+(sample&&m.partial?'（局部）':'');
  const buildings=new Set();let unresolved=false;
  for(const p of scene.parcels){
    const members=(p.members??[]).filter(m=>m.role==='building'&&m.kind!=='bridge');
    if(!members.length&&p.planningAction==='building'&&!p.host)unresolved=true;
    for(const member of members){if(member.buildingId)buildings.add(member.buildingId);else unresolved=true;}
  }
  const count=unresolved?(buildings.size?'已识别 '+buildings.size+' 栋，另有待核':'建筑数待核'):buildings.size+' 栋建筑';
  const date=m.updatedAt??'时间待补';
  const subtitle=['Map Edit Assist',...(sample?['Example']:[]),scene.parcels.length+' 个地块',count,date].join(' · ');
  if(scene.schema==='map-edit-assist.source/1'){
    if(scene.source?.format==='work-order')return {title,subtitle:['工单地块',count,'候选白模 · 设计值见逐栋制作单'].join(' · ')};
    const note=scene.source?.format==='osm'?'OSM 轮廓':'规划图区域';
    return {title,subtitle:[note+' '+scene.parcels.length+' 项','候选灰模 · 高度来源见制作单',scene.source?.attribution].filter(Boolean).join(' · ')};
  }
  return {title,subtitle};
}
