import {need} from './model.js';
export function checkDiagram(kind,r) {
  const checks=['one visible ID per parcel'];
  need(new Set(r.visible).size===r.visible.length,checks[0]);
  if(kind==='roofElevation'){
    const active=new Set(r.visible),n=r.peaks.filter(p=>active.has(p.parcelId)).length;
    need(r.rows.length===Math.max(0,n-1)&&r.rows.every(e=>e.rise>=0),'Invalid roof comparison tree');
    need(r.triangles.every(t=>new Set(t).size===3&&t.every(i=>r.peaks[i])),'Invalid roof surface');
    checks.push('visible tree spans '+n+' peaks','triangles reference existing roofs');
  } else if(kind==='streetConnectivity'){
    const gates=new Map(r.gates.map(g=>[g.parcelId,g.point]));
    for(const e of r.rows){
      need(JSON.stringify(e.path[0])===JSON.stringify(gates.get(e.from))&&JSON.stringify(e.path.at(-1))===JSON.stringify(gates.get(e.to)),'Route misses entrance');
      const length=e.path.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-e.path[i][0],p[1]-e.path[i][1]),0);
      need(Math.abs(length-e.distance)<1e-5,'Route distance mismatch');
    }
    checks.push('path endpoints match frontage gates','polyline distances equal network distances');
  } else if(kind==='functionalZones'){
    const ids=r.rows.flatMap(z=>z.parcels);need(ids.length===new Set(ids).size,'Parcel counted twice');
    checks.push('each included parcel belongs to one zone component');
  } else {
    need([...r.rows,...r.roads].every(e=>e.front!==e.back&&e.fraction>0&&e.fraction<=1&&e.pixels>0),'Invalid occlusion ratio');
    checks.push('separate foreground and background, bounded nonzero coverage');
  }
  return checks;
}

