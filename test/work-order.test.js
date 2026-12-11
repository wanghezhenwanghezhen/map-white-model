import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {applyClaims} from '../src/source-facts.js';

const hash = data => createHash('sha256').update(data).digest('hex');
const cli=fileURLToPath(new URL('../bin/work-order-model.mjs',import.meta.url));
function sample(t) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'order-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const file=name=>path.join(cwd,name);
  fs.mkdirSync(file('output'));
  const write=(name,value)=>fs.writeFileSync(file(name),JSON.stringify(value));
  const read=name=>JSON.parse(fs.readFileSync(file(name)));
  const job={stage:'white',mode:'create',input:{mapId:'map',inputRevision:'r1',
    block:{kind:'place',name:'Test pavilion',id:'a',x:20,y:30,w:16,h:9},
    neighbors:{north:[{kind:'road',id:'n',x:20,y:29,w:16,h:1}]}}};
  const recipe={format:1,stage:'white',width:16,depth:9,rotation:0,
    land:[{outer:[[0,0],[16,0],[16,9],[0,9]],holes:[]}],water:[]};
  write('job.json',job);
  write('output/recipe.json',recipe);
  function run(...args) {
    const r=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
    assert.ifError(r.error);
    if (r.status!==0) {
      assert.equal(r.status,1);
      const error=JSON.parse(r.stderr);
      assert.equal(error.status,'blocked');
      throw Error(error.message);
    }
    return JSON.parse(r.stdout);
  }
  return {cwd,file,write,read,job,recipe,run};
}

test('whole-building evidence does not flatten a multilevel design',()=>{
  const row={id:'a',members:[{height:6},{base:4,height:2}]};
  const packet={revision:'r',records:[{entityId:'a',field:'height',scope:'whole-building',
    value:'7',unit:'m',quote:'7 m',reviewer:'test',url:'https://example.org/'}]};
  applyClaims({source:{format:'work-order'},revision:'r',units:{vertical:'m'},parcels:[row]},packet);
  assert.equal(row.facts[0].status,'confirmed');
  assert.deepEqual(row.members,[{height:6},{base:4,height:2}]);
});

function order(t,{rotation=0,change=()=>{},brief=false}={}) {
  const data=sample(t);
  const {file,write,job,recipe,run}=data;
  recipe.rotation=rotation;
  change(recipe,job);
  write('output/recipe.json',recipe);
  write('job.json',job);
  if(brief) fs.writeFileSync(file('brief.txt'),'Local design');
  const input=brief?'brief.txt':'job.json';
  const binding={mapId:'map',inputRevision:'r1',blockId:'a',
    recipeSha256:hash(fs.readFileSync(file('output/recipe.json'))),jobSha256:hash(fs.readFileSync(file(input)))};
  const source={schema:'map-edit-assist.source/1',stage:'candidate',mapId:'map',
    units:{horizontal:'m',vertical:'m'},source:{format:'work-order',context:{binding,briefOnly:brief,entrance:'east'}},
    parcels:[{id:'a',rect:[20,30,16,9],members:[{id:'p',group:'main',name:'Pavilion',basis:'Test',
      primitive:'cylinder',role:'building',rect:[21,32,4,3],base:1,height:5}]}]};
  source.revision=hash(JSON.stringify(source));
  write('s.json',source);
  return {...data,source,build:(...options)=>run('--input','s.json','--job',input,...options)};
}
const fakeThree={
  Group:class {children=[];add(x){this.children.push(x);}},
  MeshStandardMaterial:class {},
  CylinderGeometry:class {},
  Mesh:class {scale={set:(...args)=>this.size=args};position={set:(...args)=>this.center=args};}
};
for (const rotation of [0,90,180,270]) {
  test('map orientation survives the host turn of '+rotation+' degrees',async t=>{
    const {build,file,read}=order(t,{rotation,brief:rotation===270});
    assert.equal(build('--check').status,'checked');
    assert.equal(fs.existsSync(file('output/model.mjs')),false);
    assert.equal(build().status,'created');
    assert.equal(build().status,'reused');
    assert.deepEqual(read('output/manifest.json'),{entrance:'east'});
    const module=await import(pathToFileURL(file('output/model.mjs')));
    const group=await module.default(fakeThree,{});
    const {center:[x,y,z],size}=group.children[0];
    const a=rotation*Math.PI/180;
    assert.ok(Math.abs(x*Math.cos(a)-z*Math.sin(a)+5)<1e-8);
    assert.ok(Math.abs(x*Math.sin(a)+z*Math.cos(a)+1)<1e-8);
    assert.ok(Math.abs(y-3.68)<1e-8);
    assert.deepEqual(size,rotation%180?[3,5,4]:[4,5,3]);
  });
}
test('water, holes and cut corners stop output even when the center is dry',t=>{
  const ring=[[1,2],[1.5,2],[1.5,2.5],[1,2.5]];
  for(const change of [r=>r.water.push({outer:ring,holes:[]}),r=>r.land[0].holes.push(ring),
    r=>r.land[0].outer=[[0,0],[16,0],[16,9],[5,9],[0,3]]]){
    const {build,file}=order(t,{change});
    assert.throws(()=>build(),/buildable land/);
    assert.ok(!fs.existsSync(file('output/model.mjs')));
  }
});
test('changed recipe, job, or source is rejected',t=>{
  for(const name of ['output/recipe.json','job.json','s.json']){
    const {build,file,read,write}=order(t);
    write(name,{...read(name),changed:true});
    assert.throws(()=>build(),/changed/);
    assert.ok(!fs.existsSync(file('output/manifest.json')));
  }
});
test('existing models, partial writes and revision jobs require a separate candidate',t=>{
  for(const target of ['input/base','input/structure','edit','output/manifest.json','output/model.mjs']){
    const {file,build}=order(t,{change:(_,j)=>{if(target==='edit')j.mode='edit';}});
    if(target.startsWith('input'))fs.mkdirSync(file(target),{recursive:true});
    if(target.startsWith('output'))fs.writeFileSync(file(target),'keep');
    assert.throws(()=>build('--check'),/Base model|Existing model/);
    assert.throws(()=>build(),/Base model|Existing model/);
    assert.equal(build('--out','candidate').status,'created');
    if(target.startsWith('output'))assert.equal(fs.readFileSync(file(target),'utf8'),'keep');
    assert.ok(!fs.existsSync(file(target==='output/model.mjs'?'output/manifest.json':'output/model.mjs')));
  }
});
