/* Registre matériel générique, données privées importées localement. */
window.DJPAssetEngine=(function assetEngine(){
 const groups=["DJ01","SON80","SON250","LUM_SHARED","LUM_PLUS","MOB01","MOB02","MOB03","OPT01","COMMON"],statuses=["owned","planned","unknown","retired"];
 const clone=x=>JSON.parse(JSON.stringify(x));
 const validNumber=(x,label,{nullable=false,positive=false,integer=false}={})=>{if(nullable&&x===null)return;if(typeof x!=="number"||!Number.isFinite(x)||x<0||(positive&&x===0)||(integer&&!Number.isInteger(x)))throw Error(label+" : valeur invalide")};
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 function validate(r){
  if(!r||r.version!==1||!Array.isArray(r.items))throw Error("Inventaire non reconnu");validNumber(r.fogConsumable,"Liquide à brouillard");const ids=new Set();
  for(const a of r.items){
   if(!a||typeof a.id!=="string"||!a.id||ids.has(a.id)||typeof a.name!=="string"||!a.name.trim()||!groups.includes(a.group)||!statuses.includes(a.status))throw Error("Fiche matériel invalide");
   ids.add(a.id);validNumber(a.purchase,"Acquisition",{nullable:true});validNumber(a.remaining,"Capital restant",{nullable:true});
   if(a.purchase!==null&&a.remaining!==null&&a.remaining>a.purchase)throw Error(a.name+" : capital restant supérieur au prix");
   validNumber(a.months,"Durée restante",{positive:true,integer:true});validNumber(a.uses,"Sorties annuelles",{positive:true,integer:true});
   if(a.acquiredOn&&!date(a.acquiredOn))throw Error("Date d'achat invalide");if(a.startOn&&!date(a.startOn))throw Error("Date de référence invalide");
   if(!Array.isArray(a.logs))throw Error("Journal matériel invalide");const logIds=new Set();for(const l of a.logs){if(typeof l.id!=="string"||!l.id||logIds.has(l.id)||!date(l.date)||!["maintenance","use"].includes(l.kind)||typeof l.note!=="string")throw Error("Entrée de journal invalide");if(l.kind==="use"&&l.eventId&&a.logs.some(x=>x!==l&&x.kind==="use"&&x.eventId===l.eventId))throw Error("Sortie déjà comptée pour cet événement");logIds.add(l.id);if(l.kind==="maintenance")validNumber(l.amount,"Coût d'entretien");}
  }return clone(r);
 }
 function summarize(r){
  validate(r);const active=r.items.filter(a=>a.status!=="retired");
  const rows=active.map(a=>{const known=a.remaining!==null;const annual=known?a.remaining*Math.min(12,a.months)/a.months:null;return {...a,annual,perUse:annual===null?null:annual/a.uses,monthly:known?a.remaining/a.months:null,recovered:a.purchase!==null&&known?a.purchase-a.remaining:null}});
  const sum=k=>rows.reduce((s,a)=>s+(a[k]??0),0),byGroup=Object.fromEntries(groups.map(g=>[g,{count:0,unknown:0,annual:0,perUse:0}]));
  for(const row of rows){const g=byGroup[row.group];g.count++;if(row.annual===null)g.unknown++;else{g.annual+=row.annual;g.perUse+=row.perUse}}
  return {rows,byGroup,purchase:sum("purchase"),remaining:sum("remaining"),recovered:sum("recovered"),annual:sum("annual"),monthly:sum("annual")/12,unknown:rows.filter(a=>a.purchase===null||a.remaining===null).map(a=>a.name),planned:rows.filter(a=>a.status==="planned"),unconfirmed:rows.filter(a=>a.status==="unknown")};
 }
 function applyCosts(config,r,allowPartial=false){
  const c=clone(config),s=summarize(r),b=s.byGroup;
  if(s.unknown.length&&!allowPartial)throw Error("Des montants sont inconnus. Confirme le calcul partiel.");
  if(groups.some(g=>!b[g].count))throw Error("Inventaire incomplet : chaque groupe doit être représenté avant application.");
  for(const k of ["DJ01","SON80","SON250","MOB01","MOB02","MOB03","OPT01"])c.modules[k].costPerUse=b[k].perUse+(k==="OPT01"?r.fogConsumable:0);
  c.modules.LUM01.costPerUse=b.LUM_SHARED.perUse;c.modules.LUM02.costPerUse=b.LUM_SHARED.perUse+b.LUM_PLUS.perUse;c.commonAnnual=b.COMMON.annual;
  c.assetCostBasis={partial:s.unknown.length>0,unknown:s.unknown,unknownDetails:s.rows.filter(a=>a.remaining===null).map(a=>({name:a.name,group:a.group})),planned:[...s.planned,...s.unconfirmed].map(a=>({name:a.name,group:a.group})),appliedAt:new Date().toISOString()};
  return c;
 }
 return {groups,statuses,validate,summarize,applyCosts};
})();
