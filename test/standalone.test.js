import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {sourceAnalysis} from '../src/source-analysis.js';
const input=fileURLToPath(new URL('../examples/source.json',import.meta.url));
test('renders from the packaged source and rejects a stale intake',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-white-model-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const out=path.join(dir,'result');
  sourceAnalysis({input,out});
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
  assert.equal(manifest.objects,2);
  for(const [name,sha] of Object.entries(manifest.files)){
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(out,name))).digest('hex'),sha);
  }
  assert.equal(fs.readFileSync(path.join(out,'scene.glb')).toString('ascii',0,4),'glTF');
  assert.equal(Object.keys(manifest.reports).length,4);
  const intake=path.join(dir,'stale.json');
  fs.writeFileSync(intake,JSON.stringify({schema:'map-edit-assist.intake/1',revision:'old'}));
  assert.throws(()=>sourceAnalysis({input,intake,out:path.join(dir,'bad')}),/Intake differs/);
});
