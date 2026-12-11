import {productionRows,identity} from './buildings.js';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {need} from './model.js';
import {glb} from './glb.js';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const signature = value => digest(JSON.stringify(value));
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const stages = ['parcel','white','detail','style'];
const fields = {parcel:['use'],white:['height','roofForm'],detail:['facadeBays','facadeDetail'],style:['materials','palette']};
const routeKinds = {地标建筑:[],商店建筑:['shop-profile','prototype'],装饰建筑:['module','arrangement'],
  居民区:['residential-profile'],公共景观:['landscape-program','landscape-preset']};
const requirements = {'shop-profile':['name','program'],'prototype':['form','parts'],module:['moduleType','dimensions'],
  arrangement:['pattern','parameters'],'residential-profile':['housingType','access','spacing'],
  'landscape-program':['zones','paths'],'landscape-preset':['elements','spacing']};
const assetKinds = ['plan','reference','model','section','render','annotation'];
const weightOk = v => Number.isFinite(v) && v>=0 && v<=1;
function checkedFile(base,file){
  need(typeof file==='string' && !path.isAbsolute(file),'Use a relative resource path');
  const abs=fs.realpathSync(path.resolve(base,file));
  const rel=path.relative(fs.realpathSync(base),abs);
  need(rel && rel!=='..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel),'Resource outside catalog');
  return fs.readFileSync(abs);
}

function resolveRoute(p,binding,catalog,base){
  const tags=p.rawTags??{};
  const mapped=[];
  if(tags.shop && tags.shop!=='no')mapped.push('商店建筑');
  if(['residential','apartments','terrace','house','detached'].includes(tags.building))mapped.push('居民区');
  if(['park','garden'].includes(tags.leisure))mapped.push('公共景观');
  const classified=p.classification?.category;
  const category=binding.category??classified??(mapped.length===1?mapped[0]:null);
  const issues=[],sources=[];
  if(!Object.hasOwn(routeKinds,category))issues.push('category-unresolved');
  const alternatives=[...new Set([classified,...mapped].filter(Boolean))];
  if(alternatives.some(c=>c!==category) && !(binding.categoryDecision?.actorType==='human' &&
    binding.categoryDecision.actor?.trim() && binding.categoryDecision.reason?.trim() &&
    binding.categoryDecision.selected===category))issues.push('category-conflict');
  if(binding.category && !binding.basis?.trim())issues.push('category-evidence-missing');
  for(const kind of routeKinds[category]??[]){
    const ref=binding.references?.[kind];
    const matches=catalog.filter(r=>ref && r.kind===kind && r.id===ref.id && r.version===ref.version);
    if(matches.length!==1){issues.push(kind+(matches.length?':ambiguous':':missing-version'));continue;}
    const r=matches[0];
    try{
      const bytes=checkedFile(base,r.file);
      need(digest(bytes)===r.sha256,'digest-mismatch');
      const data=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
      need(data.kind===kind && data.id===ref.id && data.version===ref.version,'identity-mismatch');
      need(requirements[kind].every(k=>data[k]!=null && data[k]!==''),'incomplete-resource');
      if(kind==='prototype')need(Array.isArray(data.assets)&&data.assets.length,'missing-prototype-asset');
      for(const asset of data.assets??[]){
        need(asset.role && asset.sha256===digest(checkedFile(base,asset.file)),'asset-digest-mismatch');
      }
      sources.push({kind,id:r.id,version:r.version,sha256:r.sha256,data});
    }catch(e){issues.push(kind+':'+(e.code??e.message));}
  }
  return {category:category??null,method:category==='地标建筑'?'gemini-stage-gaps':category?'versioned-library':'await-classification',
    basis:binding.basis??p.classification?.basis?.category??(classified?'snapshot.classification':mapped.length?p.sourceRef:null),alternatives,
    decision:binding.categoryDecision??null,sources,issues,
    status:issues.length?'needs-review':category==='地标建筑'?'research-by-gap':'matched'};
}

function shared(p){
  const result=[...(p.facts??[])];
  if(p.use&&!result.some(f=>f.field==='use'&&f.scope==='whole-building'))result.push({field:'use',value:p.use,scope:'whole-building',source:p.sourceRef??p.heightSource,
    status:p.provenance==='adopted-design-proposal'?'design':'observed'});
  if(p.height!=null && !result.some(f=>f.field==='height'&&f.scope==='whole-building'))result.push({field:'height',value:p.height,scope:'whole-building',unit:'axis-vertical',
    source:p.heightSource,status:['osm.height','reviewed.source'].includes(p.heightSource)?'observed':'design'});
  return result;
}

function stageFacts(facts,stage){
  const inputs=facts.filter(f=>fields[stage].includes(f.field));
  const gaps=fields[stage].filter(f=>!inputs.some(x=>x.field===f && ['confirmed','observed'].includes(x.status) &&
    (!['height','use'].includes(f)||x.scope==='whole-building')));
  const conflicts=[];
  for(const f of inputs){
    if(inputs.some(other=>other!==f && other.field===f.field && other.scope===f.scope &&
      ['confirmed','observed'].includes(f.status) && ['confirmed','observed'].includes(other.status) &&
      String(f.value)!==String(other.value)) && !conflicts.includes(f.field))conflicts.push(f.field);
  }
  return {inputs,gaps,conflicts};
}

function checkConfig(config,project){
  need(config.revision===project.revision && Array.isArray(config.bindings),'Production input revision or bindings mismatch');
  const known=new Set(project.parcels.map(p=>p.id)),seen=new Set();
  for(const b of config.bindings){
    need(known.has(b.entityId) && !seen.has(b.entityId),'Unknown or repeated production binding');seen.add(b.entityId);
    for(const name of [...(b.materials??[]).map(m=>m.stage),...(b.adjustments??[]).map(a=>a.stage)])
      need(stages.includes(name),'Unknown material stage');
  }
}


function materialsAt(binding,stage,prior,base,revision,save){
  const result=prior.map(m=>({...m}));
  for(const m of (binding.materials??[]).filter(m=>m.stage===stage)){
    need(m.entityId===binding.entityId && m.revision===revision && assetKinds.includes(m.kind) && m.id &&
      m.scope?.trim() && ['preference','reference'].includes(m.strength) && weightOk(m.weight),'Invalid or stale stage material');
    need(!result.some(other=>other.id===m.id),'Duplicate material ID');
    const bytes=checkedFile(base,m.file);
    need(digest(bytes)===m.sha256,'Material digest changed');
    const ext=path.extname(m.file).toLowerCase();
    need(['.png','.jpg','.jpeg','.webp','.glb','.json','.txt','.pdf'].includes(ext),'Unsupported review material');
    const file='material-'+m.sha256+ext;
    save(file,bytes);
    result.push({...m,file});
  }
  for(const a of (binding.adjustments??[]).filter(a=>a.stage===stage)){
    const item=result.find(m=>m.id===a.id);
    need(item && ['reference','preference'].includes(item.strength) && weightOk(a.weight) && a.reason?.trim(),'Only bound preferences/references can be adjusted with a reason');
    if(a.replaceWith){
      const next=result.find(m=>m.id===a.replaceWith);
      need(next && next!==item && next.kind===item.kind && next.scope===item.scope,'Incompatible replacement');
      item.replacedBy=next.id;
    }
    item.weight=a.weight;item.reason=a.reason;
  }
  return result;
}

export function productionCards({project,scene,inventory,opt,write,inputHash}){
  const config=opt.production?read(opt.production):{revision:project.revision,bindings:[]};
  inventory=productionRows(project,inventory);
  scene={...scene,parcels:productionRows(project,scene.parcels)};
  checkConfig(config,{...project,parcels:inventory});
  const base=path.dirname(path.resolve(opt.production??opt.input));
  const prev=opt.previous?read(opt.previous):null;
  if(prev)need(prev.schema==='map-edit-assist.production/1' && prev.mapId===project.mapId,'Wrong previous production report');
  const incoming=opt.decisions?read(opt.decisions):[];
  need(Array.isArray(incoming),'Invalid decision records');
  const historical=prev?.entities.flatMap(e=>e.cards.flatMap(c=>[...(c.staleDecisions??[]),...(c.decision?[c.decision]:[])]))??[];
  const unique=new Map([...historical.filter(d=>inventory.some(p=>p.id===d.entityId)),...incoming].map(r=>[signature(r),r]));
  const reviews=[...unique.values()];
  need(Array.isArray(reviews) && reviews.every(r=>r.mapId===project.mapId && stages.includes(r.stage) &&
    inventory.some(p=>p.id===r.entityId) && /^[a-f0-9]{64}$/.test(r.cardHash) && ['human','agent'].includes(r.actorType) &&
    r.actor?.trim() && r.reason?.trim() && ['approve','revise','defer'].includes(r.decision)),'Invalid decision records');
  const saved=new Set();
  const save=(name,bytes)=>{if(!saved.has(name)){write(name,bytes);saved.add(name);}};
  const entities=inventory.map((p,i)=>{
    const binding=config.bindings.find(b=>b.entityId===p.id)??{entityId:p.id};
    const route=resolveRoute(p,binding,config.catalog??[],base);
    const facts=shared(p),cards=[],key=digest(p.id).slice(0,20);
    const boundary={field:'source-footprint',geometry:p.geometry,units:project.units,appliesTo:p.id,
      interpretation:project.source.format==='work-order' ? 'work-order plot boundary in metres' :
        project.source.format==='osm'?'observed building outline or adopted design footprint':'calibrated design cell boundary',
      strength:'required',source:p.sourceRef??project.source.sha256};
    const priorEntity=prev?.entities.find(e=>e.id===p.id);
    let inherited=[];
    for(const stage of stages){
      const previous=cards.at(-1);
      const materials=materialsAt(binding,stage,inherited,base,project.revision,save);
      const {inputs,gaps,conflicts}=stageFacts(facts,stage);
      const outputs=[];
      let geometryKey=null;
      function asset(kind,suffix,bytes){
        const file=key+suffix,sha256=digest(bytes);
        save(file,bytes);
        outputs.push({id:stage+'/'+kind,kind,scope:p.id,entityId:p.id,revision:project.revision,sha256,file,
          stage,strength:kind==='plan'?'required':'reference',weight:1});
      }
      if(stage==='parcel')asset('plan','.plan.json',JSON.stringify(boundary));
      if(stage==='white'){
        geometryKey=signature([project.mapId,project.source.attribution??null,project.units,p.id,p.name,scene.parcels[i].members]);
        const old=priorEntity?.cards.find(c=>c.stage==='white' && c.geometryKey===geometryKey)?.outputs?.find(o=>o.kind==='model');
        let binary;
        if(old){
          binary=checkedFile(path.dirname(path.resolve(opt.previous)),old.file);
          need(digest(binary)===old.sha256,'Previous white model digest mismatch');
        }else binary=glb({...scene,revision:geometryKey,parcels:[scene.parcels[i]],roads:[],sites:[]});
        const doc=JSON.parse(binary.subarray(20,20+binary.readUInt32LE(12)).toString());
        if(doc.meshes?.length)asset('model','.glb',binary);
      }
      const stageKinds={parcel:['shop-profile','residential-profile','landscape-program'],white:['prototype','module','arrangement','landscape-preset'],
        detail:['module','arrangement','residential-profile','landscape-preset'],style:['prototype']};
      const sourceInputs=route.sources.filter(s=>stageKinds[stage].includes(s.kind));
      const instructions=inputs.map(f=>({field:f.field,value:f.value,unit:f.field==='height'?project.units.vertical:f.unit,
        scope:f.scope??p.id,source:f.url??f.source??p.sourceRef,sourceStatus:f.status,
        strength:['observed','confirmed'].includes(f.status)?'required':'preference',
        weight:['observed','confirmed'].includes(f.status)?1:0.5}));
      const data={entityId:p.id,...identity(p),stage,dependency:previous?.hash??null,boundaryHash:signature(boundary),geometryKey,sourceInputs,instructions,
        fields:fields[stage],facts:inputs,gaps,conflicts,classification:p.classification,tags:p.designTags,
        route:stage==='parcel'?{category:route.category,basis:route.basis,decision:route.decision}:undefined,
        routeIssues:route.issues.filter(s=>!s.includes(':') || stageKinds[stage].includes(s.split(':')[0])),
        materials,outputs,execution:outputs.length?'asset-produced':'pending-platform'};
      // Generated predecessor assets are content-addressed. A new map revision still requires a new review.
      const contentRef=m=>m.id===m.stage+'/'+m.kind?{...m,revision:undefined}:m;
      const hash=signature({...data,outputs:outputs.map(contentRef),materials:materials.map(contentRef)});
      const history=reviews.filter(r=>r.entityId===p.id&&r.stage===stage);
      const current=history.filter(r=>r.revision===project.revision && r.cardHash===hash);
      cards.push({...data,hash,cardStatus:'produced',change:priorEntity?
        (priorEntity.cards.find(c=>c.stage===stage)?.hash===hash?'unchanged':'changed'):'new',
        decision:current.at(-1)??null,staleDecisions:history.filter(r=>!current.includes(r))});
      inherited=[...materials,...outputs];
    }
    return {id:p.id,name:p.name,...identity(p),route,facts,boundary,cards};
  });
  return {schema:'map-edit-assist.production/1',mapId:project.mapId,revision:project.revision,inputSha256:inputHash,
    attribution:project.source.attribution,entities,infill:project.infill??null};
}
