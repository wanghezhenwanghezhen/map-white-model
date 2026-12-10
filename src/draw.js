import {faces,footprint,projector,visibleParcels,names} from './geometry.js';
import {mapHeading} from './design-presets.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function color(value,fallback='#d1d9ce'){return /^#[0-9a-f]{6}$/i.test(value??'')?value:fallback;}
const palette=['#246984','#b65433','#45806a','#9269a9','#a27119','#5777b0','#b3537a','#606c47','#527e87'];
function themeColors(scene,kind,mode,nearby){
  const labels=scene.parcels.map(p=>{const f=p.zone??p.use,s=p.classification?.design;
    return kind==='streetConnectivity'?(nearby?f:p.classification?.category):mode==='style'?s:mode==='combined'&&f&&s?f+' · '+s:f;});
  const keys=[...new Set(labels.filter(Boolean))].sort();
  const colors=new Map(keys.map((v,i)=>[v,i<palette.length?palette[i]:'hsl('+Math.round((i*137.508)%360)+' 43% 40%)']));
  return label=>colors.get(label)??'#52696c';
}
const round=n=>Number(n.toFixed(2));
export function drawing(scene,view={},report=null) {
  const width=1040,height=720, kind=report?.kind, is3=view.mode!=='plan',visible=visibleParcels(scene,view);
  const cam={...scene.camera,...view.camera},proj=is3?projector(cam,scene.units.verticalToHorizontal??1):([x,y,z=0])=>[x,y,z];
  const bounds=[Infinity,Infinity,-Infinity,-Infinity],parts=[],roads=view.roads===false?[]:scene.roads??[],lines=[],legend=new Map();
  for(const p of [...scene.parcels,...(scene.sites??[]),...(scene.roads??[])])if(p.rect){
    const top=Math.max(0,...(p.members??[]).flatMap(m=>(m.rings??[]).map(r=>Math.max(...r.map(v=>v[2])))));
    for(const v of [...footprint(p.rect),...footprint(p.rect,top)]){const [x,y]=proj(v);bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);}
  }
  if(!Number.isFinite(bounds[0]))bounds.splice(0,4,0,0,1,1);
  const scale=Math.min(920/Math.max(bounds[2]-bounds[0],1),490/Math.max(bounds[3]-bounds[1],1))*(view.zoom??1);
  const screen=([x,y])=>[round((x-(bounds[0]+bounds[2])/2)*scale+width/2+(view.pan?.[0]??0)),round((y-(bounds[1]+bounds[3])/2)*scale+320+(view.pan?.[1]??0))];
  function points(f){return f.map(v=>screen(proj(v)).join(',')).join(' ');}
  const zones=new Map(),impacted=new Map(),hotRoads=new Set(),colored=themeColors(scene,kind,view.zoneMode,view.nearby);
  if(kind==='functionalZones')for(const row of report.rows){for(const id of row.parcels)zones.set(id,row.label);legend.set(row.label,(legend.get(row.label)??0)+1);}
  if(kind==='occlusion'){for(const r of report.rows){impacted.set(r.backParcel,Math.max(impacted.get(r.backParcel)??0,r.fraction>=.9?75:15));impacted.set(r.frontParcel,Math.max(impacted.get(r.frontParcel)??0,15));}
    for(const r of report.roads){hotRoads.add(r.backParcel);if(!impacted.has(r.frontParcel))impacted.set(r.frontParcel,15);}}
  const base=[];
  if(view.roads!==false)for(const road of scene.source?.network??[]){
    const coords=road.xy.map(([x,y])=>[x,y,0]);
    base.push('<polyline data-id="'+esc(road.id)+'" points="'+points(coords)+'" fill="none" stroke="#91a5a6" stroke-width="1.5"/>');
  }
  function polygon(id,f,fill,stroke='#819091',opacity=1,sw=.7,member){
    if(f.length<3)return '';
    return '<polygon data-id="'+esc(id)+'" '+(member?'data-member="'+esc(member)+'" ':'')+'points="'+points(f)+'" fill="'+fill+'" fill-opacity="'+opacity+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linejoin="round"/>';
  }
  for(const road of roads)base.push(polygon(road.id,footprint(road.rect),kind?'#d6d9d7':color(road.color,'#b8c4c2')));
  for(const p of [...(scene.sites??[]),...visible]){
    if(!p.rect)continue;const label=zones.get(p.id),hit=impacted.get(p.id);
    if(p.geometry){
      const polys=p.geometry.type==='Polygon'?[p.geometry.coordinates]:p.geometry.coordinates;
      for(const poly of polys){
        const d=poly.map(loop=>'M'+loop.map(([x,y])=>screen(proj([x,y,0])).join(',')).join(' L')+' Z').join(' ');
        base.push('<path data-id="'+esc(p.id)+'" d="'+d+'" fill="'+(label?colored(label):'#e5eae3')+'" fill-rule="evenodd" stroke="#82928e" stroke-width=".7"/>');
      }
    }else base.push(polygon(p.id,footprint(p.rect),kind?'#fafaf6':color(p.color),view.selected===p.id?'#0e5359':'#a0aba8',1,view.selected===p.id?3:.75));
    if(label&&!p.geometry)base.push(polygon(p.id,footprint(p.rect),colored(label),colored(label),.15,.2));
    if(hit&&!p.geometry)base.push(polygon(p.id,footprint(p.rect),hit===75?'#a7497e':'#c16b41','#adc0ba',.15));
    if(view.buildings===false)continue;
    for(const m of p.members??[]){
      const rings=m.rings;if(!rings?.length)continue;
      if(kind==='functionalZones'&&['ground','site'].includes(m.role)&&rings.length===1)continue;
      const surfaces=is3?faces(rings):[rings.at(-1)];
      for(const face of surfaces){
        const projected=face.map(proj),depth=projected.reduce((v,q)=>v+q[2],0)/face.length;
        const side=face.some(v=>v[2]!==face[0][2]);
        let fill=kind?'#f7f8f5':color(m.color,m.role==='water'?'#97c6cc':m.role==='building'?'#faf9f2':color(p.color));
        if(side)fill=kind?'#c8ceca':m.role==='building'?'#c0c9bf':fill;
        parts.push({depth,svg:polygon(p.id,face,fill,view.selected===p.id?'#28665e':'#9da8a0',1,.65,m.id)});
      }
    }
    if(!is3&&hit&&!p.geometry)parts.push({depth:1e10,svg:polygon(p.id,footprint(p.rect),hit===75?'#a7497e':'#c16b41','none',hit/100)});
  }
  const path=(verts,stroke,sw=1,dash='',pick='')=>'<polyline '+(pick?'data-pick="'+esc(pick)+'" ':'')+'points="'+points(verts)+'" fill="none" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-dasharray="'+dash+'" stroke-linecap="round"/>';
  if(kind==='roofElevation'){
    const v=i=>{const p=report.peaks[i];return [p.x,p.y,p.z];};
    for(const [a,b] of report.edges)lines.push(path([v(a),v(b)],'#859ca1',.8,'3 4','mesh:'+a+','+b));
    for(const e of report.rows){lines.push(path([v(e.from),v(e.to)],'#28746c',1.7,'','rise:'+e.from+','+e.to));if(e.rise>0){
      const a=screen(proj(v(e.from))),b=screen(proj(v(e.to))),angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
      lines.push('<path pointer-events="none" d="M-5,-2 L0,0 L-5,2" fill="none" stroke="#28746c" transform="translate('+b.join(' ')+') rotate('+angle+')"/>');}}
    const ids=new Set(report.visible);
    for(const [i,p] of report.peaks.entries())if(ids.has(p.parcelId)){const [x,y]=screen(proj(v(i)));lines.push('<circle data-pick="peak:'+i+'" data-id="'+esc(p.parcelId)+'" cx="'+x+'" cy="'+y+'" r="2.9" fill="#277067"/>');}
  }
  if(kind==='streetConnectivity'){
    for(const e of view.nearby?report.nearby:report.rows){const label=(view.nearby?e.function:e.category)??'Route';legend.set(label,'');lines.push(path(e.path.map(p=>[...p,.02]),colored(label),2.6,'5 3','route:'+JSON.stringify([e.from,e.to])));}
    for(const g of report.gates){const [x,y]=screen(proj([...g.point,.03]));lines.push('<circle data-pick="gate" data-id="'+esc(g.parcelId)+'" cx="'+x+'" cy="'+y+'" r="2.8" fill="#294746"/>');}
  }
  if(kind==='occlusion'){
    if(is3){const {origin,rate}=report.sampling;
      for(const [x,y,w,level,pick] of report.patches){const [sx,sy]=screen([origin[0]+x/rate,origin[1]+y/rate]);
        lines.push('<rect '+(pick?'data-pick="cover:'+esc(pick)+'"':'pointer-events="none"')+' x="'+sx+'" y="'+sy+'" width="'+round(w*scale/rate+.05)+'" height="'+round(scale/rate+.05)+'" fill="'+(level===75?'#963b72':'#ce663f')+'" opacity="'+level/100+'"/>');}}
    else {
      const {origin,rate}=report.sampling,a=(cam.azimuth??45)*Math.PI/180,e=(cam.elevation??32)*Math.PI/180;
      function onGround(x,y){const u=origin[0]+x/rate,v=(origin[1]+y/rate)/Math.sin(e);
        return [u*Math.cos(a)+v*Math.sin(a),-u*Math.sin(a)+v*Math.cos(a),0];}
      for(const [id,x,y,w] of report.roadPatches??[])lines.push(polygon(id,[onGround(x,y),onGround(x+w,y),onGround(x+w,y+1),onGround(x,y+1)],'#ce663f','none',.3));
    }
  }
  if(view.labels)for(const p of visible.filter(p=>p.rect)){const [x,y,w,h]=p.rect,[sx,sy]=screen(proj([x+w/2,y+h/2,0]));
    lines.push('<text class="lbl" data-id="'+esc(p.id)+'" x="'+sx+'" y="'+sy+'">'+esc(p.no??p.name)+'</text>');}
  const legends=kind==='functionalZones'||kind==='streetConnectivity'?[...legend].map(([l,n])=>[colored(l),l+(n?' ('+n+')':'')]):
    kind==='roofElevation'?[['#859ca1','全图屋顶三角网'],['#28746c','可见屋顶 · 低 → 高']]:
    kind==='occlusion'?[['#efddd4','参与 15%'],['#ddb8a5','道路 30%'],['#d49b80','遮一栋 45%'],['#c77c59','遮多栋 60%'],['#963b72','后栋 ≥90% 被挡']]:
    [['#c0c9bf','建筑白模'],['#97c6cc','水体'],['#b8c4c2','道路']];
  const leg=legends.map(([co,l],i)=>{const x=34+(i%4)*247,y=616+Math.floor(i/4)*20;
    return '<g data-legend="'+esc([...legend.keys()][i]??'')+'"><rect x="'+x+'" y="'+(y-8)+'" width="11" height="8" fill="'+co+'"/><text x="'+(x+17)+'" y="'+y+'" font-size="12">'+esc(l)+'</text></g>';}).join('');
  const h=Math.max(height,650+Math.ceil(legends.length/4)*20);
  const heading=mapHeading(scene);
  const header='<g class="'+(kind?'analysis-caption':'map-caption')+'"><text x="32" y="37" font-size="24" font-weight="600">'+esc(kind?names[kind]:heading.title)+'</text><text x="32" y="59" font-size="13">'+esc(heading.subtitle)+'</text></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+h+'" width="'+width+'" height="'+h+'" role="img" aria-label="'+esc(names[kind]??scene.mapId)+'"><style>text{font-family:Arial,Microsoft YaHei,sans-serif;fill:#26413e}.lbl{font-size:11px;text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:2px}</style><rect width="100%" height="100%" fill="#f6f6ef"/>'+header+'<g>'+base.join('')+parts.sort((a,b)=>a.depth-b.depth).map(p=>p.svg).join('')+lines.join('')+'</g><path d="M32 590H1008" stroke="#bfc9c1"/>'+leg+'</svg>';
}

