/* Sauvegarde unifiée : validation en lecture seule et fusion sans écrasement. */
window.DJPBackupEngine=(function backupEngine(){
 const clone=x=>JSON.parse(JSON.stringify(x));
 const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
 const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 function canonical(x){if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";if(obj(x))return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";return JSON.stringify(x)}
 const equal=(a,b)=>canonical(a)===canonical(b);
 function safeTree(x,depth=0){if(depth>60)throw Error("Structure trop profonde");if(Array.isArray(x)){for(const v of x)safeTree(v,depth+1)}else if(obj(x)){for(const [k,v] of Object.entries(x)){if(["__proto__","constructor","prototype"].includes(k))throw Error("Clé réservée interdite");safeTree(v,depth+1)}}else if(typeof x==="number"&&!Number.isFinite(x))throw Error("Nombre invalide")}
 function eventRows(rows){
  if(!Array.isArray(rows)||rows.length>50000)throw Error("Liste des prestations invalide");const ids=new Set();
  for(const e of rows){if(!obj(e)||typeof e.id!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(e.id)||ids.has(e.id)||!date(e.date))throw Error("Identifiant dupliqué ou date invalide dans le planning");ids.add(e.id);
   if(e.record_type!==undefined&&!["booking","unavailability"].includes(e.record_type))throw Error("Type de fiche inconnu");
   if(e.record_type!=="unavailability"&&!["demande","option","confirmee","realisee","annulee"].includes(e.statut))throw Error("Statut de prestation inconnu");
   for(const k of ["cachet","frais_deplacement","acompte_demande","acompte_recu","solde_recu","acompte"]){const v=e[k];if(v!==undefined&&v!==null&&v!==""&&((typeof v!=="number"&&typeof v!=="string")||!Number.isFinite(Number(v))||Number(v)<0))throw Error("Montant historique invalide : "+k)}
   if(e.vat_rate!==undefined&&e.vat_rate!==null&&e.vat_rate!==""&&(typeof e.vat_rate!=="number"||!Number.isFinite(e.vat_rate)||e.vat_rate<0||e.vat_rate>100))throw Error("TVA historique invalide");
  }return rows;
 }
 function settings(x){if(x===null)return null;if(!obj(x)||own(x,"djName")&&typeof x.djName!=="string")throw Error("Réglages invalides");return x}
 function finance(x){if(x===null)return null;if(!obj(x))throw Error("Taux historiques invalides");let sum=0;for(const k of ["socialRate","taxRate","cfpRate"]){if(!own(x,k))continue;const v=x[k];if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>=100)throw Error("Taux historique invalide : "+k);sum+=v}if(sum>=100)throw Error("Prélèvements historiques invalides");return x}
 function business(x,validators){
  if(x===null)return null;if(!obj(x)||x.version!==1||!Array.isArray(x.simulations))throw Error("Registre Business Studio invalide");
  if(x.config!==null&&x.config!==undefined)validators.config(x.config);
  if(x.assets!==undefined&&x.assets!==null)validators.assets(x.assets);
  if(x.quotes!==undefined&&x.quotes!==null)validators.quotes(x.quotes);
  if(x.finance!==undefined&&x.finance!==null)validators.finance(x.finance);
  const ids=new Set();for(const s of x.simulations){if(!obj(s)||typeof s.id!=="string"||!s.id||ids.has(s.id)||!obj(s.meta)||!obj(s.snapshot)||!obj(s.result)||!obj(s.result.client)||!obj(s.result.internal))throw Error("Simulation invalide ou dupliquée");ids.add(s.id);const r=validators.calculate(s.snapshot.config,s.snapshot.input);if(!equal(r.client,s.result.client)||!equal(r.internal,s.result.internal))throw Error("Instantané de simulation incohérent : "+s.id)}
  for(const q of x.quotes?.quotes||[]){if(!ids.has(q.simulationId))throw Error("Simulation d'origine d'un devis absente");}
  return x;
 }
 function parse(raw,validators,recipe=false){
  if(!obj(raw))throw Error("Fichier non reconnu");safeTree(raw);
  if(raw.source_mode==="recette"&&!recipe)throw Error("Sauvegarde de recette interdite dans la production");
  if(raw.app==="DJ Planner"&&Array.isArray(raw.events)){
   if(raw.format_version!==undefined&&raw.format_version!==2)throw Error("Format de sauvegarde non pris en charge");
   if(!/^(?:1\.[0-9]+(?:\.[0-9]+)?|2\.0-dev[1-5]|2\.0)$/.test(String(raw.version)))throw Error("Version de sauvegarde non prise en charge");
   return clone({events:eventRows(raw.events),settings:own(raw,"settings")?settings(raw.settings):null,finance_settings:own(raw,"finance_settings")?finance(raw.finance_settings):null,business_studio:own(raw,"business_studio")?business(raw.business_studio,validators):null,source_mode:raw.source_mode||"ancien"});
  }
  if(raw.version===1&&Array.isArray(raw.simulations))return clone({events:[],settings:null,finance_settings:null,business_studio:business(raw,validators),source_mode:raw.source_mode||"ancien"});
  throw Error("Fichier non reconnu : une sauvegarde JSON DJ Planner est nécessaire");
 }
 function plan(incoming,current,planningOnly=false){
  const existing=new Map(current.events.map(e=>[e.id,e])),add=[],same=[],conflicts=[];
  for(const e of incoming.events){const prev=existing.get(e.id);if(!prev)add.push(clone(e));else if(equal(prev,e))same.push(e.id);else conflicts.push(e.id)}
  const writes={},kept=[],sectionConflicts=[];
  if(!planningOnly)for(const k of ["settings","finance_settings","business_studio"]){const src=incoming[k],dst=current[k];if(src===null||src===undefined)continue;if(dst===null||dst===undefined)writes[k]=clone(src);else if(equal(src,dst))kept.push(k);else sectionConflicts.push(k)}
  return {add,same,conflicts,writes,kept,sectionConflicts,blocked:!planningOnly&&(conflicts.length>0||sectionConflicts.length>0),planningOnly};
 }
 function summarize(es){let received=0,bookings=0,unavailability=0;for(const e of es){if(e.record_type==="unavailability"){unavailability++;continue}bookings++;const a=Number(e.acompte_recu??e.acompte??0)||0;const b=Number(e.solde_recu??(e.paiement==="paye"?Math.max(0,(Number(e.cachet)||0)-a):0))||0;received+=Math.round(a*100)+Math.round(b*100)}return{count:es.length,bookings,unavailability,receivedCents:received}}
 function validateJournal(j,validators){if(!obj(j)||j.version!==1||typeof j.id!=="string"||!obj(j.writes)||!Array.isArray(j.add))throw Error("Journal de restauration invalide");safeTree(j);eventRows(j.add);for(const [k,x] of Object.entries(j.writes)){if(k==="settings")settings(x);else if(k==="finance_settings")finance(x);else if(k==="business_studio")business(x,validators);else throw Error("Section journal inconnue")}return clone(j)}
 return {parse,plan,summarize,equal,canonical,eventRows,validateJournal};
})();
