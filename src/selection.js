const hooks=['selection','layout','classify','research','inventory','massing','preview','analyze'];
const reads=['selection','placement','classification','facts','members','skillNotes'];
const types=['text','number','boolean','json'];
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const named=v=>nonempty(v)&&/^[a-z][a-z0-9._-]*$/i.test(v);
const unique=list=>new Set(list).size===list.length;
function check(ok,msg){if(!ok)throw Error(msg);}
export function candidateState(row){
  const d=row.selection;check(d&&['studying','shortlisted','selected','excluded'].includes(d.status),'Invalid selection for '+row.id);
  check(d.placement==null||['unplaced','trial','placed'].includes(d.placement),'Invalid placement decision for '+row.id);
  if(['selected','excluded'].includes(d.status))check(nonempty(d.reason)&&nonempty(d.decidedBy),'Name the selection decision maker and reason for '+row.id);
  return d.status;
}
export function skillRegistry(entries=[]){
  check(Array.isArray(entries)&&entries.every(s=>s&&typeof s==='object')&&unique(entries.map(s=>s.id)),'Duplicate or invalid information Skills');
  for(const s of entries){
    check(named(s.id)&&nonempty(s.version)&&nonempty(s.title)&&hooks.includes(s.stage),'Invalid Skill manifest');
    check(s.enabled==null||typeof s.enabled==='boolean','Invalid enabled flag');
    check(Array.isArray(s.reads)&&unique(s.reads)&&s.reads.every(r=>reads.includes(r)),'Invalid declared inputs for '+s.id);
    check(Array.isArray(s.fields)&&s.fields.length&&unique(s.fields.map(f=>f.key))&&s.fields.every(f=>named(f.key)&&nonempty(f.label)&&types.includes(f.type)),'Invalid declared outputs for '+s.id);
  }
  return entries;
}
