export function productionReview(report){
  const embedded=JSON.stringify(report).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>逐栋制作审核</title><style>
*{box-sizing:border-box}body{margin:auto;max-width:1020px;padding:24px;color:#193331;background:#f6f7f2;font:16px/1.6 system-ui,sans-serif}header,article,details,form{background:white;border:1px solid #c1cdc4;border-radius:8px;padding:12px 18px;margin:12px 0}h1,h2,h3,p{margin:.4em 0}select,input,button{font:inherit;padding:7px;max-width:100%}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 system-ui}summary,label{font-weight:600}a{color:#14614f}li{overflow-wrap:anywhere}.meta{color:#425e58}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}#error{color:#8d3023}</style>
<header><h1>逐栋制作审核</h1><p id="meta"></p><label>建筑 <select id="entity"></select></label></header>
<p><a href="./preview.html">打开可旋转白模和分析图</a> · <a href="./plan.png">查看整体平面</a> · <a href="./massing.png">查看白模图</a></p>
<main id="body"></main><details id="infill"><summary>补楼候选与退回记录</summary><div></div></details>
<form id="review"><h2>记录审核意见</h2><div class="row"><label>阶段 <select id="stage"></select></label>
<label>决定 <select id="choice"><option value="revise">返修</option><option value="approve">通过</option><option value="defer">暂缓</option></select></label>
<label>审核人 <input id="actor" required></label></div><p><label>理由 <input id="reason" required></label></p><button>加入意见</button> <button type="button" id="download">导出本次意见</button><p role="status" id="status"></p></form>
<script id="payload" type="application/json">`+embedded+`</script>
<script>
const report=JSON.parse(document.getElementById('payload').textContent), names={parcel:'地块',white:'白模',detail:'灰模细化',style:'灰模风格化'};
const by=id=>document.getElementById(id),node=(tag,text,parent)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;parent.append(el);return el;};
const options=(el,pairs)=>pairs.forEach(([v,k])=>el.add(new Option(k,v)));
options(by('entity'),report.entities.map(e=>[e.id,e.name+' · '+e.id]));options(by('stage'),Object.entries(names));
by('meta').textContent=[report.mapId,report.entities.length+' 个对象',report.attribution].filter(Boolean).join(' · ');
const entity=()=>report.entities.find(e=>e.id===by('entity').value);
function json(title,data,parent){const d=node('details',null,parent);node('summary',title,d);node('pre',JSON.stringify(data,null,2),d);}
function link(ref,box){const a=node('a',ref.kind+' · '+ref.id,box);a.href='./'+encodeURIComponent(ref.file);
 if(/\.(png|jpe?g|webp)$/i.test(ref.file)){const im=node('img',null,a);im.src=a.href;im.alt=ref.scope+'参考图';im.style.cssText='display:block;max-width:180px;max-height:100px';}}
function draw(){
 const e=entity(),b=by('body');b.replaceChildren();const h=node('article',null,b);node('h2',e.name,h);node('p',(e.route.category||'待分类')+' · '+e.route.method,h);
 node('p',e.route.basis||'待补分类依据',h);if(e.route.issues.length)node('p',e.route.issues.join(' / '),h);
 json('资料来源与实际命中（'+e.route.sources.length+'）',e.route,h);json('共用事实与出处（'+e.facts.length+'）',e.facts,h);
 if(e.parcelId){
  node('p','地块 '+e.plotName+' · '+e.parcelId,h);
  node('p','主体构件 '+e.memberIds.join('、')+' · 关联桥梁 '+(e.bridgeIds.join('、')||'无'),h);
  json('本栋分类与标签',{classification:e.classification,tags:e.designTags},h);
  json('所在地块资料',{classification:e.plotClassification,tags:e.plotTags,facts:e.plotFacts},h);
 }
 json('地块边界与量纲',e.boundary,h);
 for(const c of e.cards){
 const a=node('article',null,b);node('h3',names[c.stage],a);node('p','制作单已生成 · '+(c.execution==='asset-produced'?'已生成文件':'下游资产待平台执行'),a);
 node('p','本阶段字段 · '+c.fields.join('、'),a);if(c.gaps.length)node('p','待取证 · '+c.gaps.join('、'),a);
 if(c.conflicts.length)node('p','有冲突 · '+c.conflicts.join('、'),a);
 json('本阶段事实（'+c.facts.length+'）',c.facts,a);
 if(c.sourceInputs.length)json('本阶段调用的资料与参数',c.sourceInputs,a);
 if(c.instructions.length)json('作用部位与控制强度',c.instructions,a);
 for(const m of c.materials){const row=node('div',null,a);link(m,row);node('span',' · '+(m.stage===c.stage?'本阶段加入':'继承自'+names[m.stage])+' · '+m.scope+' · '+m.strength+' · 权重 '+m.weight+(m.reason?' · '+m.reason:'')+(m.replacedBy?' · 已由 '+m.replacedBy+' 替换':''),row);}
 for(const o of c.outputs){const row=node('div','本阶段输出 · ',a);link(o,row);}
 node('p',c.decision?'审查 · '+c.decision.actor+' / '+c.decision.decision+' / '+c.decision.reason:'审查 · 待审',a);
 json('版本、权重与审核记录',c,a);}
}
const initial=new URLSearchParams(location.hash.slice(1)).get('id');if(report.entities.some(e=>e.id===initial))by('entity').value=initial;
by('entity').onchange=draw;draw();
const infill=by('infill');if(!report.infill)infill.hidden=true;else{
 const info=report.infill,area=infill.querySelector('div');node('p','原对象 '+info.observed+' · 候选 '+info.candidates.length+' · 采纳 '+info.adopted,area);
 for(const c of info.candidates)json(c.id+' · '+c.status+(c.blockers.length?' · '+c.blockers.join(' / '):''),c,area);
}
const decisions=[];by('review').onsubmit=ev=>{ev.preventDefault();const e=entity(),c=e.cards.find(c=>c.stage===by('stage').value);
 decisions.push({mapId:report.mapId,entityId:e.id,revision:report.revision,stage:c.stage,cardHash:c.hash,actorType:'human',actor:by('actor').value.trim(),reason:by('reason').value.trim(),decision:by('choice').value});
 by('status').textContent='本次已记录 '+decisions.length+' 条意见，可导出后导入下一次计算。';};
by('download').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(decisions,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='production-decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
</script></html>`;
}
