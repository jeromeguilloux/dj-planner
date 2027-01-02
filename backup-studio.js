/* Orchestrateur local : journal de reprise, validation, ajout IndexedDB sans écrasement. */
(function backupStudio(){
 const K=window.DJPBackupEngine,$=id=>document.getElementById(id);
 const root=$("backupRestorePanel"),button=$("backupBtn"),input=$("restoreInput");if(!K||!root||!button||!input)return;
 const keys={settings:SETTINGS_KEY,finance_settings:FINANCE_SETTINGS_KEY,business_studio:"djp.business.v2.lot1"},journalKey="djp.restore.pending.v1";
 const V=()=>({config:window.DJPBusinessEngine.validate,calculate:window.DJPBusinessEngine.calculate,assets:window.DJPAssetEngine.validate,quotes:window.DJPQuoteEngine.validateBook,finance:window.DJPFinanceEngine.validate});
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const eur=n=>new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}).format(n/100);
 const time=()=>new Date().toISOString();
 const mode=()=>window.DJP_RECIPE?"recette":"production";
 let incoming=null,safety=false,busy=false;
 const labels={settings:"Réglages généraux",finance_settings:"Taux financiers historiques",business_studio:"Business Studio (référentiel, simulations, matériel, devis, analyses)"};
 function readRaw(k){const raw=localStorage.getItem(k);if(raw===null)return null;const v=JSON.parse(raw);if(v===null)throw Error("Section locale vide ou invalide : "+k);return v}
 async function current(){return {events:await getAllRaw(),...Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,readRaw(v)]))}}
 async function exportAll(suffix=""){
  const c=await current(),payload={app:"DJ Planner",version:"2.0-dev6",format_version:2,source_mode:mode(),exported_at:time(),...c};
  // Google credentials and deletion queue are not replayed by restoration.
  const queue=localStorage.getItem("djPlannerGoogleDeleteQueueV14");if(queue!==null)payload.google_pending_deletions_archive=JSON.parse(queue);
  K.parse(payload,V(),window.DJP_RECIPE);
  downloadBlob(JSON.stringify(payload,null,2),"application/json",`DJPlanner_${mode()==="recette"?"RECETTE_":""}Backup_${time().replace(/[:.]/g,"-")}${suffix}.json`);
  return payload;
 }
 function status(msg,bad=false){$("backupStatus").textContent=msg;$("backupStatus").className=bad?"bs-error":"muted"}
 function pending(){return localStorage.getItem(journalKey)!==null}
 function setControls(){button.disabled=busy;input.disabled=busy||pending()}
 function guard(){if(busy)throw Error("Une opération de sauvegarde est déjà en cours");busy=true;setControls()}
 async function exclusive(fn){if(navigator.locks?.request)return navigator.locks.request("djp.restore.v1",{mode:"exclusive"},fn);return fn()}
 function journal(){
  const raw=localStorage.getItem(journalKey);return raw===null?null:K.validateJournal(JSON.parse(raw),V());
 }
 function applyEvents(rows){
  return new Promise((resolve,reject)=>{
   if(!db){reject(Error("Planning indisponible"));return}
   const tr=db.transaction(STORE,"readwrite"),store=tr.objectStore(STORE),req=store.getAll();let failure=null,added=0;
   tr.oncomplete=()=>resolve(added);
   tr.onabort=()=>reject(failure||tr.error||Error("Transaction planning annulée"));
   req.onsuccess=()=>{try{const map=new Map((req.result||[]).map(e=>[e.id,e]));
    for(const e of rows){const old=map.get(e.id);if(old&&!K.equal(old,e))throw Error("Conflit de fiche détecté : "+e.id);}
    for(const e of rows)if(!map.has(e.id)){store.add(e);added++}
   }catch(e){failure=e;tr.abort()}};
  });
 }
 function checkLocal(writes){for(const [k,v] of Object.entries(writes)){const old=readRaw(keys[k]);if(old!==null&&!K.equal(old,v))throw Error("Conflit local : "+labels[k]+". Aucune valeur existante ne sera remplacée.")}}
 async function complete(j){
  checkLocal(j.writes);const added=await applyEvents(j.add);checkLocal(j.writes);
  for(const [k,v] of Object.entries(j.writes))if(localStorage.getItem(keys[k])===null)localStorage.setItem(keys[k],JSON.stringify(v));
  // Read back every intended event and section before removing the recovery journal.
  const c=await current(),map=new Map(c.events.map(e=>[e.id,e]));
  for(const e of j.add)if(!K.equal(map.get(e.id),e))throw Error("Vérification finale incomplète : "+e.id);
  for(const [k,v] of Object.entries(j.writes))if(!K.equal(c[k],v))throw Error("Vérification finale incomplète : "+labels[k]);
  localStorage.removeItem(journalKey);
  return added;
 }
 function showRecovery(){
  root.innerHTML=`<div class="settings-card"><h3>Restauration à terminer</h3><p class="bs-error">Une restauration précédente n'a pas terminé toutes ses étapes. Les fiches déjà présentes restent intactes. Reprends le journal local pour vérifier et terminer l'opération. Ne modifie pas les données pendant cette récupération.</p><div class="bs-actions"><button type="button" class="primary-btn" id="bkResume">Reprendre la restauration</button><button type="button" class="secondary-btn" id="bkJournal">Exporter le journal privé</button></div><p id="backupStatus" role="status" aria-live="polite"></p></div>`;
  $("bkJournal").onclick=()=>{try{const raw=localStorage.getItem(journalKey);if(raw)downloadBlob(raw,"application/json","DJPlanner_Journal_Restauration_PRIVE.json")}catch(e){status(e.message,true)}};
  $("bkResume").onclick=async()=>{if(busy)return;try{guard();await exclusive(async()=>{const j=journal();if(!j)throw Error("Journal absent");if(j.mode!==mode())throw Error("Journal d'un environnement différent");await complete(j)});status("Restauration vérifiée. Recharge la page pour actualiser les modules.");location.reload()}catch(e){status(e.message+" Journal conservé.",true)}finally{busy=false;setControls()}};
  setControls();
 }
 async function preview(){
  const p=K.plan(incoming,await current(),false),s=K.summarize(incoming.events);
  const bc=incoming.business_studio;
  root.innerHTML=`<div class="settings-card"><h3>Contrôle avant restauration</h3><p>${s.count} fiches : ${s.bookings} prestations, ${s.unavailability} indisponibilités. Encaissements historiques enregistrés : <strong>${eur(s.receivedCents)}</strong>.</p><p>${p.add.length} fiches nouvelles · ${p.same.length} identiques · ${p.conflicts.length} conflits d'identifiant.</p><p>${bc?`${bc.simulations.length} simulations · ${bc.assets?.items?.length||0} équipements · ${bc.quotes?.quotes?.length||0} devis`:"Aucun volet Business Studio dans ce fichier."}</p><p>Sections nouvelles : ${esc(Object.keys(p.writes).map(k=>labels[k]).join(" ; ")||"aucune")}.</p>${p.sectionConflicts.length?`<p class="bs-error">Sections différentes, conservées sans écrasement : ${esc(p.sectionConflicts.map(k=>labels[k]).join(" ; "))}.</p>`:""}${p.conflicts.length?`<details><summary>Identifiants différents (${p.conflicts.length})</summary><p>${esc(p.conflicts.join(" · "))}</p></details>`:""}${p.blocked?'<p class="bs-error">Restauration complète bloquée : un élément local diffère. Pour restaurer intégralement ce fichier, utilise un environnement vide. Tu peux toutefois importer uniquement les nouvelles fiches de planning.</p>':""}<p>Le fichier original et les valeurs locales existantes ne seront pas modifiés. Les informations Google présentes dans les fiches sont conservées ; aucune synchronisation ou suppression Google n'est déclenchée ici.</p><button type="button" class="secondary-btn full" id="bkSafety">Télécharger la sauvegarde de sécurité actuelle</button><label class="qs-check"><input type="checkbox" id="bkAck" ${safety?"":"disabled"}> J'ai enregistré la sauvegarde de sécurité sur mon appareil.</label><div class="bs-actions"><button type="button" class="primary-btn" id="bkFull" disabled>Restaurer toutes les sections compatibles</button><button type="button" class="secondary-btn" id="bkPlanning" disabled>Importer uniquement les nouvelles fiches</button><button type="button" class="text-btn" id="bkCancel">Annuler</button></div><p id="backupStatus" role="status" aria-live="polite"></p></div>`;
  $("bkSafety").onclick=async()=>{if(busy)return;try{guard();await exportAll("_AVANT_RESTAURATION");safety=true;$("bkAck").disabled=false;status("Téléchargement lancé. Vérifie la présence du fichier avant de continuer.")}catch(e){status(e.message,true)}finally{busy=false;setControls()}};
  $("bkAck").onchange=()=>{$("bkFull").disabled=!safety||!$("bkAck").checked||p.blocked;$("bkPlanning").disabled=!safety||!$("bkAck").checked||!p.add.length};
  $("bkCancel").onclick=()=>{incoming=null;safety=false;root.innerHTML=""};
  $("bkFull").onclick=()=>restore(false);
  $("bkPlanning").onclick=()=>restore(true);
 }
 async function restore(planningOnly){
  if(busy||!incoming||!safety||!$("bkAck")?.checked)return;
  try{guard();await exclusive(async()=>{
   if(pending())throw Error("Termine la restauration en attente");
   const p=K.plan(incoming,await current(),planningOnly);
   if(p.blocked)throw Error("Conflit détecté. Aucun écrasement autorisé.");
   if(!p.add.length&&!Object.keys(p.writes).length){status("Rien à restaurer : aucune nouvelle donnée.");return}
   if(!confirm(planningOnly?`Importer ${p.add.length} nouvelle(s) fiche(s) seulement ? Les conflits et toutes les autres sections seront ignorés.`:`Restaurer ${p.add.length} nouvelle(s) fiche(s) et ${Object.keys(p.writes).length} section(s) absente(s) ? Aucun écrasement.`))return;
   const j={version:1,id:globalThis.crypto?.randomUUID?.()||String(Date.now()),mode:mode(),createdAt:time(),add:p.add,writes:p.writes};
   K.validateJournal(j,V());localStorage.setItem(journalKey,JSON.stringify(j));
   await complete(j);status("Restauration vérifiée. Rechargement de l'application.");location.reload();
  })}catch(e){if(pending()){showRecovery();status(e.message+" Journal conservé.",true)}else status(e.message,true)}finally{busy=false;setControls()}
 }
 $("backupRawBtn").onclick=async()=>{if(busy)return;try{guard();const raw={app:"DJ Planner — secours brut, non restaurable automatiquement",source_mode:mode(),exported_at:time(),events:await getAllRaw(),raw_sections:Object.fromEntries([...Object.values(keys),journalKey,"djPlannerGoogleDeleteQueueV14"].map(k=>[k,localStorage.getItem(k)]))};downloadBlob(JSON.stringify(raw,null,2),"application/json","DJPlanner_SECOURS_BRUT_PRIVE_"+time().replace(/[:.]/g,"-")+".json");showToast("Copie brute privée créée")}catch(e){alert(e.message)}finally{busy=false;setControls()}};
 button.onclick=async()=>{if(busy)return;try{guard();await exportAll();showToast("Sauvegarde complète créée")}catch(e){alert("Sauvegarde non créée : "+e.message)}finally{busy=false;setControls()}};
 input.onchange=async e=>{if(busy)return;try{guard();if(pending())throw Error("Restauration en attente");const f=e.target.files[0];if(!f)return;if(f.size>20*1024*1024)throw Error("Fichier trop volumineux (20 Mo maximum)");incoming=K.parse(JSON.parse(await f.text()),V(),window.DJP_RECIPE);safety=false;await preview()}catch(e){incoming=null;root.innerHTML="";alert("Fichier non restauré : "+e.message)}finally{e.target.value="";busy=false;setControls()}};
 window.DJPBackupOpen=()=>{nav("more");input.scrollIntoView({block:"center"});input.click()};
 window.DJPBackupDownload=()=>button.click();
 if(pending()){showRecovery();const wait=setInterval(()=>{if(db){clearInterval(wait);nav("more")}},100)}
})();
