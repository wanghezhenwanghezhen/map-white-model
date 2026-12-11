#!/usr/bin/env node
// Zero-dependency bridge. Only the host owns terrain, the final rotation and GLB export.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
function check(ok, message) {
  if (!ok) throw new Error(message);
}

// Clip each terrain ring against the member's (conservative) rectangular envelope.
function intersectionArea(ring, rect) {
  check(Array.isArray(ring) && ring.length>=3 &&
    ring.every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite)), 'Invalid land or water ring');
  const [x,y,w,h] = rect;
  let points = ring;
  for (const [axis,edge,sign] of [[0,x,1],[0,x+w,-1],[1,y,1],[1,y+h,-1]]) {
    const clipped = [];
    let prev = points.at(-1);
    for (const p of points) {
      const inside = sign*(p[axis]-edge)>=0;
      if (inside !== (sign*(prev[axis]-edge)>=0)) {
        const fraction = (edge-prev[axis])/(p[axis]-prev[axis]);
        clipped.push(prev.map((value,i)=>value+fraction*(p[i]-value)));
      }
      if (inside) clipped.push(p);
      prev = p;
    }
    points = clipped;
  }
  let twice = 0;
  for (let i=0;i<points.length;i++) {
    const [a,b] = points[i], [c,d] = points[(i+1)%points.length];
    twice += a*d-b*c;
  }
  return Math.abs(twice)/2;
}

function coveredArea(regions,rect) {
  return regions.reduce((sum,region)=>{
    check(Array.isArray(region.holes), 'Expected outer and holes in each terrain region');
    const holes = region.holes.reduce((total,ring)=>total+intersectionArea(ring,rect),0);
    return sum + intersectionArea(region.outer,rect) - holes;
  },0);
}

function localPart(m, block, recipe) {
  const [bx,by,width,depth]=block;
  check(Array.isArray(m.rect) && m.rect.length===4 && m.rect.every(Number.isFinite), 'Invalid footprint');
  const [mx,my,w,h]=m.rect;
  const x=mx-bx, y=my-by;
  check(w>0 && h>0 && x>=0 && y>=0 && x+w<=width && y+h<=depth,'Outside block: '+m.id);
  const rect=[x,y,w,h];
  const tolerance=1e-8*w*h;
  check(Math.abs(coveredArea(recipe.land,rect)-w*h)<=tolerance &&
    coveredArea(recipe.water,rect)<=tolerance,'Outside buildable land or crossing water: '+m.id);
  check(m.role==='building' && ['box','cylinder'].includes(m.primitive) &&
    Number.isFinite(m.base) && m.base>=0 && Number.isFinite(m.height) && m.height>0,
    'Unsupported or incomplete mass: '+m.id);
  const dx=x+w/2-width/2, dz=y+h/2-depth/2;
  // Input is in final map orientation. Express the part in pre-rotation source axes.
  const turns=(recipe.rotation ?? 0)/90;
  const [lx,lz]=[[dx,dz],[dz,-dx],[-dx,-dz],[-dz,dx]][turns];
  const dims=turns%2 ? [h,m.height,w] : [w,m.height,h];
  return {id:m.id,name:m.name,group:m.group,kind:m.kind,connects:m.connects,primitive:m.primitive,
    size:dims,center:[lx,0.18+m.base+m.height/2,lz]};
}

function moduleText(parts) {
  return `const parts = ${JSON.stringify(parts,null,2)};

export default async function build(THREE, ctx) {
  const root = new THREE.Group();
  root.name = "White model";
  const material = new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0});
  for (const part of parts) {
    const geometry = part.primitive === "cylinder"
      ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
      : new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.name;
    mesh.userData = {memberId:part.id, kind:part.kind??'body',
      ...(part.kind==='bridge'?{connects:part.connects}:{building:part.group})};
    mesh.scale.set(...part.size);
    mesh.position.set(...part.center);
    root.add(mesh);
  }
  return root;
}
`;
}

function emit(directory, files, dryRun) {
  const paths = files.map(([name])=>path.join(directory,name));
  const exists = paths.map(file=>fs.existsSync(file));
  if (exists.some(Boolean)) {
    check(paths.every((file,i)=>exists[i] && fs.lstatSync(file).isFile() &&
        fs.readFileSync(file,'utf8')===files[i][1]),
      'Existing model or manifest: use a fresh --out and merge approved changes with the base');
    return dryRun ? 'checked' : 'reused';
  }
  if (dryRun) return 'checked';
  fs.mkdirSync(directory,{recursive:true});
  const created=[];
  try {
    for (const [i,file] of paths.entries()) {
      const fd=fs.openSync(file,'wx');
      created.push(file);
      try { fs.writeFileSync(fd,files[i][1]); }
      finally { fs.closeSync(fd); }
    }
  } catch (error) {
    for (const file of created) fs.rmSync(file,{force:true});
    throw error;
  }
  return 'created';
}

const epsilon=1e-6;
const close=(a,b)=>Math.abs(a-b)<=epsilon;
const top=m=>m.base+m.height;
function gaps(a,b) {
  const [x,y,w,d]=a.rect, [u,v,s,t]=b.rect;
  return [Math.min(x+w,u+s)-Math.max(x,u),Math.min(y+d,v+t)-Math.max(y,v),
    Math.min(top(a),top(b))-Math.max(a.base,b.base)];
}
function connected(ids,edges) {
  const reached=new Set([ids[0]]);
  for(let i=0;i<ids.length;i++)for(const [a,b] of edges) {
    if(reached.has(a))reached.add(b);
    if(reached.has(b))reached.add(a);
  }
  return ids.every(id=>reached.has(id));
}
function endpointSides(link,body) {
  if(link.primitive!=='box'||body.primitive!=='box')return [];
  const [x,y,w,d]=link.rect, [u,v,s,t]=body.rect;
  const [dx,dz,dy]=gaps(link,body);
  const sides=[];
  if(dy>epsilon) {
    if(dz>epsilon && close(x,u+s))sides.push('w');
    if(dz>epsilon && close(x+w,u))sides.push('e');
    if(dx>epsilon && close(y,v+t))sides.push('n');
    if(dx>epsilon && close(y+d,v))sides.push('s');
  }
  return sides;
}
function auditOrder(parcel,context,options) {
  const {requirements:r={},review,reviewSha256,binding}=context;
  if(options.strict||options.constraints||review) {
    check(review && options.constraints && hash(fs.readFileSync(options.constraints))===reviewSha256,
      'Supply the original reviewed --constraints file');
    const original=json(fs.readFileSync(options.constraints));
    check(JSON.stringify(original)===JSON.stringify(review) &&
      Object.entries(binding).every(([k,v])=>review.binding?.[k]===v)&&
      JSON.stringify(review.requirements)===JSON.stringify(r),'Review differs from source');
  }
  const tests=[];
  const record=(rule,pass,expected,actual)=>tests.push({rule,pass,expected,actual});
  const members=parcel.members;
  const bodies=members.filter(m=>m.kind!=='bridge'),links=members.filter(m=>m.kind==='bridge');
  const group=m=>m.buildingId??m.group??m.id;
  const ids=[...new Set(bodies.map(group))];
  const grouped=Object.groupBy(bodies,group);
  const [x,y,w,d]=parcel.rect;
  const margin=[
    Math.min(...members.map(m=>m.rect[0]-x)),Math.min(...members.map(m=>m.rect[1]-y)),
    Math.min(...members.map(m=>x+w-m.rect[0]-m.rect[2])),
    Math.min(...members.map(m=>y+d-m.rect[1]-m.rect[3]))];
  if(r.count!=null)record('count',ids.length===r.count,r.count,ids.length);
  if(r.entrance)record('entrance',context.entrance===r.entrance,r.entrance,context.entrance);
  for(const key of ['setbackM','minSetbackM'])if(r[key]!=null)
    record(key,margin.every(n=>key==='setbackM'?close(n,r[key]):n+epsilon>=r[key]),r[key],margin);
  const edges=[],heights=new Map();
  for(const id of ids){
    const parts=grouped[id], height=Math.max(...parts.map(top));
    heights.set(id,height);
    if(r.heightM!=null)record('heightM/'+id,close(height,r.heightM),r.heightM,height);
    if(review||r.separate||r.topConnected){
      const edges=[];
      for(const [i,m] of parts.entries())for(const other of parts.slice(i+1)){
        const span=gaps(m,other);
        if(span.every(n=>n>=-epsilon)&&span.filter(n=>n>epsilon).length>=2)edges.push([m.id,other.id]);
      }
      record('body/'+id,parts.some(m=>close(m.base,0))&&connected(parts.map(m=>m.id),edges),
        'one grounded group of connected envelopes',parts.map(m=>m.id));
    }
  }
  if(r.maxHeightM!=null || r.heightM!=null) {
    const roof=Math.max(...members.map(top));
    const cap=Math.min(r.maxHeightM??Infinity,r.heightM??Infinity);
    record('upperLimit',roof<=cap+epsilon,cap,roof);
  }
  if(r.separate||review){
    const conflicts=[];
    for(const [i,m] of bodies.entries())for(const other of bodies.slice(i+1))if(group(m)!==group(other)){
      const span=gaps(m,other);
      if(span.every(n=>n>epsilon)||(r.separate&&span.every(n=>n>=-epsilon)))conflicts.push([m.id,other.id]);
    }
    record('independentBodies',!conflicts.length,r.separate?'disjoint envelopes':'no overlap',conflicts);
  }
  for(const link of links){
    const [a,b]=link.connects??[];
    const sides=id=>(grouped[id]??[]).filter(m=>!r.topConnected||
      (close(top(link),heights.get(id))&&close(top(m),top(link)))).flatMap(m=>endpointSides(link,m));
    const left=sides(a),right=sides(b);
    const opposite={e:'w',w:'e',n:'s',s:'n'};
    const crosses=bodies.filter(m=>gaps(link,m).every(v=>v>epsilon)).map(m=>m.id);
    const ok=a!==b&&link.base>epsilon&&!crosses.length&&left.some(side=>right.includes(opposite[side]));
    record('bridge/'+link.id,ok,r.topConnected?'two opposite roof contacts':'two opposite contacts',
      {buildings:[a,b],left,right,crosses,roof:top(link)});
    if(ok)edges.push([a,b]);
  }
  if(r.topConnected)record('topConnected',ids.length>1&&connected(ids,edges),'one connected roof graph',edges);
  const audit={mode:review?'reviewed':'automatic-hints',tests,buildingIds:ids,bridges:links.length,
    scope:'geometry only',needsManualReview:!review||review.manual.length>0,
    setbacksWNES:margin,heightsM:Object.fromEntries(heights),manual:review?.manual??[],reviewSha256};
  const failures=tests.filter(t=>!t.pass);
  if(failures.length)throw Object.assign(Error('Unmet requirements: '+failures.map(x=>x.rule).join(', ')),{audit});
  return audit;
}

function run(opt) {
  check(opt.input,'Supply --input source.json');
  const {revision, ...source} = json(fs.readFileSync(opt.input));
  check(source.schema==='map-edit-assist.source/1' && source.stage==='candidate' &&
    source.source?.format==='work-order' && source.parcels?.length===1 &&
    source.units?.horizontal==='m' && source.units.vertical==='m','Expected one metric work-order handoff');
  check(hash(JSON.stringify(source))===revision,'Source revision changed; rebuild the handoff');
  const context=source.source.context;
  check(context.phase!=='research','Research roster has no modeled geometry');
  const {binding,entrance}=context;
  const recipeBytes=fs.readFileSync(opt.recipe);
  const recipe=json(recipeBytes);
  const jobBytes=fs.readFileSync(opt.job);
  const job=context.briefOnly ? {} : json(jobBytes);
  check(hash(recipeBytes)===binding.recipeSha256 && hash(jobBytes)===binding.jobSha256,
    'Work order or recipe changed; inspect again');
  const parcel=source.parcels[0];
  const [, ,width,depth]=parcel.rect;
  check(source.mapId===binding.mapId && binding.blockId===parcel.id &&
    recipe.format===1 && recipe.stage==='white' && recipe.width===width && recipe.depth===depth &&
    [0,90,180,270].includes(recipe.rotation ?? 0),'Invalid block, dimensions, rotation or stage');
  check(Array.isArray(recipe.land) && recipe.land.length && Array.isArray(recipe.water),'Missing terrain');
  check(['north','east','south','west','none'].includes(entrance),'Invalid entrance direction');
  check(parcel.members?.length,'Missing masses');
  const parts=parcel.members.map(m=>localPart(m,parcel.rect,recipe));
  const audit=auditOrder(parcel,context,opt);
  const files=[['model.mjs',moduleText(parts)],['manifest.json',JSON.stringify({entrance})+'\n']];
  const target=path.resolve(opt.out);
  const nativeDir=fs.realpathSync(path.dirname(path.resolve(opt.recipe)));
  const resolved=fs.existsSync(target) ? fs.realpathSync(target) : target;
  const native=resolved===nativeDir;
  if (native) {
    check(!context.upstream && !fs.existsSync(path.join(nativeDir,'../input/base')) &&
      !fs.existsSync(path.join(nativeDir,'../input/structure')) &&
      (!job.mode || job.mode==='create'), 'Base model requires a separate candidate directory and manual merge');
  }
  const result=emit(target,files,opt.check);
  return {status:result,revision,audit,parts:parts.length,entrance,requiresHostExport:true,
    hashes:Object.fromEntries(files.map(([name,bytes])=>[name,hash(bytes)]))};
}

try {
  const {values} = parseArgs({options:{
    input:{type:'string'},job:{type:'string',default:'job.json'},
    recipe:{type:'string',default:'output/recipe.json'},out:{type:'string',default:'output'},
    constraints:{type:'string'},strict:{type:'boolean'},check:{type:'boolean'},help:{type:'boolean'}
  }});
  if (values.help) console.log('work-order-model --input source.json [--job job.json] [--recipe output/recipe.json] [--out output] [--constraints review.json --strict] [--check]');
  else console.log(JSON.stringify(run(values)));
} catch (error) {
  console.error(JSON.stringify({status:'blocked',message:error.message,audit:error.audit}));
  process.exitCode=1;
}
