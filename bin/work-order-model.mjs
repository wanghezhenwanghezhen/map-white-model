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
  return {id:m.id,name:m.name,group:m.group,primitive:m.primitive,basis:m.basis,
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
    mesh.userData = {memberId:part.id, building:part.group};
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

function run(opt) {
  check(opt.input,'Supply --input source.json');
  const {revision, ...source} = json(fs.readFileSync(opt.input));
  check(source.schema==='map-edit-assist.source/1' && source.stage==='candidate' &&
    source.source?.format==='work-order' && source.parcels?.length===1 &&
    source.units?.horizontal==='m' && source.units.vertical==='m','Expected one metric work-order handoff');
  check(hash(JSON.stringify(source))===revision,'Source revision changed; rebuild the handoff');
  const context=source.source.context;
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
  return {status:result,revision,parts:parts.length,entrance,requiresHostExport:true,
    hashes:Object.fromEntries(files.map(([name,bytes])=>[name,hash(bytes)]))};
}

try {
  const {values} = parseArgs({options:{
    input:{type:'string'},job:{type:'string',default:'job.json'},
    recipe:{type:'string',default:'output/recipe.json'},out:{type:'string',default:'output'},
    check:{type:'boolean'},help:{type:'boolean'}
  }});
  if (values.help) console.log('work-order-model --input source.json [--job job.json] [--recipe output/recipe.json] [--out output] [--check]');
  else console.log(JSON.stringify(run(values)));
} catch (error) {
  console.error(JSON.stringify({status:'blocked',message:error.message}));
  process.exitCode=1;
}
