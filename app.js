const DB_NAME='djPlannerDB';
const DB_VERSION=1;
const STORE='events';
const SETTINGS_KEY='djPlannerSettingsV11';
const FINANCE_SETTINGS_KEY='djPlannerFinanceV13';
const FINANCE_DEFAULTS={socialRate:21.2,taxRate:1.7,cfpRate:0.1};
let financeSeasonYear=null;
const PACKS={
  dj:['DDJ-FLX10','MacBook','Casque','Câbles XLR','Rallonges','Multiprises'],
  son:['DDJ-FLX10','MacBook','Casque','Câbles XLR','Rallonges','Multiprises','Sono','Caisson','Pieds','Micro'],
  complet:['DDJ-FLX10','MacBook','Casque','Câbles XLR','Rallonges','Multiprises','Sono','Caisson','Pieds','Micro','Éclairage','RB-DMX1']
};
const PACK_LABELS={dj:'Pack DJ',son:'DJ + Son',complet:'Pack complet'};
const FURNITURE_ITEMS=['Pupitre DJ','Structure lighting','Barnum extérieur'];
let db;
let calendarCursor=new Date();
let currentPack='';
let currentFurniture=[];
let selected={public:[],ambiances:[],styles:[],materiel_sur_place:[],materiel_a_apporter:[],preparation:[]};

const $=id=>document.getElementById(id);
const qsa=(s,root=document)=>[...root.querySelectorAll(s)];

function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=e=>{const d=e.target.result;if(!d.objectStoreNames.contains(STORE)){const s=d.createObjectStore(STORE,{keyPath:'id'});s.createIndex('date','date',{unique:false});}};req.onsuccess=e=>{db=e.target.result;resolve(db)};req.onerror=()=>reject(req.error);});}
function tx(mode='readonly'){return db.transaction(STORE,mode).objectStore(STORE)}

window.DJPCreateBookingFromQuote=function(payload,existingId=""){
 return new Promise((resolve,reject)=>{
  if(restoreLocked()){reject(Error("Restauration en attente."));return}if(!db){reject(Error("Planning pas encore disponible."));return}
  if(!payload||!payload.business_quote_id||!payload.business_quote_number||payload.statut!=="confirmee"){reject(Error("Données devis invalides."));return}
  const tr=db.transaction(STORE, "readwrite"),store=tr.objectStore(STORE),req=store.getAll();let failure=null,resultId=null;
  function abort(msg){failure=Error(msg);tr.abort()}
  tr.oncomplete=()=>resolve(resultId);
  tr.onabort=()=>reject(failure||tr.error||Error("Réservation non enregistrée"));
  tr.onerror=()=>{};
  req.onsuccess=()=>{
   try{
    const all=req.result||[],compatible=x=>{try{const a=window.DJPFinanceEngine.eventAmounts(x),p=window.DJPFinanceEngine.eventAmounts(payload);return a.ht!==null&&p.ht!==null&&a.ttc===p.ttc&&a.ht===p.ht&&a.rate===p.rate}catch{return false}},same=all.find(x=>x.id===payload.id||x.business_quote_id===payload.business_quote_id);
    if(same){if(same.business_quote_id!==payload.business_quote_id||same.date!==payload.date||same.record_type==="unavailability"||!compatible(same)){abort("Une fiche liée existe mais ses données diffèrent : vérification manuelle nécessaire.");return}resultId=same.id;return}
    if(existingId){
     const x=all.find(a=>a.id===existingId);
     if(!x||x.record_type==="unavailability"||x.statut!=="confirmee"||x.date!==payload.date||!compatible(x)||x.business_quote_id&&x.business_quote_id!==payload.business_quote_id){abort("Fiche existante non compatible. Aucun montant ni statut ne sera modifié automatiquement.");return}
     if(all.some(a=>a.date===payload.date&&isUnavailable(a))){abort("Journée indisponible : vérifie le planning.");return}
     resultId=x.id;return;
    }
    if(all.some(a=>a.date===payload.date&&(isUnavailable(a)||activeBooking(a)))){abort("Une indisponibilité ou prestation existe déjà ce jour. Associe la fiche adéquate, sans écrasement.");return}
    const ev=normalizeEvent({...payload,duree:duration(payload.heure_debut,payload.heure_fin),updated_at:new Date().toISOString(),google_sync_status:""});
    Object.assign(ev,calcFinance(ev));store.add(ev);resultId=ev.id;
   }catch(e){abort(e.message)}
  };
 });
};

function getAllRaw(){return new Promise((resolve,reject)=>{const r=tx().getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
function getRaw(id){return new Promise((resolve,reject)=>{const r=tx().get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function restoreLocked(){return localStorage.getItem('djp.restore.pending.v1')!==null}
function saveEvent(ev){if(restoreLocked())return Promise.reject(Error('Termine la restauration avant de modifier le planning.'));return new Promise((resolve,reject)=>{const r=tx('readwrite').put(ev);r.onsuccess=()=>resolve(ev);r.onerror=()=>reject(r.error)})}
function removeEvent(id){if(restoreLocked())return Promise.reject(Error('Termine la restauration avant de supprimer une fiche.'));return new Promise((resolve,reject)=>{const r=tx('readwrite').delete(id);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error)})}
function uid(){return 'ev_'+Date.now()+'_'+Math.random().toString(36).slice(2,8)}
function num(v){const n=Number(v||0);return Number.isFinite(n)?n:0}
function calcFinance(ev){const total=Math.max(0,num(ev.cachet)+num(ev.frais_deplacement));const received=Math.max(0,num(ev.acompte_recu)+num(ev.solde_recu));const reste=Math.max(0,total-received);let paiement='a_recevoir';if(total>0&&received>=total)paiement='paye';else if(received>0)paiement='partiel';return{total,reste,paiement};}
function normalizeEvent(ev={}){const oldAcompte=num(ev.acompte);const migrated={...ev};migrated.public=(Array.isArray(ev.public)?ev.public:[]).filter(v=>v!=='40+');migrated.ambiances=(Array.isArray(ev.ambiances)?ev.ambiances:[]).filter(v=>!['Évènement sportif','Pro-Corporate','Festival'].includes(v));migrated.styles=Array.isArray(ev.styles)?ev.styles:[];migrated.materiel_sur_place=Array.isArray(ev.materiel_sur_place)?ev.materiel_sur_place:[];migrated.materiel_a_apporter=Array.isArray(ev.materiel_a_apporter)?ev.materiel_a_apporter:[];migrated.preparation=Array.isArray(ev.preparation)?ev.preparation:[];migrated.materiel_pack=ev.materiel_pack||'';migrated.mobilier_pack=Array.isArray(ev.mobilier_pack)?ev.mobilier_pack.filter(x=>FURNITURE_ITEMS.includes(x)):[];migrated.frais_deplacement=num(ev.frais_deplacement);migrated.acompte_demande=ev.acompte_demande!==undefined?num(ev.acompte_demande):oldAcompte;migrated.acompte_recu=ev.acompte_recu!==undefined?num(ev.acompte_recu):oldAcompte;migrated.solde_recu=ev.solde_recu!==undefined?num(ev.solde_recu):(ev.paiement==='paye'?Math.max(0,num(ev.cachet)-oldAcompte):0);migrated.mode_reglement=ev.mode_reglement||'';migrated.date_reglement=ev.date_reglement||'';
migrated.date_acompte_recu=ev.date_acompte_recu||((num(migrated.acompte_recu)>0&&num(migrated.solde_recu)===0)?migrated.date_reglement:'');
migrated.date_solde_recu=ev.date_solde_recu||((num(migrated.solde_recu)>0)?migrated.date_reglement:'');
if(!migrated.date_acompte_recu&&num(migrated.acompte_recu)>0&&migrated.date_reglement)migrated.date_acompte_recu=migrated.date_reglement;
migrated.facture_envoyee=!!ev.facture_envoyee;migrated.jourj_material_done=Array.isArray(ev.jourj_material_done)?ev.jourj_material_done:[];migrated.jourj_preparation_done=Array.isArray(ev.jourj_preparation_done)?ev.jourj_preparation_done:[];migrated.record_type=ev.record_type||'booking';migrated.unavailability_reason=ev.unavailability_reason||'';migrated.unavailability_notes=ev.unavailability_notes||'';migrated.google_event_id=ev.google_event_id||'';migrated.google_sync_status=ev.google_sync_status||'';migrated.google_last_sync=ev.google_last_sync||'';migrated.google_sync_error=ev.google_sync_error||'';Object.assign(migrated,calcFinance(migrated));return migrated;}
async function getAllEvents(){return (await getAllRaw()).map(normalizeEvent)}
async function getEvent(id){const ev=await getRaw(id);return ev?normalizeEvent(ev):null}

function loadSettings(){try{return{djName:'ÉDOUARD KINNER',...JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}')}}catch{return{djName:'ÉDOUARD KINNER'}}}
function saveSettings(s){if(restoreLocked())throw Error('Restauration en attente');localStorage.setItem(SETTINGS_KEY,JSON.stringify(s));applySettings()}
function applySettings(){const s=loadSettings();$('djNameDisplay').textContent=(s.djName||'DJ').toUpperCase();if($('djNameInput'))$('djNameInput').value=s.djName||'';}
function loadFinanceSettings(){try{return{...FINANCE_DEFAULTS,...JSON.parse(localStorage.getItem(FINANCE_SETTINGS_KEY)||'{}')}}catch{return{...FINANCE_DEFAULTS}}}
function saveFinanceSettings(s){if(restoreLocked())throw Error('Restauration en attente');localStorage.setItem(FINANCE_SETTINGS_KEY,JSON.stringify({...loadFinanceSettings(),...s}))}
function totalFinanceRate(){const s=loadFinanceSettings();return num(s.socialRate)+num(s.taxRate)+num(s.cfpRate)}
function periodStartYearForDate(iso){const d=dateFromISO(iso),y=d.getFullYear(),m=d.getMonth()+1;return m>=5?y:y-1}
function financePeriodBounds(startYear){return{start:`${startYear}-05-01`,end:`${startYear+1}-04-30`}}
function formatShortDate(iso){if(!iso)return'—';return new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit'}).format(dateFromISO(iso))}
function monthKeyFromDate(iso){return iso?iso.slice(0,7):''}
function financeMonthSequence(startYear){const out=[];for(let i=0;i<12;i++){const d=new Date(startYear,4+i,1);out.push({key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`,label:new Intl.DateTimeFormat('fr-FR',{month:'short',year:'2-digit'}).format(d)});}return out}
function paymentEntriesForEvent(ev){
 if(!isBooking(ev))return[];
 const F=window.DJPFinanceEngine;let a;try{a=F.eventAmounts(ev)}catch{a=F.eventAmounts({...ev,vat_rate:null})}
 return F.payments(ev,a).map(p=>({eventId:ev.id,date:p.date,undated:!p.date,lieu:ev.lieu||'Prestation',nature:p.kind,amount:p.ttc/100,ht:p.ht===null?null:p.ht/100,vat:p.vat===null?null:p.vat/100,invoice:!!ev.facture_envoyee,mode:ev.mode_reglement||''}));
}
function financeCalc(entry){
 const s=loadFinanceSettings(),base=entry.ht??0;
 const social=base*num(s.socialRate)/100,tax=base*num(s.taxRate)/100,cfp=base*num(s.cfpRate)/100,charges=social+tax+cfp;
 return {...entry,social,tax,cfp,charges,after:entry.ht===null?0:base-charges};
}

function formatMoneyCompact(value){
  return new Intl.NumberFormat('fr-FR',{
    style:'currency',
    currency:'EUR',
    maximumFractionDigits:0
  }).format(value||0);
}
function renderFinanceNetChart(labels,monthlyValues,cumulativeValues){
  const canvas=$('financeNetChart');if(!canvas)return;
  const cssWidth=Math.max(300,canvas.clientWidth||canvas.parentElement?.clientWidth||320),cssHeight=260,dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(cssWidth*dpr);canvas.height=Math.round(cssHeight*dpr);
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,cssWidth,cssHeight);
  const pad={top:30,right:52,bottom:38,left:48},w=cssWidth-pad.left-pad.right,h=cssHeight-pad.top-pad.bottom;
  const monthly=monthlyValues.map(v=>Math.max(0,Number(v||0))),cumulative=cumulativeValues.map(v=>Math.max(0,Number(v||0)));
  const monthMax=Math.max(1,...monthly),cumulMax=Math.max(1,...cumulative),monthlyScaleMax=monthMax*1.22,cumulScaleMax=cumulMax*1.10;
  const axis='#2d3138',muted='#858a94',accent='#d7bf84',line='#9fb8e8';
  const slot=w/Math.max(1,labels.length),barW=Math.max(8,Math.min(22,slot*.56));
  const x=i=>pad.left+slot*i+slot/2,yM=v=>pad.top+h-(v/monthlyScaleMax)*h,yC=v=>pad.top+h-(v/cumulScaleMax)*h;

  ctx.font='10px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';ctx.textBaseline='middle';
  ctx.strokeStyle=axis;ctx.lineWidth=1;ctx.fillStyle=muted;ctx.textAlign='right';
  for(let i=0;i<=4;i++){const val=monthlyScaleMax*(1-i/4),y=pad.top+h*i/4;ctx.beginPath();ctx.moveTo(pad.left,y);ctx.lineTo(pad.left+w,y);ctx.stroke();ctx.fillText(formatMoneyCompact(val),pad.left-6,y)}
  ctx.textAlign='left';ctx.fillStyle=line;
  for(let i=0;i<=2;i++){const val=cumulScaleMax*(1-i/2),y=pad.top+h*i/2;ctx.fillText(formatMoneyCompact(val),pad.left+w+6,y)}

  monthly.forEach((v,i)=>{const cx=x(i),y=yM(v),base=pad.top+h;ctx.fillStyle='rgba(215,191,132,.72)';ctx.fillRect(cx-barW/2,y,barW,Math.max(1,base-y));if(v>0){ctx.fillStyle='#e9d39c';ctx.textAlign='center';ctx.textBaseline='bottom';ctx.font='9px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';ctx.fillText(formatMoneyCompact(v),cx,Math.max(12,y-4))}});
  ctx.beginPath();cumulative.forEach((v,i)=>{const cx=x(i),y=yC(v);if(i===0)ctx.moveTo(cx,y);else ctx.lineTo(cx,y)});ctx.strokeStyle=line;ctx.lineWidth=2.5;ctx.stroke();
  cumulative.forEach((v,i)=>{const cx=x(i),y=yC(v);ctx.beginPath();ctx.arc(cx,y,3.2,0,Math.PI*2);ctx.fillStyle=line;ctx.fill()});

  const last=[...cumulative].map((v,i)=>({v,i})).filter(o=>o.v>0).pop();
  if(last){const cx=x(last.i),y=yC(last.v);ctx.font='10px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';ctx.textAlign='right';ctx.textBaseline='bottom';ctx.fillStyle=line;ctx.fillText(`Cumul ${formatMoneyCompact(last.v)}`,Math.min(pad.left+w,cx+35),Math.max(14,y-6))}
  ctx.fillStyle=muted;ctx.textAlign='center';ctx.textBaseline='top';ctx.font='10px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';
  labels.forEach((label,i)=>ctx.fillText(label,x(i),cssHeight-25));
}
function isoToday(){const d=new Date(),off=d.getTimezoneOffset();return new Date(d.getTime()-off*60000).toISOString().slice(0,10)}
function dateFromISO(iso){return new Date(iso+'T12:00:00')}
function formatLongDate(iso){return new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(dateFromISO(iso))}
function monthName(d){return new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(d)}
function duration(start,end){if(!start||!end)return'';let[sh,sm]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number);let mins=(eh*60+em)-(sh*60+sm);if(mins<0)mins+=1440;const h=Math.floor(mins/60),m=mins%60;return`${h} h${m?` ${String(m).padStart(2,'0')}`:''}`}
function money(v){return new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(num(v))}
function escapeHTML(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
function statusLabel(s){return({demande:'Demande',option:'Option',confirmee:'Confirmée',realisee:'Réalisée',annulee:'Annulée'})[s]||s}
function paymentLabel(s){return({a_recevoir:'À recevoir',partiel:'Partiellement payé',paye:'Payé'})[s]||s}
function showToast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)}
function isUnavailable(ev){return ev?.record_type==='unavailability'}
function isBooking(ev){return !isUnavailable(ev)}
function activeBooking(ev){return isBooking(ev)&&ev.statut!=='annulee'}
function closeModal(id){$(id)?.classList.add('hidden')}
function openModal(id){$(id)?.classList.remove('hidden')}
let selectedCalendarDate='';
function scrollTop(){const m=$('mainScroller');if(m)m.scrollTo({top:0,behavior:'instant'})}

function nav(name){qsa('.view').forEach(v=>v.classList.remove('active'));const target=$('view-'+name);if(target)target.classList.add('active');qsa('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.nav===name));scrollTop();if(name==='home')renderHome();if(name==='planning')renderCalendar();if(name==='more')renderMore();if(name==='finance')renderFinance();if(name==='form'&&!$('eventId').value)resetForm();}
qsa('[data-nav]').forEach(b=>b.addEventListener('click',e=>{
  e.preventDefault();
  nav(b.dataset.nav);
}));

function clearSelections(){selected={public:[],ambiances:[],styles:[],materiel_sur_place:[],materiel_a_apporter:[],preparation:[]};currentPack='';currentFurniture=[];qsa('.chip').forEach(c=>c.classList.remove('selected'));qsa('.pack-btn').forEach(b=>b.classList.remove('selected'));updatePackHelp();updateFurnitureHelp();}
function syncChips(){if(Array.isArray(selected.public))selected.public=selected.public.filter(v=>v!=='40+');qsa('.chips[data-field]').forEach(group=>{const field=group.dataset.field;qsa('.chip',group).forEach(ch=>ch.classList.toggle('selected',(selected[field]||[]).includes(ch.dataset.value)))});qsa('.pack-btn').forEach(b=>b.classList.toggle('selected',b.dataset.pack===currentPack));qsa('[data-furniture]').forEach(b=>b.classList.toggle('selected',currentFurniture.includes(b.dataset.furniture)));updatePackHelp();updateFurnitureHelp();}
function updatePackHelp(){const el=$('packHelp');if(!el)return;el.textContent=currentPack?`${PACK_LABELS[currentPack]} actif : ce qui est fourni sur place est retiré automatiquement de la liste à apporter.`:`Mode personnalisé : la liste « À apporter » peut être cochée librement.`;}
function updateFurnitureHelp(){const el=$('furnitureHelp');if(!el)return;el.textContent=currentFurniture.length?`Pack mobilier : ${currentFurniture.join(' · ')}`:'Aucun mobilier ajouté.';}
function recalcMaterialFromPack(){const onsite=new Set(selected.materiel_sur_place);const furniture=currentFurniture.filter(x=>!onsite.has(x));const base=currentPack?PACKS[currentPack].filter(x=>!onsite.has(x)):selected.materiel_a_apporter.filter(x=>!FURNITURE_ITEMS.includes(x));selected.materiel_a_apporter=[...new Set([...base,...furniture])];syncChips();}
qsa('.chips[data-field]').forEach(group=>{group.addEventListener('click',e=>{const ch=e.target.closest('.chip');if(!ch)return;const field=group.dataset.field,value=ch.dataset.value;const arr=selected[field]||[];selected[field]=arr.includes(value)?arr.filter(v=>v!==value):[...arr,value];if(field==='materiel_sur_place'&&(currentPack||currentFurniture.length))recalcMaterialFromPack();else if(field==='materiel_a_apporter'){currentPack='';if(FURNITURE_ITEMS.includes(value)){currentFurniture=selected.materiel_a_apporter.includes(value)?[...new Set([...currentFurniture,value])]:currentFurniture.filter(v=>v!==value);}syncChips();}else syncChips();});});
qsa('.pack-btn').forEach(b=>b.addEventListener('click',()=>{currentPack=b.dataset.pack;recalcMaterialFromPack();}));
qsa('[data-furniture]').forEach(b=>b.addEventListener('click',()=>{const value=b.dataset.furniture;currentFurniture=currentFurniture.includes(value)?currentFurniture.filter(v=>v!==value):[...currentFurniture,value];recalcMaterialFromPack();}));
$('clearPack').addEventListener('click',()=>{currentPack='';syncChips();});

qsa('.preset').forEach(b=>b.addEventListener('click',()=>{const p=b.dataset.preset;if(p==='afterwork'){selected.ambiances=['Chill','Lounge','Afterwork','Premium'];selected.styles=['Deep House','Nu Disco','Disco / Funk']}if(p==='festif'){selected.ambiances=['Festif','Dansant','Premium'];selected.styles=['Disco / Funk','Dance Pop','House','Hits actuels']}if(p==='open'){selected.ambiances=['Généraliste','Festif','Dansant'];selected.styles=['Open Format',"80's","90's","2000's","2010's",'Hits actuels']}if(p==='sportif'){selected.ambiances=['Festif','Dansant','Généraliste'];selected.styles=['Open Format','Rock','Electro/House','Hits actuels']}if(p==='corporate'){selected.ambiances=['Afterwork','Premium','Généraliste'];selected.styles=['Open Format','Deep House','Nu Disco','Hits actuels']}if(p==='festival'){selected.ambiances=['Festif','Dansant','Club'];selected.styles=['Electro/House','House','Hits actuels']}syncChips();}));

function updateDuration(){$('durationPreview').textContent=duration($('heure_debut').value,$('heure_fin').value)||'—'}
$('heure_debut').addEventListener('input',updateDuration);$('heure_fin').addEventListener('input',updateDuration);
let financePreviewQuote=null;
function updateFinancePreview(){const tmp={cachet:$('cachet').value,frais_deplacement:$('frais_deplacement').value,vat_rate:$('vat_rate').value===''?null:Number($('vat_rate').value),acompte_recu:$('acompte_recu').value,solde_recu:$('solde_recu').value};if(financePreviewQuote&&num(tmp.cachet)===num(financePreviewQuote.cachet)&&num(tmp.frais_deplacement)===num(financePreviewQuote.frais_deplacement)&&tmp.vat_rate===financePreviewQuote.vat_rate){tmp.quote_ht_cents=financePreviewQuote.quote_ht_cents;tmp.quote_vat_cents=financePreviewQuote.quote_vat_cents}const f=calcFinance(tmp);$('totalPreview').textContent=money(f.total);try{const a=window.DJPFinanceEngine.eventAmounts(tmp);$('htPreview').textContent=a.ht===null?'À déterminer':money(a.ht/100);$('vatPreview').textContent=a.vat===null?'À déterminer':money(a.vat/100)}catch{$('htPreview').textContent='Taux invalide';$('vatPreview').textContent='—'}$('restePreview').textContent=money(f.reste);$('paymentPreview').textContent=paymentLabel(f.paiement);}
['cachet','frais_deplacement','acompte_recu','solde_recu','vat_rate'].forEach(id=>$(id).addEventListener('input',updateFinancePreview));

function resetForm(date=isoToday()){financePreviewQuote=null;$('eventForm').reset();$('eventId').value='';$('date').value=date;$('statut').value='confirmee';['cachet','frais_deplacement','vat_rate','acompte_demande','acompte_recu','date_acompte_recu','solde_recu','date_solde_recu','date_reglement'].forEach(id=>{if($(id))$(id).value=''});$('mode_reglement').value='';$('facture_envoyee').checked=false;$('formMode').textContent='NOUVELLE PRESTATION';$('formTitle').textContent='Créer';$('deleteEvent').classList.add('hidden');clearSelections();updateDuration();updateFinancePreview();}
$('cancelEdit').addEventListener('click',()=>nav('planning'));
function setField(id,value){if($(id))$(id).value=value??''}
function fillForm(ev){financePreviewQuote=ev.business_quote_id?ev:null;const fields=['date','lieu','adresse','contact','telephone','email','heure_arrivee','heure_debut','heure_fin','nombre_personnes','preconisations','styles_a_eviter','cachet','frais_deplacement','vat_rate','acompte_demande','acompte_recu','date_acompte_recu','solde_recu','date_solde_recu','mode_reglement','date_reglement','notes','statut'];fields.forEach(f=>setField(f,ev[f]));$('facture_envoyee').checked=!!ev.facture_envoyee;Object.keys(selected).forEach(k=>selected[k]=Array.isArray(ev[k])?[...ev[k]]:[]);currentPack=ev.materiel_pack||'';currentFurniture=Array.isArray(ev.mobilier_pack)?[...ev.mobilier_pack]:[];syncChips();updateDuration();updateFinancePreview();}
async function editEvent(id){const ev=await getEvent(id);if(!ev)return;resetForm(ev.date);$('eventId').value=ev.id;fillForm(ev);$('formMode').textContent='MODIFIER LA PRESTATION';$('formTitle').textContent=ev.lieu||'Prestation';$('deleteEvent').classList.remove('hidden');nav('form');}
async function duplicateEvent(id){const ev=await getEvent(id);if(!ev)return;resetForm('');nav('form');fillForm(ev);$('eventId').value='';financePreviewQuote=null;$('date').value='';$('statut').value='option';$('acompte_recu').value='';$('date_acompte_recu').value='';$('solde_recu').value='';$('date_solde_recu').value='';$('date_reglement').value='';$('facture_envoyee').checked=false;updateFinancePreview();$('formMode').textContent='DUPLIQUER LA PRESTATION';$('formTitle').textContent=ev.lieu||'Prestation';$('deleteEvent').classList.add('hidden');setTimeout(()=>$('date').focus(),150);showToast('Copie prête : choisis la nouvelle date');}

$('eventForm').addEventListener('submit',async e=>{e.preventDefault();const acompteRecu=num($('acompte_recu').value),soldeRecu=num($('solde_recu').value);if(acompteRecu>0&&!$('date_acompte_recu').value){alert("Indique la date d'encaissement de l'acompte pour l'intégrer correctement à la trésorerie.");$('date_acompte_recu').focus();return;}if(soldeRecu>0&&!$('date_solde_recu').value){alert("Indique la date d'encaissement du solde pour l'intégrer correctement à la trésorerie.");$('date_solde_recu').focus();return;}const id=$('eventId').value||uid(),date=$('date').value;const all=await getAllEvents();const blocked=all.find(x=>x.date===date&&x.id!==id&&isUnavailable(x));if(blocked){alert(`Cette journée est verrouillée comme indisponible${blocked.unavailability_reason?` (${blocked.unavailability_reason})`:''}. Déverrouille-la d'abord depuis le Planning.`);return;}const conflict=all.find(x=>x.date===date&&x.id!==id&&activeBooking(x));if(conflict&&!confirm(`Une prestation existe déjà ce jour : ${conflict.lieu}. Ajouter quand même ?`))return;const ev={id,date,record_type:'booking',lieu:$('lieu').value.trim(),adresse:$('adresse').value.trim(),contact:$('contact').value.trim(),telephone:$('telephone').value.trim(),email:$('email').value.trim(),heure_arrivee:$('heure_arrivee').value,heure_debut:$('heure_debut').value,heure_fin:$('heure_fin').value,duree:duration($('heure_debut').value,$('heure_fin').value),public:selected.public,nombre_personnes:num($('nombre_personnes').value),ambiances:selected.ambiances,styles:selected.styles,preconisations:$('preconisations').value.trim(),styles_a_eviter:$('styles_a_eviter').value.trim(),materiel_pack:currentPack,mobilier_pack:[...currentFurniture],materiel_sur_place:selected.materiel_sur_place,materiel_a_apporter:selected.materiel_a_apporter,preparation:selected.preparation,notes:$('notes').value.trim(),statut:$('statut').value,cachet:num($('cachet').value),frais_deplacement:num($('frais_deplacement').value),vat_rate:$('vat_rate').value===''?null:Number($('vat_rate').value),acompte_demande:num($('acompte_demande').value),acompte_recu:acompteRecu,date_acompte_recu:$('date_acompte_recu').value,
solde_recu:soldeRecu,date_solde_recu:$('date_solde_recu').value,
mode_reglement:$('mode_reglement').value,
date_reglement:$('date_solde_recu').value||$('date_acompte_recu').value||$('date_reglement').value,
facture_envoyee:$('facture_envoyee').checked,jourj_material_done:[],jourj_preparation_done:[],updated_at:new Date().toISOString()};const previous=$('eventId').value?await getEvent(id):null;if(previous){ev.jourj_material_done=previous.jourj_material_done||[];ev.jourj_preparation_done=previous.jourj_preparation_done||[];if(previous.business_quote_id){const changed=ev.cachet!==num(previous.cachet)||ev.frais_deplacement!==num(previous.frais_deplacement)||ev.vat_rate!==(previous.vat_rate??null);if(changed){alert('Les montants et la TVA de cette réservation issue d’un devis sont figés. Une correction contractuelle doit être traitée séparément.');return}ev.business_quote_id=previous.business_quote_id;ev.business_quote_number=previous.business_quote_number;ev.quote_ht_cents=previous.quote_ht_cents;ev.quote_vat_cents=previous.quote_vat_cents;}}try{window.DJPFinanceEngine.eventAmounts(ev)}catch(err){alert(err.message);return}Object.assign(ev,calcFinance(ev));const prepared=window.DJGoogleSync?DJGoogleSync.prepareForLocalSave(ev,previous):ev;await saveEvent(prepared);const synced=await syncSavedRecordIfPossible(prepared);showToast(window.DJGoogleSync?.isConnected()&&synced.google_sync_status==='synced'?'Prestation enregistrée · Google synchronisé':'Prestation enregistrée');resetForm();await showDetail(id);});
$('deleteEvent').addEventListener('click',async()=>{const id=$('eventId').value;if(!id)return;if(confirm('Supprimer définitivement cette prestation ?')){const ev=await getEvent(id);await queueRemoteDeleteForLocalRemoval(ev);await removeEvent(id);resetForm();showToast(ev?.google_event_id?'Prestation supprimée · suppression Google programmée':'Prestation supprimée');nav('planning')}});

function eventCard(ev){const d=dateFromISO(ev.date),day=new Intl.DateTimeFormat('fr-FR',{day:'2-digit'}).format(d),mon=new Intl.DateTimeFormat('fr-FR',{month:'short'}).format(d);return`<button class="event-card" data-open="${ev.id}"><div class="event-date"><strong>${day}</strong>${mon}</div><div><div class="event-title">${escapeHTML(ev.lieu)}</div><div class="event-meta">${escapeHTML(ev.heure_debut||'—')} → ${escapeHTML(ev.heure_fin||'—')} · ${escapeHTML((ev.ambiances||[]).slice(0,2).join(' · ')||'Sans ambiance')}</div></div><i class="status ${ev.statut}"></i></button>`}
document.addEventListener('click',e=>{const open=e.target.closest('[data-open]');if(open)showDetail(open.dataset.open)});

async function renderHome(){const all=(await getAllEvents()).sort((a,b)=>a.date.localeCompare(b.date)||(a.heure_debut||'').localeCompare(b.heure_debut||'')),today=isoToday(),future=all.filter(e=>isBooking(e)&&e.date>=today&&!['annulee','realisee'].includes(e.statut)),next=future[0];if(!next){$('nextEventCard').className='hero-card empty';$('nextEventCard').innerHTML='<div><strong>Aucune prestation à venir</strong><p>Ajoute ton prochain DJ set depuis le bouton +.</p></div>'}else{$('nextEventCard').className='hero-card';$('nextEventCard').innerHTML=`<div class="hero-date">${escapeHTML(formatLongDate(next.date))}</div><div class="hero-title">${escapeHTML(next.lieu)}</div><div class="hero-time">${escapeHTML(next.heure_debut||'—')} → ${escapeHTML(next.heure_fin||'—')} ${next.duree?`· ${escapeHTML(next.duree)}`:''}</div><div class="pills">${(next.ambiances||[]).slice(0,4).map(x=>`<span class="pill">${escapeHTML(x)}</span>`).join('')}</div><div class="pills">${(next.styles||[]).slice(0,4).map(x=>`<span class="pill">${escapeHTML(x)}</span>`).join('')}</div><div class="hero-actions"><button class="secondary-btn" data-open="${next.id}">Brief complet</button><button class="primary-btn" data-dayj="${next.id}">Mode Jour J</button></div>`} $('upcomingList').innerHTML=future.slice(1,6).map(eventCard).join('')||'<p class="muted">Pas d’autre prestation programmée.</p>';qsa('[data-dayj]').forEach(b=>b.addEventListener('click',()=>showDayJ(b.dataset.dayj)));}

async function renderCalendar(){
  $('calendarTitle').textContent=monthName(calendarCursor);
  const year=calendarCursor.getFullYear(),month=calendarCursor.getMonth(),first=new Date(year,month,1),last=new Date(year,month+1,0),offset=(first.getDay()+6)%7,all=await getAllEvents();
  let html='';
  for(let i=0;i<offset;i++)html+='<div class="calendar-day blank"></div>';
  for(let day=1;day<=last.getDate();day++){
    const d=new Date(year,month,day),iso=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const records=all.filter(e=>e.date===iso);
    const active=records.find(activeBooking);
    const unavailable=records.find(isUnavailable);
    const booking=active||(!unavailable?records.find(e=>isBooking(e)):null);
    const ev=booking||unavailable;
    const unavailableShown=!active&&!!unavailable;
    html+=`<button class="calendar-day ${iso===isoToday()?'today':''} ${unavailableShown?'unavailable':''}" data-date="${iso}" ${booking?`data-open="${booking.id}"`:unavailableShown?`data-block="${unavailable.id}"`:''}>
      <span class="num">${day}</span>
      ${booking?`<i class="mini-dot status ${booking.statut}"></i><div class="cal-event">${escapeHTML(booking.lieu)}</div>`:''}
      ${unavailableShown?`<span class="lock-mark">🔒</span><div class="cal-event">Indisponible${unavailable.unavailability_reason?`<br>${escapeHTML(unavailable.unavailability_reason)}`:''}</div>`:''}
    </button>`;
  }
  $('calendarGrid').innerHTML=html;
  qsa('.calendar-day[data-date]').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.open)return;
    if(b.dataset.block){openUnavailability(b.dataset.block);return;}
    openDayActions(b.dataset.date);
  }));
}

function openDayActions(date){
  selectedCalendarDate=date;
  $('dayActionDate').textContent=formatLongDate(date);
  openModal('dayActionModal');
}
$('dayActionCancel').addEventListener('click',()=>closeModal('dayActionModal'));
$('dayAddBooking').addEventListener('click',()=>{
  const date=selectedCalendarDate;
  closeModal('dayActionModal');
  nav('form');
  resetForm(date);
});
$('dayBlock').addEventListener('click',()=>{
  const date=selectedCalendarDate;
  closeModal('dayActionModal');
  prepareUnavailability(date);
});
$('dayActionModal').addEventListener('click',e=>{if(e.target===$('dayActionModal'))closeModal('dayActionModal')});

function prepareUnavailability(date){
  $('unavailabilityId').value='';
  $('unavailabilityDate').value=date;
  $('unavailabilityDateLabel').textContent=formatLongDate(date);
  $('unavailabilityReason').value='Personnel';
  $('unavailabilityNotes').value='';
  $('unavailabilityTitle').textContent='Verrouiller la journée';
  $('saveUnavailability').textContent='🔒 Verrouiller cette journée';
  $('removeUnavailability').classList.add('hidden');
  openModal('unavailabilityModal');
}
async function openUnavailability(id){
  const ev=await getEvent(id);if(!ev||!isUnavailable(ev))return;
  $('unavailabilityId').value=ev.id;
  $('unavailabilityDate').value=ev.date;
  $('unavailabilityDateLabel').textContent=formatLongDate(ev.date);
  $('unavailabilityReason').value=ev.unavailability_reason||'Personnel';
  $('unavailabilityNotes').value=ev.unavailability_notes||'';
  $('unavailabilityTitle').textContent='Journée indisponible';
  $('saveUnavailability').textContent='Enregistrer les modifications';
  $('removeUnavailability').classList.remove('hidden');
  openModal('unavailabilityModal');
}
$('unavailabilityCancel').addEventListener('click',()=>closeModal('unavailabilityModal'));
$('unavailabilityModal').addEventListener('click',e=>{if(e.target===$('unavailabilityModal'))closeModal('unavailabilityModal')});
$('saveUnavailability').addEventListener('click',async()=>{
  const date=$('unavailabilityDate').value,id=$('unavailabilityId').value||('blk_'+Date.now()+'_'+Math.random().toString(36).slice(2,8));
  const all=await getAllEvents();
  const booking=all.find(x=>x.date===date&&activeBooking(x));
  if(booking){alert(`Impossible de verrouiller cette journée : une prestation active existe déjà (${booking.lieu}).`);return;}
  const ev={
    id,date,record_type:'unavailability',statut:'indisponible',lieu:'Indisponible',
    unavailability_reason:$('unavailabilityReason').value,
    unavailability_notes:$('unavailabilityNotes').value.trim(),
    updated_at:new Date().toISOString()
  };
  const previous=$('unavailabilityId').value?await getEvent(id):null;
  const prepared=window.DJGoogleSync?DJGoogleSync.prepareForLocalSave(ev,previous):ev;
  await saveEvent(prepared);
  const synced=await syncSavedRecordIfPossible(prepared);
  closeModal('unavailabilityModal');
  showToast(window.DJGoogleSync?.isConnected()&&synced.google_sync_status==='synced'?'Journée verrouillée · Google synchronisé':'Journée verrouillée');
  renderCalendar();
});
$('removeUnavailability').addEventListener('click',async()=>{
  const id=$('unavailabilityId').value;if(!id)return;
  if(confirm('Déverrouiller cette journée ?')){
    const ev=await getEvent(id);
    await queueRemoteDeleteForLocalRemoval(ev);
    await removeEvent(id);
    closeModal('unavailabilityModal');
    showToast(ev?.google_event_id?'Journée déverrouillée · suppression Google programmée':'Journée déverrouillée');
    renderCalendar();
  }
});
$('prevMonth').addEventListener('click',()=>{calendarCursor=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()-1,1);renderCalendar()});$('nextMonth').addEventListener('click',()=>{calendarCursor=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()+1,1);renderCalendar()});$('todayBtn').addEventListener('click',()=>{calendarCursor=new Date();nav('planning')});

function mapsUrl(address){return address?`https://maps.apple.com/?q=${encodeURIComponent(address)}`:'#'}
function telUrl(phone){return phone?`tel:${String(phone).replace(/[^+\d]/g,'')}`:'#'}
function emailUrl(email){const value=String(email||'').trim();return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value)?'mailto:'+encodeURIComponent(value).replace(/%40/g,'@'):''}
async function showDetail(id){const ev=await getEvent(id);if(!ev)return;const tags=arr=>arr?.length?arr.map(x=>`<span class="pill">${escapeHTML(x)}</span>`).join(''):'<span class="muted">—</span>';$('detailContent').innerHTML=`<div class="detail-hero"><div class="hero-date">${escapeHTML(formatLongDate(ev.date))}</div><div class="detail-title">${escapeHTML(ev.lieu)}</div><div class="hero-time">${escapeHTML(ev.heure_debut||'—')} → ${escapeHTML(ev.heure_fin||'—')} ${ev.duree?`· ${escapeHTML(ev.duree)}`:''}</div><div class="pills"><span class="pill">${escapeHTML(statusLabel(ev.statut))}</span>${tags(ev.ambiances)}</div><div class="quick-actions"><a class="quick-link ${ev.adresse?'':'disabled'}" href="${mapsUrl(ev.adresse)}" target="_blank" rel="noopener">⌖ Plans</a><a class="quick-link ${ev.telephone?'':'disabled'}" href="${telUrl(ev.telephone)}">☎ Appeler</a>${emailUrl(ev.email)?`<a class="quick-link" href="${emailUrl(ev.email)}">✉ E-mail</a>`:""}</div><div class="detail-actions"><button class="secondary-btn" id="editDetail">Modifier</button><button class="secondary-btn" id="duplicateDetail">Dupliquer</button><button class="primary-btn" id="dayJDetail">Mode Jour J</button><button class="secondary-btn" id="icsDetail">Calendrier</button></div></div><div class="detail-grid"><div class="detail-block"><h3>Lieu & contact</h3><p>${escapeHTML(ev.adresse||'Adresse non renseignée')}</p><p>${escapeHTML(ev.contact||'Contact non renseigné')} ${ev.telephone?`· ${escapeHTML(ev.telephone)}`:''}</p>${ev.email?`<p>E-mail : ${escapeHTML(ev.email)}</p>`:''}<p>Arrivée : <strong>${escapeHTML(ev.heure_arrivee||'—')}</strong></p></div><div class="detail-block"><h3>Public</h3><div class="pills">${tags(ev.public)}</div><p>${ev.nombre_personnes?`${ev.nombre_personnes} personnes prévues`:'Nombre non renseigné'}</p></div><div class="detail-block"><h3>Musique</h3><div class="pills">${tags(ev.styles)}</div><p><strong>Préconisations :</strong> ${escapeHTML(ev.preconisations||'—')}</p><p><strong>À éviter :</strong> ${escapeHTML(ev.styles_a_eviter||'—')}</p></div><div class="detail-block"><h3>Matériel à apporter</h3><div class="pills">${tags(ev.materiel_a_apporter)}</div><p><strong>Sur place :</strong> ${(ev.materiel_sur_place||[]).map(escapeHTML).join(', ')||'—'}</p>${ev.materiel_pack?`<p><strong>Pack :</strong> ${escapeHTML(PACK_LABELS[ev.materiel_pack]||ev.materiel_pack)}</p>`:''}${ev.mobilier_pack?.length?`<p><strong>Pack mobilier :</strong> ${ev.mobilier_pack.map(escapeHTML).join(', ')}</p>`:''}</div><div class="detail-block"><h3>Préparation</h3><div class="pills">${tags(ev.preparation)}</div></div><div class="detail-block"><h3>Financier</h3><p>Prestation : <strong>${money(ev.cachet)}</strong>${ev.frais_deplacement?` · déplacement ${money(ev.frais_deplacement)}`:''}</p><p>Total : <strong>${money(ev.total)}</strong></p><p>Acompte demandé : ${money(ev.acompte_demande)} · reçu : ${money(ev.acompte_recu)}${ev.date_acompte_recu?` le ${formatShortDate(ev.date_acompte_recu)}`:''}</p><p>Solde reçu : ${money(ev.solde_recu)}${ev.date_solde_recu?` le ${formatShortDate(ev.date_solde_recu)}`:''}</p><p>Reste : <strong>${money(ev.reste)}</strong></p><p>Paiement : ${escapeHTML(paymentLabel(ev.paiement))}${ev.mode_reglement?` · ${escapeHTML(ev.mode_reglement)}`:''}</p><p>Facture : ${ev.facture_envoyee?'envoyée':'non envoyée'}</p></div><div class="detail-block"><h3>Notes</h3><p>${escapeHTML(ev.notes||'—').replace(/\n/g,'<br>')}</p></div></div>`;$('editDetail').addEventListener('click',()=>editEvent(id));$('duplicateDetail').addEventListener('click',()=>duplicateEvent(id));$('dayJDetail').addEventListener('click',()=>showDayJ(id));$('icsDetail').addEventListener('click',()=>downloadICS(ev));qsa('.bottom-nav button').forEach(b=>b.classList.remove('active'));qsa('.view').forEach(v=>v.classList.remove('active'));$('view-detail').classList.add('active');scrollTop();}

async function showDayJ(id){const ev=await getEvent(id);if(!ev)return;const checks=(items,done,kind)=>items?.length?items.map(x=>`<button class="check-item ${done.includes(x)?'done':''}" data-check-kind="${kind}" data-check-value="${encodeURIComponent(x)}">${escapeHTML(x)}</button>`).join(''):'<p class="muted">Aucun élément.</p>';$('dayJContent').innerHTML=`<div class="dayj-head"><div class="hero-date">MODE JOUR J · ${escapeHTML(formatLongDate(ev.date))}</div><div class="detail-title">${escapeHTML(ev.lieu)}</div><div class="quick-actions"><a class="quick-link ${ev.adresse?'':'disabled'}" href="${mapsUrl(ev.adresse)}" target="_blank" rel="noopener">⌖ Ouvrir dans Plans</a><a class="quick-link ${ev.telephone?'':'disabled'}" href="${telUrl(ev.telephone)}">☎ Appeler</a>${emailUrl(ev.email)?`<a class="quick-link" href="${emailUrl(ev.email)}">✉ E-mail</a>`:""}</div></div><div class="dayj-time-grid"><div class="dayj-time"><span>Arrivée</span><strong>${escapeHTML(ev.heure_arrivee||'—')}</strong></div><div class="dayj-time"><span>Set</span><strong>${escapeHTML(ev.heure_debut||'—')} → ${escapeHTML(ev.heure_fin||'—')}</strong></div></div><div class="detail-grid" style="margin-top:12px"><div class="detail-block"><h3>Public</h3><p>${escapeHTML((ev.public||[]).join(' · ')||'—')}${ev.nombre_personnes?` · ${ev.nombre_personnes} personnes`:''}</p></div><div class="detail-block"><h3>Direction musicale</h3><p><strong>${escapeHTML((ev.styles||[]).join(' · ')||'—')}</strong></p><p class="dayj-note">${escapeHTML(ev.preconisations||'Aucune préconisation')}</p>${ev.styles_a_eviter?`<p><strong>À éviter :</strong> ${escapeHTML(ev.styles_a_eviter)}</p>`:''}</div><div class="detail-block"><h3>Matériel à charger</h3><div class="checklist">${checks(ev.materiel_a_apporter,ev.jourj_material_done,'material')}</div></div><div class="detail-block"><h3>Préparation</h3><div class="checklist">${checks(ev.preparation,ev.jourj_preparation_done,'prep')}</div></div><div class="detail-block"><h3>Notes</h3><p class="dayj-note">${escapeHTML(ev.notes||'—')}</p></div><button class="secondary-btn full" id="backToDetail">← Retour au brief complet</button></div>`;qsa('[data-check-kind]').forEach(b=>b.addEventListener('click',async()=>{const value=decodeURIComponent(b.dataset.checkValue),kind=b.dataset.checkKind,fresh=await getEvent(id),key=kind==='material'?'jourj_material_done':'jourj_preparation_done',arr=fresh[key]||[];fresh[key]=arr.includes(value)?arr.filter(x=>x!==value):[...arr,value];await saveEvent(fresh);b.classList.toggle('done',fresh[key].includes(value));}));$('backToDetail').addEventListener('click',()=>showDetail(id));qsa('.bottom-nav button').forEach(b=>b.classList.remove('active'));qsa('.view').forEach(v=>v.classList.remove('active'));$('view-dayj').classList.add('active');scrollTop();}


async function renderFinance(){
  if(financeSeasonYear===null)financeSeasonYear=periodStartYearForDate(isoToday());
  const s=loadFinanceSettings(),bounds=financePeriodBounds(financeSeasonYear);
  $('financePeriodTitle').textContent=`01/05/${financeSeasonYear} → 30/04/${financeSeasonYear+1}`;
  $('socialRateInput').value=s.socialRate;
  $('taxRateInput').value=s.taxRate;
  $('cfpRateInput').value=s.cfpRate;
  $('financeTotalRate').textContent=`${totalFinanceRate().toFixed(2).replace('.',',')} %`;

  const all=await getAllEvents();
  const allPayments=all.flatMap(paymentEntriesForEvent).map(financeCalc);
  const undated=allPayments.filter(x=>!x.date);
  const entries=allPayments.filter(x=>x.date&&x.date>=bounds.start&&x.date<=bounds.end).sort((a,b)=>a.date.localeCompare(b.date));
  const total=entries.reduce((a,x)=>a+x.amount,0);
  const invoiced=entries.filter(x=>x.invoice).reduce((a,x)=>a+x.amount,0);
  const nonInvoiced=total-invoiced,unknown=entries.filter(x=>x.ht===null).reduce((a,x)=>a+x.amount,0),vat=entries.reduce((a,x)=>a+(x.vat??0),0),ht=entries.reduce((a,x)=>a+(x.ht??0),0);
  const charges=entries.reduce((a,x)=>a+x.charges,0);
  const after=entries.reduce((a,x)=>a+x.after,0);

  $('financeKpis').innerHTML=`
    <div class="finance-kpi"><span>Total encaissé</span><strong>${money(total)}</strong><em>Acompte + solde</em></div>
    <div class="finance-kpi"><span>Encaissé facturé</span><strong>${money(invoiced)}</strong><em>Indicateur documentaire</em></div>
    <div class="finance-kpi"><span>Encaissé non facturé</span><strong>${money(nonInvoiced)}</strong><em>Inclus dans les provisions si TVA connue</em></div>
    <div class="finance-kpi"><span>Charges provisionnées</span><strong>${money(charges)}</strong><em>${totalFinanceRate().toFixed(2).replace('.',',')} % sur le HT encaissé connu</em></div>
    <div class="finance-kpi"><span>HT encaissé connu</span><strong>${money(ht)}</strong></div><div class="finance-kpi"><span>TVA brute estimée</span><strong>${money(vat)}</strong></div><div class="finance-kpi"><span>TTC sans taux renseigné</span><strong>${money(unknown)}</strong><em>Exclu des provisions</em></div><div class="finance-kpi wide"><span>Après TVA et provisions · part connue</span><strong>${money(after)}</strong><em>Hors charges d’exploitation</em></div>`;
  const undatedTotal=undated.reduce((a,x)=>a+x.amount,0);
  $('financeUndatedNotice').classList.toggle('hidden',undated.length===0);
  $('financeUndatedText').textContent=undated.length?`${undated.length} encaissement(s), soit ${money(undatedTotal)}, n'ont pas de date d'encaissement précise.`:'';


  const social=entries.reduce((a,x)=>a+x.social,0),tax=entries.reduce((a,x)=>a+x.tax,0),cfp=entries.reduce((a,x)=>a+x.cfp,0);
  $('financeChargesBreakdown').innerHTML=`
    <div class="charge-card"><span>Cotisations sociales<br>${num(s.socialRate).toFixed(2).replace('.',',')} %</span><strong>${money(social)}</strong></div>
    <div class="charge-card"><span>Versement libératoire IR<br>${num(s.taxRate).toFixed(2).replace('.',',')} %</span><strong>${money(tax)}</strong></div>
    <div class="charge-card"><span>CFP<br>${num(s.cfpRate).toFixed(2).replace('.',',')} %</span><strong>${money(cfp)}</strong></div>`;

  const months=financeMonthSequence(financeSeasonYear);
  const monthlyRows=months.map(m=>{
    const xs=entries.filter(x=>monthKeyFromDate(x.date)===m.key);
    const mt=xs.reduce((a,x)=>a+x.amount,0),mi=xs.filter(x=>x.invoice).reduce((a,x)=>a+x.amount,0),mc=xs.reduce((a,x)=>a+x.charges,0),ma=xs.reduce((a,x)=>a+x.after,0);
    return {...m,total:mt,invoiced:mi,charges:mc,after:ma};
  });
  let runningNet=0;
  const cumulativeRows=monthlyRows.map(x=>{runningNet+=x.after;return runningNet});
  renderFinanceNetChart(monthlyRows.map(x=>x.label.split(' ')[0]),monthlyRows.map(x=>x.after),cumulativeRows);
  $('financeMonthlyBody').innerHTML=monthlyRows.map(m=>`<tr><td>${escapeHTML(m.label)}</td><td>${money(m.total)}</td><td>${money(m.invoiced)}</td><td>${money(m.charges)}</td><td>${money(m.after)}</td></tr>`).join('');

  $('financeDetailBody').innerHTML=entries.length?entries.map(x=>`<tr>
    <td>${formatShortDate(x.date)}</td>
    <td>${escapeHTML(x.lieu)}</td>
    <td>${escapeHTML(x.nature)}</td>
    <td>${money(x.amount)}</td>
    <td class="${x.invoice?'invoice-yes':'invoice-no'}">${x.invoice?'Oui':'Non'}</td>
    <td>${x.ht===null?'À déterminer':money(x.charges)}</td>
    <td>${x.ht===null?'À déterminer':money(x.after)}</td>
  </tr>`).join(''):`<tr><td colspan="7" class="finance-empty">Aucun encaissement sur cette période.</td></tr>`;

  window.__financeEntries=entries;
}

if($('openFinanceBtn')&&!$('openFinanceBtn').dataset.nav){
  $('openFinanceBtn').addEventListener('click',()=>nav('finance'));
}
$('backFromFinance').addEventListener('click',()=>nav('more'));
$('financePrevYear').addEventListener('click',()=>{financeSeasonYear=(financeSeasonYear??periodStartYearForDate(isoToday()))-1;renderFinance()});
$('financeNextYear').addEventListener('click',()=>{financeSeasonYear=(financeSeasonYear??periodStartYearForDate(isoToday()))+1;renderFinance()});
$('saveFinanceRatesBtn').addEventListener('click',()=>{
  saveFinanceSettings({
    socialRate:num($('socialRateInput').value),
    taxRate:num($('taxRateInput').value),
    cfpRate:num($('cfpRateInput').value)
  });
  showToast('Taux enregistrés');
  renderFinance();
});
$('financeCsvBtn').addEventListener('click',()=>{
  const rows=window.__financeEntries||[];
  const header=['Date','Prestation','Nature','Encaisse_TTC','Facture_envoyee','Encaisse_HT','TVA_brute','Cotisations_sociales','Versement_liberatoire','CFP','Charges_total','Apres_provisions'];
  const esc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const csv='\ufeff'+[header.join(';'),...rows.map(x=>[
    x.date,x.lieu,x.nature,x.amount.toFixed(2),x.invoice?'Oui':'Non',x.ht===null?'':x.ht.toFixed(2),x.vat===null?'':x.vat.toFixed(2),
    ...[x.social,x.tax,x.cfp,x.charges,x.after].map(v=>x.ht===null?'':v.toFixed(2))
  ].map(esc).join(';'))].join('\n');
  downloadBlob(csv,'text/csv;charset=utf-8',`DJPlanner_Finances_${financeSeasonYear}-${financeSeasonYear+1}.csv`);
});

window.addEventListener('resize',()=>{
  if($('view-finance')?.classList.contains('active')) renderFinance();
});


async function refreshGoogleSyncUI(){
  if(!$('googleSyncBadge'))return;
  const all=await getAllEvents();
  const sync=window.DJGoogleSync;
  if(!sync){
    $('googleSyncBadge').textContent='Indisponible';
    $('googleSyncBadge').className='sync-badge error';
    $('googleSyncInfo').textContent='Module Google non chargé.';
    return;
  }
  const pending=sync.pendingCount(all);
  const connected=sync.isConnected();
  const was=sync.wasAuthorized();
  $('googleConnectBtn').textContent=connected?'Google connecté':(was?'Reconnecter Google':'Connecter Google');
  $('googleSyncNowBtn').disabled=!connected;
  if(connected){
    $('googleSyncBadge').textContent=pending?`${pending} en attente`:'Synchronisé';
    $('googleSyncBadge').className='sync-badge '+(pending?'pending':'connected');
    $('googleSyncInfo').textContent=pending
      ?`${pending} élément(s) attendent une synchronisation Google.`
      :'Connexion active. Les nouvelles modifications seront envoyées automatiquement.';
  }else{
    $('googleSyncBadge').textContent=was?'À reconnecter':'Non connecté';
    $('googleSyncBadge').className='sync-badge '+(pending?'pending':'');
    $('googleSyncInfo').textContent=pending
      ?`${pending} élément(s) attendent Google. Reconnecte le compte pour les envoyer.`
      :'Aucune connexion Google active. La première connexion déclenchera la synchronisation des prestations futures.';
  }
}

async function syncSavedRecordIfPossible(ev){if(restoreLocked())throw Error('Restauration en attente');
  const sync=window.DJGoogleSync;
  if(!sync || !sync.isConnected())return ev;
  try{
    return await sync.syncRecord(ev,saveEvent);
  }catch(err){
    if(err.code==='AUTH_REQUIRED')showToast('Enregistré · Google à reconnecter');
    else showToast('Enregistré · synchro Google en attente');
    return ev;
  }
}

async function queueRemoteDeleteForLocalRemoval(ev){if(restoreLocked())throw Error('Restauration en attente');
  const sync=window.DJGoogleSync;
  if(!sync || !ev?.google_event_id)return;
  sync.queueDelete(ev.google_event_id);
  if(sync.isConnected()){
    try{await sync.flushDeleteQueue()}catch{}
  }
}

async function renderMore(){applySettings();await refreshGoogleSyncUI();const all=(await getAllEvents()).sort((a,b)=>b.date.localeCompare(a.date)),past=all.filter(e=>isBooking(e)&&(e.date<isoToday()||e.statut==='realisee'));$('archiveList').innerHTML=past.map(eventCard).join('')||'<p class="muted">Aucune prestation archivée.</p>';}
$('saveSettingsBtn').addEventListener('click',()=>{const name=$('djNameInput').value.trim()||'DJ';saveSettings({djName:name});showToast('Nom enregistré')});

$('googleConnectBtn').addEventListener('click',async()=>{
  if(restoreLocked()){alert('Termine la restauration avant de connecter Google.');return}
  const sync=window.DJGoogleSync;
  if(!sync){alert('Le module Google Calendar n’est pas disponible. Recharge l’application.');return;}
  $('googleConnectBtn').disabled=true;
  try{
    await sync.connect();
    showToast('Google Calendar connecté');
    const result=await sync.syncAll(await getAllEvents(),saveEvent);
    const pieces=[];
    if(result.synced)pieces.push(`${result.synced} synchronisé(s)`);
    if(result.deleted)pieces.push(`${result.deleted} suppression(s)`);
    if(result.needsData)pieces.push(`${result.needsData} à compléter`);
    if(result.errors)pieces.push(`${result.errors} erreur(s)`);
    if(pieces.length)showToast(pieces.join(' · '));
  }catch(err){
    alert(err.message||'Connexion Google impossible.');
  }finally{
    $('googleConnectBtn').disabled=false;
    await refreshGoogleSyncUI();
  }
});

$('googleSyncNowBtn').addEventListener('click',async()=>{
  if(restoreLocked()){alert('Termine la restauration avant de synchroniser Google.');return}
  const sync=window.DJGoogleSync;
  if(!sync?.isConnected()){alert('Reconnecte Google Calendar avant de synchroniser.');return;}
  $('googleSyncNowBtn').disabled=true;
  try{
    const result=await sync.syncAll(await getAllEvents(),saveEvent);
    const pieces=[];
    if(result.synced)pieces.push(`${result.synced} synchronisé(s)`);
    if(result.deleted)pieces.push(`${result.deleted} suppression(s)`);
    if(result.needsData)pieces.push(`${result.needsData} à compléter`);
    if(result.errors)pieces.push(`${result.errors} erreur(s)`);
    showToast(pieces.join(' · ')||'Google Calendar est à jour');
  }catch(err){
    alert(err.message||'Synchronisation Google impossible.');
  }finally{
    await refreshGoogleSyncUI();
  }
});


function downloadBlob(content,type,name){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('csvBtn').addEventListener('click',async()=>{const all=(await getAllEvents()).filter(isBooking),cols=['date','lieu','adresse','contact','telephone','email','heure_arrivee','heure_debut','heure_fin','duree','public','nombre_personnes','ambiances','styles','preconisations','styles_a_eviter','materiel_pack','mobilier_pack','materiel_sur_place','materiel_a_apporter','preparation','statut','cachet','frais_deplacement','vat_rate','total','quote_ht_cents','quote_vat_cents','acompte_demande','acompte_recu','date_acompte_recu','solde_recu','date_solde_recu','reste','paiement','mode_reglement','date_reglement','facture_envoyee','notes'],esc=v=>`"${String(Array.isArray(v)?v.join(' | '):(v??'')).replace(/"/g,'""')}"`,csv='\ufeff'+[cols.join(';'),...all.map(ev=>cols.map(c=>esc(ev[c])).join(';'))].join('\n');downloadBlob(csv,'text/csv;charset=utf-8',`DJPlanner_Export_${isoToday()}.csv`)});

function icsEscape(s=''){return String(s).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;')}
function localICSDate(date,time){const t=time||'00:00';return date.replace(/-/g,'')+'T'+t.replace(':','')+'00'}
function plusDay(iso){const d=dateFromISO(iso);d.setDate(d.getDate()+1);return[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function downloadICS(ev){const startTime=ev.heure_arrivee||ev.heure_debut||'00:00',endTime=ev.heure_fin||ev.heure_debut||'23:59';let endDate=ev.date;if(endTime<startTime)endDate=plusDay(ev.date);const desc=[`Arrivée : ${ev.heure_arrivee||'—'}`,`Set : ${ev.heure_debut||'—'} → ${ev.heure_fin||'—'}`,`Public : ${(ev.public||[]).join(', ')||'—'}${ev.nombre_personnes?` · ${ev.nombre_personnes} personnes`:''}`,`Ambiance : ${(ev.ambiances||[]).join(' → ')||'—'}`,`Styles : ${(ev.styles||[]).join(', ')||'—'}`,ev.preconisations?`Préconisations : ${ev.preconisations}`:'',ev.styles_a_eviter?`À éviter : ${ev.styles_a_eviter}`:'',`Matériel à apporter : ${(ev.materiel_a_apporter||[]).join(', ')||'—'}`,ev.contact?`Contact : ${ev.contact}${ev.telephone?` · ${ev.telephone}`:''}`:'',ev.notes?`Notes : ${ev.notes}`:''].filter(Boolean).join('\n');const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DJ Planner V1.2//FR','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT',`UID:${ev.id}@djplanner.local`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,`DTSTART:${localICSDate(ev.date,startTime)}`,`DTEND:${localICSDate(endDate,endTime)}`,`SUMMARY:${icsEscape('DJ SET · '+ev.lieu)}`,ev.adresse?`LOCATION:${icsEscape(ev.adresse)}`:'',`DESCRIPTION:${icsEscape(desc)}`,ev.statut==='option'?'STATUS:TENTATIVE':'STATUS:CONFIRMED','BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY',`DESCRIPTION:${icsEscape('DJ demain · '+ev.lieu)}`,'END:VALARM','BEGIN:VALARM','TRIGGER:-PT2H','ACTION:DISPLAY',`DESCRIPTION:${icsEscape('Départ DJ · '+ev.lieu)}`,'END:VALARM','END:VEVENT','END:VCALENDAR'].filter(Boolean).join('\r\n');downloadBlob(ics,'text/calendar;charset=utf-8',`DJ_${ev.date}_${ev.lieu.replace(/[^\wÀ-ÿ-]+/g,'_')}.ics`)}

if(!window.DJP_RECIPE&&'serviceWorker'in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./sw.js?v=2.0-dev6',{updateViaCache:'none'})
      .then(reg=>reg.update().catch(()=>{}))
      .catch(()=>{});
  });
}if(!window.DJP_RECIPE&&navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
(async function init(){await openDB();applySettings();resetForm();await renderHome();})();
