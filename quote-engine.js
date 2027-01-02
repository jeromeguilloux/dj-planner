/* Registre commercial générique : aucune donnée client ou financière privée. */
window.DJPQuoteEngine=(function quoteEngine(){
 const clone=x=>JSON.parse(JSON.stringify(x));
 const clean=x=>String(x??"").trim();
 const norm=x=>clean(x).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
 const isDate=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 const isTime=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 const requireText=(x,label)=>{if(!clean(x))throw Error(label+" obligatoire");return clean(x)};
 const cents=(x,label)=>{if(!Number.isSafeInteger(x)||x<0)throw Error(label+" invalide");return x};
 const states=["draft","issued","sent","negotiating","accepted","refused","expired","cancelled","superseded"];
 const transitions={issued:["sent","negotiating","accepted","refused","expired","cancelled"],sent:["negotiating","accepted","refused","expired","cancelled"],negotiating:["sent","accepted","refused","expired","cancelled"]};
 const empty=()=>({version:1,seller:{series:"",brand:"",logoData:"",legalName:"",address:"",siret:"",email:"",phone:"",vatMode:"",vatId:"",vatNotice:"",paymentTerms:"",cancellationTerms:"",extensionTerms:"",technicalTerms:"",consumerTerms:"",legalChecked:false},quotes:[]});
 function seller(x={}){
  const out={};for(const k of Object.keys(empty().seller))out[k]=k==="legalChecked"?x[k]===true:clean(x[k]);if(out.logoData&&(out.logoData.length>205000||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(out.logoData)))throw Error("Logo invalide ou trop volumineux (150 Ko maximum)");return out;
 }
 function meta(x={}){
  const out={};for(const k of ["eventId","title","client","date","venue","pax","email","phone","clientAddress","clientType","start","end","arrival","validUntil","notes"])out[k]=clean(x[k]);return out;
 }
 function publicData(a){
  if(!a||!Array.isArray(a.lines)||!a.lines.length)throw Error("Lignes commerciales manquantes");
  const lines=a.lines.map(l=>({code:requireText(l.code,"Code"),label:requireText(l.label,"Désignation"),description:clean(l.description),amountCents:cents(l.amountCents,"Montant ligne")}));
  const out={lines};for(const k of ["discountCents","htCents","vatCents","ttcCents","depositCents","balanceCents"])out[k]=cents(a[k],k);
  if(typeof a.vatRate!=="number"||!Number.isFinite(a.vatRate)||a.vatRate<0||a.vatRate>100)throw Error("Taux TVA invalide");
  if(typeof a.mixHours!=="number"||!Number.isFinite(a.mixHours)||a.mixHours<=0)throw Error("Durée DJ invalide");
  out.vatRate=a.vatRate;out.mixHours=a.mixHours;
  if(lines.reduce((s,l)=>s+l.amountCents,0)-out.discountCents!==out.htCents||Math.round(out.htCents*out.vatRate/100)!==out.vatCents||out.htCents+out.vatCents!==out.ttcCents||out.depositCents+out.balanceCents!==out.ttcCents)throw Error("Totaux commerciaux incohérents");
  return out;
 }
 function recipientKey(m){return [m.client,m.clientAddress,m.email,m.date,m.venue,m.title].map(norm).join("|")}
 function groupKey(m){return m.eventId?"event:"+m.eventId:"manual:"+[m.date,m.title,m.venue,m.client].map(norm).join("|")}
 function validateIssue(q,s,day){
  if(!isDate(day)||!isDate(q.meta.date)||!isDate(q.meta.validUntil)||q.meta.validUntil<day||q.meta.date<day||q.meta.validUntil>q.meta.date)throw Error("Dates de prestation et de validité incohérentes");
  for(const [k,l] of Object.entries({title:"Événement",client:"Client",clientAddress:"Adresse client",venue:"Lieu",start:"Heure de début",end:"Heure de fin"}))requireText(q.meta[k],l);
  if(!isTime(q.meta.start)||!isTime(q.meta.end)||q.meta.start===q.meta.end)throw Error("Horaires invalides");
  if(q.meta.arrival&&!isTime(q.meta.arrival))throw Error("Heure d'arrivée invalide");
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));const presence=(minutes(q.meta.end)-minutes(q.meta.start)+1440)%1440;
  if(presence/60+1e-8<q.public.mixHours)throw Error("Amplitude de présence inférieure à la durée du set");
  if(!["professional","consumer"].includes(q.meta.clientType))throw Error("Type de clientèle obligatoire");
  if(q.meta.pax&&(!Number.isInteger(Number(q.meta.pax))||Number(q.meta.pax)<0))throw Error("Nombre de personnes invalide");
  for(const [k,l] of Object.entries({brand:"Nom commercial",legalName:"Identité juridique",address:"Adresse professionnelle",siret:"SIRET",email:"E-mail",paymentTerms:"Modalités de paiement",cancellationTerms:"Conditions d'annulation et report",extensionTerms:"Prolongation",technicalTerms:"Conditions techniques"}))requireText(s[k],l);
  if(!/^\d{14}$/.test(s.siret.replace(/\s/g,"")))throw Error("SIRET : 14 chiffres requis");
  if(!/^[A-Z0-9]{2,12}$/.test(s.series))throw Error("Série appareil : 2 à 12 caractères A-Z / 0-9");
  if(!["exempt","standard"].includes(s.vatMode))throw Error("Régime TVA à renseigner");
  if(s.vatMode==="exempt"&&(q.public.vatRate!==0||!s.vatNotice))throw Error("Franchise TVA : taux nul et mention vérifiée requis");
  if(s.vatMode==="standard"&&(q.public.vatRate<=0||!s.vatId))throw Error("TVA : taux positif et identification requis");
  if(q.meta.clientType==="consumer"&&!s.consumerTerms)throw Error("Conditions consommateurs à renseigner et vérifier");
  if(!s.legalChecked)throw Error("Validation juridique et fiscale préalable requise");
 }
 function validateBook(b){
  if(!b||b.version!==1||!Array.isArray(b.quotes))throw Error("Registre devis invalide");
  const out={version:1,seller:seller(b.seller),quotes:[]},ids=new Set(),numbers=new Set(),accepted=new Set();
  for(const x of b.quotes){
   if(!x||!clean(x.id)||ids.has(x.id)||!states.includes(x.status)||!Number.isSafeInteger(x.revision)||x.revision<1||!clean(x.familyId)||!clean(x.simulationId))throw Error("Devis invalide ou dupliqué");
   ids.add(x.id);const q={id:clean(x.id),familyId:clean(x.familyId),revision:x.revision,previousId:clean(x.previousId),simulationId:clean(x.simulationId),status:x.status,meta:meta(x.meta),public:publicData(x.public),number:clean(x.number),issuedOn:clean(x.issuedOn),seller:x.seller?seller(x.seller):null,createdOn:clean(x.createdOn),relanceOn:clean(x.relanceOn),bookingId:clean(x.bookingId),history:[]};
   if(!isDate(q.createdOn)||q.relanceOn&&!isDate(q.relanceOn))throw Error("Date de suivi invalide");
   if(!Array.isArray(x.history))throw Error("Historique devis invalide");
   for(const h of x.history){if(!isDate(h.date)||!states.includes(h.status))throw Error("Historique devis invalide");q.history.push({date:h.date,status:h.status,note:clean(h.note)})}
   if(!q.history.length||q.history[0].status!=="draft"||q.history.at(-1).status!==q.status)throw Error("Historique incohérent");
   if(q.status==="draft"){if(q.number||q.seller||q.issuedOn||q.bookingId)throw Error("Brouillon incohérent")}
   else if(q.number){if(!/^D-\d{4}-[A-Z0-9]{2,12}-\d{4,}$/.test(q.number)||numbers.has(q.number)||!isDate(q.issuedOn)||!q.seller||!q.number.startsWith("D-"+q.issuedOn.slice(0,4)+"-"+q.seller.series+"-"))throw Error("Numéro de devis invalide ou dupliqué");numbers.add(q.number);validateIssue(q,q.seller,q.issuedOn)}
   else if(q.status!=="cancelled")throw Error("Numéro de devis absent");
   if(q.bookingId&&q.status!=="accepted")throw Error("Réservation sans acceptation");
   if(q.status==="accepted"){const k=groupKey(q.meta);if(accepted.has(k))throw Error("Plusieurs devis acceptés pour cet événement");accepted.add(k)}
   out.quotes.push(q);
  }
  for(const q of out.quotes){if(q.revision===1){if(q.previousId||q.familyId!==q.id)throw Error("Famille devis invalide")}else{const p=out.quotes.find(x=>x.id===q.previousId);if(!p||p.familyId!==q.familyId||p.revision+1!==q.revision||groupKey(p.meta)!==groupKey(q.meta))throw Error("Révision incohérente")}}
  const versions=new Set();for(const q of out.quotes){const k=q.familyId+"|"+q.revision;if(versions.has(k))throw Error("Version de devis dupliquée");versions.add(k)}
  return out;
 }
 function draft(b,sim,m,id,day,previousId=""){
  const next=validateBook(b);if(!isDate(day)||!clean(id)||next.quotes.some(q=>q.id===id))throw Error("Identifiant ou date invalide");
  const p=previousId?next.quotes.find(q=>q.id===previousId):null;
  if(previousId&&(!p||!["issued","sent","negotiating","refused","expired"].includes(p.status)||next.quotes.some(q=>q.familyId===p.familyId&&q.revision>p.revision)))throw Error("Révision non autorisée");
  const q={id,familyId:p?p.familyId:id,revision:p?p.revision+1:1,previousId,simulationId:requireText(sim.id,"Simulation"),status:"draft",meta:meta(m),public:publicData(sim.result.client),number:"",issuedOn:"",seller:null,createdOn:day,relanceOn:"",bookingId:"",history:[{date:day,status:"draft",note:"Création"}]};
  next.quotes.push(q);return validateBook(next);
 }
 function edit(b,id,m){const n=validateBook(b),q=n.quotes.find(x=>x.id===id);if(!q||q.status!=="draft")throw Error("Seul un brouillon est modifiable");q.meta=meta(m);return validateBook(n)}
 function mark(q,status,day,note=""){q.status=status;q.history.push({date:day,status,note:clean(note)})}
 function issue(b,id,day){
  const n=validateBook(b),q=n.quotes.find(x=>x.id===id);if(!q||q.status!=="draft")throw Error("Seul un brouillon peut être émis");
  const s=n.seller;validateIssue(q,s,day);if(n.quotes.some(x=>x.status==="accepted"&&groupKey(x.meta)===groupKey(q.meta)))throw Error("Un devis est déjà accepté pour cet événement");
  const prefix="D-"+day.slice(0,4)+"-"+s.series+"-";const seq=Math.max(0,...n.quotes.filter(x=>x.number.startsWith(prefix)).map(x=>Number(x.number.slice(prefix.length))))+1;
  q.number=prefix+String(seq).padStart(4,"0");q.seller=clone(s);q.issuedOn=day;mark(q,"issued",day);
  if(q.previousId){const p=n.quotes.find(x=>x.id===q.previousId);if(["issued","sent","negotiating","refused","expired"].includes(p.status))mark(p,"superseded",day,"Remplacé par "+q.number);else throw Error("Version précédente non révisable")}
  return validateBook(n);
 }
 function transition(b,id,status,day,note=""){
  const n=validateBook(b),q=n.quotes.find(x=>x.id===id);if(!q||!isDate(day))throw Error("Devis ou date invalide");
  if(q.status==="draft"&&status==="cancelled"){mark(q,status,day,note);return validateBook(n)}
  if(!transitions[q.status]?.includes(status)||day<q.issuedOn)throw Error("Transition non autorisée");
  if(status==="expired"&&day<=q.meta.validUntil)throw Error("Validité non échue");
  if(status==="accepted"){if(day>q.meta.validUntil)throw Error("Devis expiré : émettre une nouvelle version");if(n.quotes.some(x=>x.id!==q.id&&x.status==="accepted"&&groupKey(x.meta)===groupKey(q.meta)))throw Error("Une autre offre est déjà acceptée");requireText(note,"Référence de l'accord client")}
  mark(q,status,day,note);return validateBook(n);
 }
 function reminder(b,id,date){const n=validateBook(b),q=n.quotes.find(x=>x.id===id);if(!q||!["issued","sent","negotiating"].includes(q.status)||date&&!isDate(date))throw Error("Relance invalide");q.relanceOn=date;return validateBook(n)}
 function linkBooking(b,id,bookingId){const n=validateBook(b),q=n.quotes.find(x=>x.id===id);if(!q||q.status!=="accepted"||q.bookingId&&q.bookingId!==bookingId||n.quotes.some(x=>x.id!==q.id&&x.bookingId===bookingId))throw Error("Association réservation non autorisée");q.bookingId=requireText(bookingId,"Réservation");return validateBook(n)}
 function bookingDraft(q,day){
  if(q.status!=="accepted"||!q.number)throw Error("Devis non accepté");
  publicData(q.public);
  if(!isDate(day)||!isDate(q.meta.date)||q.meta.date<day)throw Error("Réservation passée ou date invalide");
  const travelHT=q.public.lines.filter(l=>l.code==="TRAVEL").reduce((n,l)=>n+l.amountCents,0),travel=Math.min(q.public.ttcCents,Math.round(travelHT*(1+q.public.vatRate/100)));
  return {id:"quote_"+q.id,date:q.meta.date,record_type:"booking",lieu:q.meta.title,adresse:q.meta.venue,contact:q.meta.client,telephone:q.meta.phone,email:q.meta.email,heure_arrivee:q.meta.arrival,heure_debut:q.meta.start,heure_fin:q.meta.end,nombre_personnes:Number(q.meta.pax)||0,statut:"confirmee",cachet:(q.public.ttcCents-travel)/100,frais_deplacement:travel/100,vat_rate:q.public.vatRate,quote_ht_cents:q.public.htCents,quote_vat_cents:q.public.vatCents,acompte_demande:q.public.depositCents/100,acompte_recu:0,solde_recu:0,date_acompte_recu:"",date_solde_recu:"",facture_envoyee:false,notes:"Devis "+q.number+" accepté. Matériel et checklist à confirmer : "+q.public.lines.filter(l=>!["DJ01","MAJ","TRAVEL"].includes(l.code)).map(l=>l.label).join(" · "),materiel_pack:"",materiel_a_apporter:[],materiel_sur_place:[],business_quote_id:q.id,business_quote_number:q.number};
 }
 function publicQuote(q){return {number:q.number,revision:q.revision,issuedOn:q.issuedOn,seller:q.seller?Object.fromEntries(Object.entries(q.seller).filter(([k])=>!["legalChecked","series"].includes(k))):null,meta:Object.fromEntries(Object.entries(meta(q.meta)).filter(([k])=>k!=="eventId")),public:publicData(q.public)}}
 return {empty,validateBook,seller,meta,publicData,groupKey,draft,edit,issue,transition,reminder,linkBooking,bookingDraft,publicQuote,recipientKey,transitions};
})();
