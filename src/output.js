import fs from 'node:fs';
import {Resvg} from '@resvg/resvg-js';
import {drawing} from './draw.js';
import {classificationVocabulary} from './classification.js';
import {analyze} from './geometry.js';
import {checkDiagram} from './checks.js';
import {classCSS,classClient} from './classification-page.js';
const source=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
export const png=svg=>Buffer.from(new Resvg(svg,{font:{loadSystemFonts:true,defaultFontFamily:'Arial'}}).render().asPng());
export function html(scene,model,view,inventory,board,sceneHash,previewNotes=[]){
  const code=['geometry.js','design-presets.js','draw.js','inspection.js','ui.js'].map(name=>source(name).replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')).join('\n');
  const vocabulary=classificationVocabulary(scene.vocabulary??board?.rows?.[0]?.vocabulary);
  const data=JSON.stringify({scene,vocabulary,model:model.toString('base64'),view,inventory,board,sceneHash,previewNotes}).replace(/</g,'\\u003c');
  return source('view.html').replace('</style>',()=>classCSS()+'</style>').replace('PAYLOAD_SLOT',()=>data).replace('CODE_SLOT',()=>classClient()+'\n'+code+'\n'+source('embed-viewer.js'));
}
export function maps(kind,scene,view){
  const report=analyze(kind,scene,view);const svg=drawing(scene,view,report);
  const checks=checkDiagram(kind,report),image=png(svg);
  if(image.readUInt32BE(0)!==0x89504e47||image.readUInt32BE(16)<1)throw Error('Invalid raster');
  return {report,image,checks};
}
