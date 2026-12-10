import fs from 'node:fs';
const source=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
export const classClient=()=>['classification-orientation.js','classification-client.js'].map(name=>source(name).replace(/^export /gm,'')).join('\n');
export const classCSS=()=>source('classification.css');
export function reviewPage(board,{live=false}={}){
  const payload=JSON.stringify(board).replace(/</g,'\\u003c');
  const submit=live?`async packet=>{
    const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(packet)});
    const result=await r.json();if(!r.ok)throw Error(result.error);return result;
  }`:'undefined';
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>建筑分类复核</title><style>'+classCSS()+'</style><main class="class-home"><h1>建筑分类复核</h1><p id="project"></p><button id="open">查看分类与来源</button></main><script id="class-data" type="application/json">'+payload+'</script><script>'+classClient()+'\nconst b=JSON.parse(document.getElementById("class-data").textContent);document.getElementById("project").textContent=b.mapId+" · "+b.revision;mountClassification(b,document.getElementById("open"),{autoOpen:b.state==="awaiting_human",submit:'+submit+'});</script></html>';
}
