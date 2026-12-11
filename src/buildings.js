// Keep a single map parcel for display. Expand only the production and research records.
export function productionRows(project,rows=project.parcels) {
  if(project.source?.format!=='work-order')return rows;
  return rows.flatMap(p=>{
    if(!p.buildings?.length)return [p];
    return p.buildings.map(b=>{
      const members=p.members.filter(m=>m.kind==='body'&&m.buildingId===b.id);
      if(b.parcelId!==p.id||!members.length||members.length!==b.memberIds.length||
         !members.every(m=>b.memberIds.includes(m.id)))throw Error('Invalid building membership: '+b.id);
      const tags=new Map([...(p.designTags??[]),...(b.designTags??[])].map(t=>[t.ref,t]));
      // Plot-level roles are context, never proof of an individual building's role.
      const classification=b.classification??{};
      const facts=[...(b.facts??[])];
      return {...p,buildings:undefined,...b,members,facts,classification,designTags:[...tags.values()],
        use:b.use,plotName:p.name,plotTags:p.designTags??[],plotFacts:p.facts??[],plotClassification:p.classification??{}};
    });
  });
}

export function identity(p) {
  if(!p.parcelId)return {};
  return {parcelId:p.parcelId,plotName:p.plotName,memberIds:p.memberIds,bridgeIds:p.bridgeIds,
    plotTags:p.plotTags,plotFacts:p.plotFacts,plotClassification:p.plotClassification,
    classification:p.classification,designTags:p.designTags};
}
