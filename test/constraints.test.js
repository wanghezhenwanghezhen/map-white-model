import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const script=fileURLToPath(new URL('../bin/work-order-model.mjs',import.meta.url));
const hash=b=>createHash('sha256').update(JSON.stringify(b)).digest('hex');
function exercise(t,mutate,reviewChange=false) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const save=(file,obj)=>fs.writeFileSync(path.join(cwd,file),JSON.stringify(obj));
  fs.mkdirSync(path.join(cwd,'output'));
  const job={mode:'create',stage:'white'},recipe={format:1,stage:'white',width:18,depth:10,rotation:90,
    land:[{outer:[[0,0],[18,0],[18,10],[0,10]],holes:[]}],water:[]};
  save('job.json',job);save('output/recipe.json',recipe);
  const binding={mapId:'demo',blockId:'plot',inputRevision:'v1',jobSha256:hash(job),recipeSha256:hash(recipe)};
  const requirements={count:2,heightM:8,setbackM:1,topConnected:true,entrance:'west',separate:true};
  const review={actorType:'agent',actor:'tester',reason:'test',manual:[],binding,requirements};
  save('review.json',reviewChange?{...review,actor:'other'}:review);
  const context={binding,entrance:'west',requirements,review,reviewSha256:hash(review)};
  const members=['a','b'].map((id,i)=>({id,name:id,buildingId:id,group:id,role:'building',kind:'body',
    primitive:'box',rect:[1+10*i,1,6,8],height:8,base:0}));
  members.push({id:'c',name:'passage',role:'building',primitive:'box',kind:'bridge',connects:['a','b'],
    rect:[7,4,4,2],height:2,base:6});
  mutate(members,context);
  const source={schema:'map-edit-assist.source/1',stage:'candidate',mapId:'demo',units:{horizontal:'m',vertical:'m'},
    source:{format:'work-order',context},parcels:[{id:'plot',rect:[0,0,18,10],members}]};
  save('source.json',{...source,revision:hash(source)});
  const p=spawnSync(process.execPath,[script,'--input','source.json','--constraints','review.json','--strict'],{cwd,encoding:'utf8'});
  assert.ifError(p.error);
  assert.equal(fs.existsSync(path.join(cwd,'output/model.mjs')),p.status===0);
  return JSON.parse(p.status?p.stderr:p.stdout);
}
test('accepts a connected pair in final coordinates, excluding the bridge from counts',t=>{
  const r=exercise(t,()=>{});
  assert.equal(r.status,'created');
  assert.equal(r.audit.bridges,1);
  assert.deepEqual(r.audit.buildingIds,['a','b']);
  assert.ok(r.audit.tests.every(x=>x.pass));
});
test('stale review blocks file creation',t=>assert.match(exercise(t,()=>{},true).message,/reviewed/));
for(const [label,mutate,rule] of [
  ['missing body',m=>m.splice(1),/count/],['no path',m=>m.pop(),/topConnected/],
  ['low roof',m=>m[0].height=5,/heightM/],['bad offset',m=>m[0].rect[1]=0,/setbackM/],
  ['detached end',m=>m[2].rect[2]=3,/bridge/],['ground-level connector',m=>m[2].base=0,/bridge/],
  ['only corner contact',m=>{m[2].rect=[7,9,4,1];},/bridge/],['wrong target',m=>m[2].connects=['a','x'],/bridge/],
  ['wrong entrance',(_,c)=>c.entrance='north',/entrance/],['overlap',m=>m[1].rect[0]=6,/independentBodies/]
]) test('blocks '+label,t=>{
  const r=exercise(t,mutate);
  assert.equal(r.status,'blocked');
  assert.match(r.message,rule);
});
