import {need} from './model.js';

export function applyClaims(input,evidence){
  if(evidence){
    need(evidence.revision===input.revision && Array.isArray(evidence.records),'Evidence revision or records mismatch');
    for(const fact of evidence.records){
      const row=input.parcels.flatMap(r=>[r,...(input.source?.format==='work-order'?r.buildings??[]:[])]).find(r=>r.id===fact.entityId);
      if(row?.memberIds && fact.part)need(row.memberIds.includes(fact.part),'Observation belongs to another building');
      need(row && typeof fact.field==='string' && typeof fact.value==='string' && fact.value.trim() &&
        /^https:\/\//.test(fact.url) && fact.quote && fact.reviewer,'Expected a reviewed, sourced observation on this map');
      (row.facts??=[]).push({...fact,status:'confirmed'});
      if(fact.field==='height' && fact.scope==='whole-building'){
        const value=Number(fact.value);
        need(Number.isFinite(value)&&value>0&&fact.unit==='m'&&input.units.vertical==='m','Expected a positive metric whole-building height');
        // A surveyed building height is evidence, not a uniform height for every designed wing and bridge.
        if(input.source?.format==='work-order')continue;
        need(row.height==null||['unknown','design.placeholder','inferred.levels'].includes(row.heightSource)||Math.abs(row.height-value)<0.001,'Conflicting height observation');
        row.height=value;row.heightSource='reviewed.source';
        for(const m of row.members){
          m.height=value;m.heightSource='reviewed.source';
          if(m.rings?.length===2)m.rings[1]=m.rings[0].map(([x,y,z])=>[x,y,z+value]);
          else if(m.outlineXY)m.rings=[0,value].map(z=>m.outlineXY.map(([x,y])=>[x,y,z]));
        }
      }
      if(fact.field==='use' && fact.scope==='whole-building'){
        need(!row.use||row.use===fact.value,'Conflicting function claim');
        row.use=fact.value;
      }
    }
  }
}
