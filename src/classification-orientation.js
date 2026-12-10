// Shared by the classification pipeline and the self-contained browser report.
export const designFamilies=['历史建筑','折衷／改造建筑','现代建筑','景观','功能建筑'];
export const legacyHostDesign=['古建','折衷主义设计／改造','现代性建筑','参数化设计','自然景观'];
const designAliases=new Map([
  ['古建','历史建筑'],['古建筑','历史建筑'],
  ['折衷主义设计／改造','折衷／改造建筑'],['折衷/改造建筑','折衷／改造建筑'],['折衷主义设计/改造','折衷／改造建筑'],
  ['现代性建筑','现代建筑'],['参数化设计','现代建筑'],['自然景观','景观']
]);
const formerPrimarySubtypes=new Set(['参数化设计','自然景观']);
export function canonicalDesign(value){
  return designAliases.get(value)??value;
}
export function designVocabulary(values){
  if(!Array.isArray(values)||!values.length)return [...designFamilies];
  // The old bundled profile selected all host categories. Carry that intent forward.
  if(values.length===legacyHostDesign.length&&legacyHostDesign.every(v=>values.includes(v)))return [...designFamilies];
  return [...new Set(values.map(canonicalDesign))];
}
export function normalizeDesignClaim(claim){
  if(!claim||typeof claim!=='object')return claim;
  const value=canonicalDesign(claim.value),subtype=formerPrimarySubtypes.has(claim.value)?claim.value:claim.subtype;
  return {...claim,value,...(subtype?{subtype,detail:claim.detail??subtype}:{}),
    ...(Array.isArray(claim.secondary)?{secondary:claim.secondary.map(normalizeDesignClaim)}:{})};
}
export function normalizeParcelClassification(c){
  if(!c)return c;
  const primary=normalizeDesignClaim({value:c.design,subtype:c.designSubtype,detail:c.designDetail});
  const secondary=(c.secondary??[]).map(normalizeDesignClaim);
  const aux=[...new Set([...(c.aux??[]).map(canonicalDesign),...secondary.map(v=>v.value)])];
  const auxSubtypes=[...new Set([...(c.auxSubtypes??[]),...(c.aux??[]).filter(v=>formerPrimarySubtypes.has(v)),...secondary.map(v=>v.subtype).filter(Boolean)])];
  return {...c,design:primary.value,...(primary.subtype?{designSubtype:primary.subtype,designDetail:primary.detail}:{}),aux,
    ...(c.secondary?{secondary}:{}),...(auxSubtypes.length?{auxSubtypes}:{})};
}
export function designFilterValue(value){
  return formerPrimarySubtypes.has(value)?value:canonicalDesign(value);
}
export function knownDesignSubtype(value){
  return formerPrimarySubtypes.has(value);
}
export function designFilterTags(raw){
  const c=normalizeParcelClassification(raw);
  if(!c)return [];
  const secondary=c.secondary??[];
  const details=[{value:c.design,detail:c.designDetail},...secondary]
    .filter(s=>knownDesignSubtype(s.detail)&&canonicalDesign(s.detail)===s.value).map(s=>s.detail);
  return [...new Set([c.design,...c.aux,...(c.auxSubtypes??[]),c.designSubtype,...secondary.flatMap(s=>[s.value,s.subtype]),...details].filter(Boolean))];
}
export function designPath(claim){
  const c=normalizeDesignClaim(claim);
  return [...new Set([c?.value,c?.subtype,c?.detail].filter(Boolean))].join(' › ');
}
