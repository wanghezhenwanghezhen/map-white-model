import {canonicalDesign} from './classification-orientation.js';
// Coordinates are east, south and elevation. Each member belongs to one parcel.
export const kinds = ['roofElevation', 'streetConnectivity', 'functionalZones', 'occlusion'];
export const names = {roofElevation:'高程关系', streetConnectivity:'沿街入口与路网', functionalZones:'功能分区', occlusion:'信息遮挡'};
export const visibleParcels = (scene, view) => {
  const ids = view.visible == null ? null : new Set(view.visible);
  return scene.parcels.filter(p => !ids || ids.has(p.id));
};
export function footprint([x,y,w,h], z=0) {
  return [[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z]];
}
export function faces(rings) {
  if (!rings?.length) return [];
  const result = [rings[0].slice().reverse(), ...(rings.length>1 ? [rings.at(-1)] : [])];
  for (let j=1;j<rings.length;j++) for(let k=0;k<rings[j].length;k++) {
    const n=(k+1)%rings[j].length;
    result.push([rings[j-1][k],rings[j-1][n],rings[j][n],rings[j][k]]);
  }
  return result.filter(f=>f.length>=3);
}
export function projector(camera={},ratio=1) {
  const a=(camera.azimuth??45)*Math.PI/180, e=(camera.elevation??32)*Math.PI/180;
  const ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
  return ([x,y,z=0]) => {
    const depth=x*sa+y*ca, height=z*ratio;
    return [x*ca-y*sa,depth*se-height*ce,depth*ce+height*se];
  };
}
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function roofPeaks(parcels) {
  const peaks=[];
  for(const p of parcels) {
    const groups = new Map();
    for(const m of p.members??[]) {
      if(m.role!=='building'||!m.rings?.length||m.rings.length<2) continue;
      const flat=m.rings.flat(), z=Math.max(...flat.map(v=>v[2]));
      const group=m.group??m.id;
      if(z<=0 || (groups.get(group)?.z??-Infinity)>=z) continue;
      const ring=m.rings.findLast(r=>r.length>=3&&r.every(v=>v[2]===z));
      let xy=flat.find(v=>v[2]===z);
      if(ring) {
        const turns=ring.map((v,i)=>orient(ring[(i+ring.length-1)%ring.length],v,ring[(i+1)%ring.length]));
        if(Math.min(...turns)>=-1e-9||Math.max(...turns)<=1e-9)
          xy=[0,1].map(k=>ring.reduce((s,v)=>s+v[k],0)/ring.length);
      }
      groups.set(group,{parcelId:p.id,group,member:m.id,x:xy[0],y:xy[1],z});
    }
    peaks.push(...groups.values());
  }
  return peaks;
}
// Integer predicates keep nearly collinear roofs and cocircular diagonals reproducible.
function triangulation(peaks) {
  const unique=new Map();
  peaks.forEach((p,i)=>{const q=[p.x,p.y].map(x=>BigInt(Math.round(x*1e5)));
    const old=unique.get(String(q)); if(!old||peaks[old.i].z<p.z) unique.set(String(q),{q,i});});
  const points=[...unique.values()].sort((a,b)=>Number(a.q[0]-b.q[0])||Number(a.q[1]-b.q[1]));
  const q=points.map(p=>p.q),n=q.length;
  if(n<3||q.every(v=>orient(q[0],q[n-1],v)===0n))
    return {triangles:[],edges:points.slice(1).map((p,i)=>[points[i].i,p.i])};
  const span=BigInt(Math.ceil(Math.max(...[0,1].map(k=>Math.max(...q.map(v=>Number(v[k])))-Math.min(...q.map(v=>Number(v[k])))),1)));
  const m=16n*span**3n,[x,y]=q[0]; q.push([x-m,y-m],[x+m,y-m],[x,y+m]);
  let mesh=[[n,n+1,n+2]];
  for(let i=0;i<n;i++) {
    const boundary=new Map(), next=[];
    for(const tri of mesh) {
      const [[a,b],[c,d],[e,f]]=tri.map(j=>[q[j][0]-q[i][0],q[j][1]-q[i][1]]);
      if((a*a+b*b)*(c*f-d*e)-(c*c+d*d)*(a*f-b*e)+(e*e+f*f)*(a*d-b*c)<0n) {next.push(tri); continue;}
      for(let k=0;k<3;k++) {const pair=[tri[k],tri[(k+1)%3]].sort((u,v)=>u-v);const key=pair.join(',');
        if(boundary.has(key)) boundary.delete(key);else boundary.set(key,pair);}
    }
    for(const [a,b] of boundary.values()) {const sign=orient(q[a],q[b],q[i]);if(sign!==0n) next.push(sign>0n?[a,b,i]:[b,a,i]);}
    mesh=next;
  }
  const triangles=mesh.filter(t=>t.every(k=>k<n)).map(t=>t.map(k=>points[k].i)),edges=new Map();
  for(const t of triangles) for(let k=0;k<3;k++){const pair=[t[k],t[(k+1)%3]].sort((a,b)=>a-b);edges.set(pair.join(','),pair);}
  return {triangles,edges:[...edges.values()]};
}
function forest(items, candidates) {
  const parent=new Map(items.map(i=>[i,i]));
  function root(i){while(parent.get(i)!==i){parent.set(i,parent.get(parent.get(i)));i=parent.get(i);}return i;}
  return candidates.sort((a,b)=>a.distance-b.distance).filter(e=>{const a=root(e.from),b=root(e.to);
    if(a===b) return false;parent.set(a,b);return true;});
}
function roofs(scene,view,visible) {
  const peaks=roofPeaks(scene.parcels),mesh=triangulation(peaks),ids=new Set(visible.map(p=>p.id));
  const active=peaks.map((p,i)=>i).filter(i=>ids.has(peaks[i].parcelId)), links=[];
  for(let j=0;j<active.length;j++) for(let k=j+1;k<active.length;k++){
    let a=active[j],b=active[k];if(peaks[a].z>peaks[b].z) [a,b]=[b,a];
    links.push({from:a,to:b,distance:Math.hypot(peaks[a].x-peaks[b].x,peaks[a].y-peaks[b].y),rise:peaks[b].z-peaks[a].z});
  }
  return {peaks,...mesh,rows:forest(active,links)};
}
function shared(a,b) {
  for(let k=0;k<2;k++) {
    const t=1-k, lo=Math.max(a[t],b[t]),hi=Math.min(a[t]+a[t+2],b[t]+b[t+2]);
    if(hi-lo<1e-8) continue;
    for(const sign of [1,-1]) {
      const fixed=sign===1?a[k]+a[k+2]:a[k],other=sign===1?b[k]:b[k]+b[k+2];
      if(Math.abs(fixed-other)<1e-8) return {axis:k,fixed,lo,hi,sign};
    }
  }
  return null;
}
const onSide=(side,t)=>side.axis===0?[side.fixed,t]:[t,side.fixed];
function zones(visible,mode) {
  const labels=new Map(), rows=[];
  for(const p of visible) {
    const f=p.zone??p.use,style=canonicalDesign(p.classification?.design);
    if(mode!=='style' && (['reserve','resolve_use'].includes(p.planningAction)||!f)) continue;
    const label=mode==='style'?style:mode==='combined'?(style?f+' · '+style:null):f;
    if(label){if(!labels.has(label))labels.set(label,[]);labels.get(label).push(p);}
  }
  for(const [label,parcels] of labels) {
    const unseen=new Set(parcels);
    while(unseen.size){const first=unseen.values().next().value,group=[first];unseen.delete(first);
      for(const p of group) for(const other of unseen) if(p.rect&&other.rect&&shared(p.rect,other.rect)){
        unseen.delete(other);group.push(other);}
      rows.push({label,parcels:group.map(p=>p.id)});
    }
  }
  return {rows};
}
function roadGraph(scene) {
  if(scene.source?.format==='osm'){
    const graph=new Map(),coordinates=new Map(),gates=[];
    for(const way of scene.source.network){
      const t=way.tags,access=t.foot??t.access;
      if(['no','private'].includes(access) || ['motorway','motorway_link','construction','proposed'].includes(t.highway))continue;
      for(let i=0;i<way.nodes.length;i++){
        const id=way.nodes[i],xy=way.xy[i];coordinates.set(id,xy);
        if(!graph.has(id))graph.set(id,new Map());
        if(!i)continue;
        const last=way.nodes[i-1],len=distance(way.xy[i-1],xy);
        if(t['oneway:foot']!=='-1')graph.get(last).set(id,len);
        if(t['oneway:foot']!=='yes')graph.get(id).set(last,len);
      }
    }
    for(const p of scene.parcels){
      for(const id of p.entranceNodes??[]){
        if(graph.has(id))gates.push({parcelId:p.id,point:coordinates.get(id),node:id,source:'osm:entrance'});
      }
    }
    return {gates,graph,coordinates};
  }
  const roads=scene.roads??[], graph=new Map(), coordinates=new Map(), stations=roads.map(()=>new Map()),gates=[];
  function node(p){const id=p.map(v=>Math.round(v*1e8)/1e8).join(',');if(!graph.has(id)){coordinates.set(id,p);graph.set(id,new Map());}return id;}
  function edge(p,q){const a=node(p),b=node(q);if(a===b)return;const d=distance(p,q);graph.get(a).set(b,d);graph.get(b).set(a,d);}
  function join(i,p){const [x,y,w,h]=roads[i].rect;
    const mid=w>=h?[p[0],y+h/2]:[x+w/2,p[1]];edge(p,mid);stations[i].set(node(mid),mid);}
  for(let i=0;i<roads.length;i++)for(let j=i+1;j<roads.length;j++){
    const s=shared(roads[i].rect,roads[j].rect);if(s){const p=onSide(s,(s.lo+s.hi)/2);join(i,p);join(j,p);}
  }
  for(const p of scene.parcels) {
    if(!p.rect||p.planningAction==='reserve')continue;
    const fronts=roads.map((r,i)=>({s:shared(p.rect,r.rect),i})).filter(f=>f.s);
    if(!fronts.length) continue;
    const hint=p.entrance??p.entryHint;
    const runs=[];
    for(const {s} of fronts.toSorted((a,b)=>a.s.axis-b.s.axis||a.s.sign-b.s.sign||a.s.lo-b.s.lo)){
      const last=runs.at(-1);
      if(last&&last.axis===s.axis&&last.sign===s.sign&&Math.abs(last.hi-s.lo)<1e-8) last.hi=s.hi;
      else runs.push({...s});
    }
    const score=s=>{const t=hint?Math.max(s.lo,Math.min(s.hi,hint[1-s.axis])):(s.lo+s.hi)/2;
      const point=onSide(s,t);return {point,value:hint?distance(hint,point):s.lo-s.hi,side:s};};
    const best=runs.map(score).sort((a,b)=>a.value-b.value)[0],point=best.point;
    const side=best.side, matches=fronts.filter(({s})=>s.axis===side.axis&&s.sign===side.sign&&point[1-s.axis]>=s.lo-1e-8&&point[1-s.axis]<=s.hi+1e-8);
    matches.forEach(({i})=>join(i,point));
    gates.push({parcelId:p.id,point,node:node(point),source:p.entranceSource??(p.entranceStatus==='inferred'?'inferred':p.entrance&&best.value<1e-6?'registered':hint?'entry projection':'longest frontage')});
  }
  stations.forEach((s,i)=>{const r=roads[i].rect,k=r[2]>=r[3]?0:1;
    const stops=[...s.values()].sort((a,b)=>a[k]-b[k]);for(let j=1;j<stops.length;j++)edge(stops[j-1],stops[j]);});
  return {gates,graph,coordinates};
}
function shortest(graph,start) {
  const d=new Map([[start,0]]),prev=new Map(),todo=new Set([start]);
  while(todo.size){let a;for(const id of todo)if(a===undefined||d.get(id)<d.get(a))a=id;
    todo.delete(a);for(const [b,w] of graph.get(a)){const v=d.get(a)+w;
      if(v<(d.get(b)??Infinity)-1e-9){d.set(b,v);prev.set(b,a);todo.add(b);}}}
  return {d,prev};
}
function streets(scene,view,visible) {
  const {gates:all,graph,coordinates}=roadGraph(scene),byId=new Map(visible.map(p=>[p.id,p]));
  const gates=all.filter(g=>byId.has(g.parcelId)), links=[],nearby=[];
  for(let i=0;i<gates.length;i++){
    const a=gates[i],pa=byId.get(a.parcelId),{d,prev}=shortest(graph,a.node),nearest=new Map();
    for(let j=0;j<gates.length;j++){const b=gates[j],pb=byId.get(b.parcelId),len=d.get(b.node);
      if(i===j||len===undefined)continue;
        if(a.parcelId===b.parcelId)continue;
        const same=pa.classification?.category===pb.classification?.category;
      const functionLabel=pb.zone??pb.use,wantNearby=pa.id===view.selected&&functionLabel&&functionLabel!==(pa.zone??pa.use)&&!['reserve','resolve_use'].includes(pb.planningAction);
      if(!(j>i&&same)&&!wantNearby)continue;
      const path=[];for(let at=b.node;at!==undefined;at=prev.get(at))path.push(coordinates.get(at));
      const e={from:pa.id,to:pb.id,category:pa.classification?.category,distance:len,path:path.reverse()};
      if(j>i&&same)links.push(e);
      if(wantNearby&&(!nearest.has(functionLabel)||nearest.get(functionLabel).distance>len||(nearest.get(functionLabel).distance===len&&pb.id<nearest.get(functionLabel).to)))nearest.set(functionLabel,{...e,function:functionLabel});
    }
    nearby.push(...[...nearest.values()].sort((a,b)=>a.distance-b.distance||a.to.localeCompare(b.to)).slice(0,3));
  }
  const connected=new Set(gates.map(g=>g.parcelId));
  return {gates,rows:forest(gates.map(g=>g.parcelId),links),nearby,isolated:visible.filter(p=>p.planningAction!=='reserve'&&!connected.has(p.id)).map(p=>p.id)};
}


function sight(scene,view,visible) {
  const camera={...scene.camera,...view.camera}, ratio=scene.units?.verticalToHorizontal??1;
  const project=projector(camera,ratio), bodies=new Map(), roadIds=new Set();
  for(const p of visible)for(const m of p.members??[]){
    if(!m.rings?.length||!['building','terrain'].includes(m.role))continue;
    const id=JSON.stringify([p.id,m.group??m.id]);
    if(!bodies.has(id)) bodies.set(id,{id,parcelId:p.id,group:m.group??m.id,faces:[],members:[],role:m.role});
    const b=bodies.get(id);b.members.push(m.name??m.id);b.faces.push(...faces(m.rings));
  }
  if(view.buildings===false)bodies.clear();
  if(view.roads!==false)for(const road of scene.roads??[]){
    const id=JSON.stringify(['road',road.id,'surface']);roadIds.add(id);
    bodies.set(id,{id,parcelId:road.id,faces:[footprint(road.rect)],members:[road.id],role:'road'});
  }
  const layers=new Map(), samples=new Map();let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const body of bodies.values()){
    body.faces=body.faces.map(face=>face.map(v=>{const q=project(v);
      minX=Math.min(minX,q[0]);minY=Math.min(minY,q[1]);maxX=Math.max(maxX,q[0]);maxY=Math.max(maxY,q[1]);return q;}));
  }
  const rate=Math.min(view.samplesPerUnit??3,1024/Math.max(maxX-minX,maxY-minY,1)),stride=1028;
  for(const b of bodies.values()){
    const depth=new Map();samples.set(b.id,depth);
    for(const face of b.faces)for(let j=1;j+1<face.length;j++){
      const [a,c,d]=[face[0],face[j],face[j+1]].map(v=>[(v[0]-minX)*rate,(v[1]-minY)*rate,v[2]]);
      const area=orient(a,c,d);if(Math.abs(area)<1e-9)continue;
      for(let y=Math.ceil(Math.min(a[1],c[1],d[1])-.5);y<=Math.floor(Math.max(a[1],c[1],d[1])-.5);y++)
        for(let x=Math.ceil(Math.min(a[0],c[0],d[0])-.5);x<=Math.floor(Math.max(a[0],c[0],d[0])-.5);x++){
          const q=[x+.5,y+.5],u=orient(c,d,q)/area,v=orient(d,a,q)/area,w=1-u-v;
          if(Math.min(u,v,w)<-1e-8)continue;
          const k=y*stride+x,z=u*a[2]+v*c[2]+w*d[2];
          if(z>(depth.get(k)??-Infinity))depth.set(k,z);
        }
    }
    for(const [k,z] of depth){if(!layers.has(k))layers.set(k,[]);layers.get(k).push({id:b.id,z});}
  }
  const pairs=new Map(),totals=new Map(),pixelList=[];
  for(const [k,hits] of layers){
    if(hits.length<2)continue;
    hits.sort((a,b)=>b.z-a.z);const first=hits.find(h=>!roadIds.has(h.id));if(!first)continue;
    for(const hit of hits){
      if(hit.id===first.id||hit.z>=first.z-1e-7||bodies.get(hit.id).role==='terrain')continue;
      const key=JSON.stringify([first.id,hit.id]);pairs.set(key,(pairs.get(key)??0)+1);
      totals.set(hit.id,(totals.get(hit.id)??0)+1);
      if(view.includePatches!==false)pixelList.push([k,first.id,hit.id]);
    }
  }
  const rows=[],roads=[],fronts=new Map(),nearFull=new Set();
  for(const [key,count] of pairs) {
    const [front,back]=JSON.parse(key), f=bodies.get(front),b=bodies.get(back);
    const fraction=totals.get(back)/samples.get(back).size;
    const r={front,back,frontParcel:f.parcelId,backParcel:b.parcelId,frontGroup:f.group,backGroup:b.group,
      frontParts:f.members,backParts:b.members,pixels:count,fraction,sourceFraction:count/samples.get(back).size};
    if(roadIds.has(back)){roads.push(r);continue;}
    fronts.set(front,(fronts.get(front)??0)+1);if(fraction>=.9)nearFull.add(back);rows.push(r);
  }
  // Keep hit IDs only for interactive renders. Each merged strip must have identical contributors.
  const hits=new Map(),relations=[...rows,...roads];
  if(view.pickable){
    const index=new Map(relations.map((r,i)=>[JSON.stringify([r.front,r.back]),i]));
    for(const [k,f,b] of pixelList){
      if(!hits.has(k))hits.set(k,[]);
      hits.get(k).push(index.get(JSON.stringify([f,b])));
    }
  }
  const marks=new Map(),roadMarks=new Map();
  for(const [k,,b] of pixelList)if(roadIds.has(b)){const id=bodies.get(b).parcelId;if(!roadMarks.has(id))roadMarks.set(id,new Set());roadMarks.get(id).add(k);}
  for(const [k,f,b] of pixelList)marks.set(k,Math.max(marks.get(k)??0,roadIds.has(b)?30:nearFull.has(b)?75:fronts.get(f)>1?60:45));
  const patches=[];
  for(const [k,level] of [...marks].sort((a,b)=>a[0]-b[0])){
    const x=k%stride,y=Math.floor(k/stride),last=patches.at(-1);
    const pick=hits.get(k)?.join(',');
    if(last&&last[1]===y&&last[0]+last[2]===x&&last[3]===level&&last[4]===pick)last[2]++;
    else patches.push(pick===undefined?[x,y,1,level]:[x,y,1,level,pick]);
  }
  const roadPatches=[];
  for(const [id,pixels] of roadMarks){let last;
    for(const k of [...pixels].sort((a,b)=>a-b)){const x=k%stride,y=Math.floor(k/stride);
      if(last&&last[2]===y&&last[1]+last[3]===x)last[3]++;else{last=[id,x,y,1];roadPatches.push(last);}}}
  return {rows,roads,patches,roadPatches,sampling:{rate,origin:Number.isFinite(minX)?[minX,minY]:[0,0]},camera};
}
export function analyze(kind,scene,view={}) {
  const visible=visibleParcels(scene,view), common={kind,units:scene.units,visible:visible.map(p=>p.id)};
  const functions={roofElevation:()=>roofs(scene,view,visible),streetConnectivity:()=>streets(scene,view,visible),
    functionalZones:()=>zones(visible,view.zoneMode??'function'),occlusion:()=>sight(scene,view,visible)};
  if(!Object.hasOwn(functions,kind))throw Error('Unknown analysis: '+kind);
  const gaps=visible.filter(p=>!p.rect).map(p=>({parcelId:p.id,missing:'rect'}));
  if(kind==='streetConnectivity'&&!scene.roads?.length&&!scene.source?.network?.length)gaps.push({missing:'roads'});
  if(kind==='streetConnectivity'&&scene.source?.format==='osm'){
    const connected=new Set(roadGraph(scene).gates.map(g=>g.parcelId));
    for(const p of visible)if(!connected.has(p.id))gaps.push({parcelId:p.id,missing:'mapped entrance on walk network'});
  }
  if(kind==='functionalZones'&&scene.schema==='map-edit-assist.source/1'){
    for(const p of visible)if(!p.zone&&!p.use)gaps.push({parcelId:p.id,missing:'verified function'});
  }
  if(['occlusion','roofElevation'].includes(kind)) for(const p of visible)
    if(p.planningAction==='building'&&!p.members.some(m=>m.role==='building'&&m.rings?.length))gaps.push({parcelId:p.id,missing:'building geometry'});
  return {...common,...functions[kind](),gaps};
}
