/* Pilotage financier générique — aucune donnée privée. */
window.DJPFinanceEngine=(function financeEngine(){
 const clone=x=>JSON.parse(JSON.stringify(x));
 const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const number=x=>{if(typeof x!=="number"||!Number.isFinite(x)||x<0)throw Error("Montant ou paramètre invalide");return x};
 const money=x=>Math.round(number(x)*100);
 const rate=x=>x===null||x===undefined||x===""?null:typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100?x:(()=>{throw Error("Taux TVA invalide")})();
 const sum=(xs,k)=>xs.reduce((s,x)=>s+(x[k]??0),0);
 const oldNum=x=>{const n=Number(x||0);return Number.isFinite(n)&&n>=0?n:0};
 function split(ttc,vatRate){number(ttc);if(!Number.isSafeInteger(ttc))throw Error("Centimes entiers requis");const r=rate(vatRate);if(r===null)return{ttc,ht:null,vat:null};const ht=Math.round(ttc/(1+r/100));return{ttc,ht,vat:ttc-ht}}
 function eventAmounts(e,assume=null){
  const ttc=money(oldNum(e.cachet))+money(oldNum(e.frais_deplacement));const explicit=rate(e.vat_rate);
  const r=explicit===null?rate(assume):explicit;
  if(explicit!==null&&Number.isSafeInteger(e.quote_ht_cents)&&Number.isSafeInteger(e.quote_vat_cents)&&e.quote_ht_cents>=0&&e.quote_vat_cents>=0&&e.quote_ht_cents+e.quote_vat_cents===ttc&&Math.round(e.quote_ht_cents*explicit/100)===e.quote_vat_cents)return{ttc,ht:e.quote_ht_cents,vat:e.quote_vat_cents,rate:r,assumed:false};
  return {...split(ttc,r),rate:r,assumed:explicit===null&&r!==null};
 }
 function payments(e,a){
  const rows=[{kind:"Acompte",ttc:money(oldNum(e.acompte_recu)),date:e.date_acompte_recu||e.date_reglement||""},{kind:"Solde",ttc:money(oldNum(e.solde_recu)),date:e.date_solde_recu||e.date_reglement||""}].filter(p=>p.ttc>0);
  // Allocate cumulative rounded HT to ensure full payment reconciles exactly to the quote.
  let running=0,previous=0;
  return rows.map(p=>{running+=p.ttc;let ht=null;if(a.ht!==null){const cumulative=a.ttc>0&&running<=a.ttc?Math.round(running*a.ht/a.ttc):Math.round(running/(1+a.rate/100));ht=cumulative-previous;previous=cumulative}return {...p,ht,vat:ht===null?null:p.ttc-ht,assumed:a.assumed,eventId:e.id,invoice:!!e.facture_envoyee}})
 }
 const categories=["Bars / restaurants","Hôtellerie / beach clubs","Campings","Privé / anniversaires","Mariages","Corporate","Clubs / festivals","Autres"];
 function empty(){return{version:1,details:{},projection:null}}
 function validate(b){
  if(!b||b.version!==1||!b.details||Array.isArray(b.details)||typeof b.details!=="object")throw Error("Paramètres de pilotage invalides");
  const out=empty();out.details=Object.create(null);
  for(const [id,d] of Object.entries(b.details)){if(!id||!d||!categories.includes(d.category)&&d.category!=="")throw Error("Catégorie invalide");out.details[id]={category:d.category,simulationId:String(d.simulationId||""),cost:d.cost===null?null:number(d.cost),hours:d.hours===null?null:number(d.hours),levyPct:d.levyPct===null?null:number(d.levyPct)};if(d.hours===0||d.levyPct>=100)throw Error("Durée ou prélèvement invalide")}
  if(b.projection!==null){project(b.projection);out.projection=clone(b.projection)}
  return out;
 }
 function project(p){
  const keys=["dates","averageHT","fixed","amort","variable","levyPct","targetMonthly","targetHourly","hoursPerDate","vatRate"];for(const k of keys)number(p[k]);
  if(!Number.isInteger(p.dates)||p.dates<1||p.levyPct>=100||p.vatRate>100||p.hoursPerDate<=0)throw Error("Hypothèses de projection invalides");
  const ht=p.dates*p.averageHT,vat=ht*p.vatRate/100,levies=ht*p.levyPct/100,costs=p.fixed+p.amort+p.variable*p.dates,available=ht-levies-costs;
  const targetHT=(p.targetMonthly*12+costs)/(1-p.levyPct/100),hourly=available/(p.dates*p.hoursPerDate);
  return{ht,vat,ttc:ht+vat,levies,costs,available,monthly:available/12,hourly,targetHT,averageTargetHT:targetHT/p.dates,hourlyTargetHT:(costs+p.targetHourly*p.dates*p.hoursPerDate)/(1-p.levyPct/100)};
 }
 function analyze(events,quotes,simulations,book,year,opts={}){
  const b=validate(book),levy=opts.levyPct??null;if(levy!==null&&(number(levy)>=100))throw Error("Prélèvement invalide");
  const assume=rate(opts.assumeVat),ys=String(year),today=opts.today||ys+"-12-31",months=Array.from({length:12},(_,i)=>({month:ys+"-"+String(i+1).padStart(2,"0"),bookedTTC:0,bookedHT:0,realizedHT:0,receivedTTC:0,receivedHT:0,vat:0,unknownTTC:0,levies:0,realized:0,confirmed:0}));
  const map=new Map(months.map(m=>[m.month,m])),all=[],cash=[],missing=[],undated=[],seen=new Set();
  for(const e of events){if(e.record_type==="unavailability"||seen.has(e.id))continue;seen.add(e.id);
   let a;try{a=eventAmounts(e,assume)}catch(err){missing.push({id:e.id,title:e.lieu,reason:err.message});a={ttc:money(oldNum(e.cachet))+money(oldNum(e.frais_deplacement)),ht:null,vat:null,rate:null,assumed:false}}
   const d=Object.hasOwn(b.details,e.id)?b.details[e.id]:{category:"",simulationId:"",cost:null,hours:null,levyPct:null};
   const q=quotes.find(q=>q.status==="accepted"&&(q.bookingId===e.id||e.business_quote_id===q.id));
   const matched=q&&a.ht!==null&&q.public.ttcCents===a.ttc&&q.public.htCents===a.ht&&q.public.vatRate===a.rate;
   const sid=d.simulationId||(matched?q.simulationId:"");
   const sim=simulations.find(s=>s.id===sid);
   const usable=sim&&sim.result?.internal?.known===true&&sim.result.client.ttcCents===a.ttc&&sim.result.client.htCents===a.ht&&sim.result.client.vatRate===a.rate&&(!sim.meta.eventId||sim.meta.eventId===e.id||matched&&q.simulationId===sim.id)&&(!sim.meta.date||sim.meta.date===e.date)&&(!sim.snapshot?.config?.assetCostBasis?.partial);
   const r=sim?.snapshot?.config?.levies,simRate=r?Number(r.social)+Number(r.tax)+Number(r.training):null;
   const effectiveRate=d.levyPct??(usable&&Number.isFinite(simRate)&&simRate>=0&&simRate<100?simRate:levy);
   const costs=d.cost??(usable?sim.result.internal.costs:null),hours=d.hours??(usable?sim.result.internal.totalHours:null);
   const valid=Number.isFinite(costs)&&costs>=0&&Number.isFinite(hours)&&hours>0&&a.ht!==null&&effectiveRate!==null;
   const available=valid?a.ht/100*(1-effectiveRate/100)-costs:null;
   const row={id:e.id,title:e.lieu||"Prestation",date:e.date,status:e.statut,category:d.category||"Non classé",...a,costs,hours,levyPct:effectiveRate,available,hourly:available===null?null:available/hours,basis:valid?(d.cost!==null&&d.hours!==null?"Coûts et temps saisis":"Estimation simulation"):"Incomplet",quoteId:matched?q.id:"",received:0,remaining:0};
   const ps=payments(e,a);row.received=sum(ps,"ttc");row.remaining=Math.max(0,a.ttc-row.received);
   for(const p of ps){const x={...p,title:row.title,levies:p.ht===null||levy===null?null:Math.round(p.ht*levy/100)};if(!validDate(p.date)){undated.push(x);continue}if(!p.date.startsWith(ys+"-")||p.date>today)continue;cash.push(x);const m=map.get(p.date.slice(0,7));if(!m)continue;m.receivedTTC+=p.ttc;if(p.ht===null)m.unknownTTC+=p.ttc;else{m.receivedHT+=p.ht;m.vat+=p.vat;m.levies+=x.levies??0}}
   if(validDate(e.date)&&e.date.startsWith(ys+"-")){all.push(row);const m=map.get(e.date.slice(0,7));if(["confirmee","realisee"].includes(e.statut)){m.bookedTTC+=a.ttc;m.bookedHT+=a.ht??0;if(e.statut==="realisee"&&e.date<=today){m.realized++;m.realizedHT+=a.ht??0}else if(e.statut==="confirmee")m.confirmed++}}
  }
  const booked=all.filter(x=>["confirmee","realisee"].includes(x.status)),realized=booked.filter(x=>x.status==="realisee"&&x.date<=today),covered=realized.filter(x=>x.available!==null),groups=Object.fromEntries([...categories,"Non classé"].map(k=>[k,{category:k,count:0,covered:0,ht:0,unknownTTC:0,available:0,hours:0}]));
  for(const x of realized){const g=groups[x.category];g.count++;g.ht+=x.ht??0;if(x.ht===null)g.unknownTTC+=x.ttc;if(x.available!==null){g.covered++;g.available+=x.available;g.hours+=x.hours}}
  const yearQuotes=quotes.filter(q=>q.issuedOn?.startsWith(ys+"-")&&q.issuedOn<=today);
  // Count an opportunity once, not each version or alternative. Cohort by first issuance in selected year.
  const key=q=>q.meta.eventId?"event:"+q.meta.eventId:"manual:"+[q.meta.date,q.meta.title,q.meta.venue,q.meta.client].map(x=>String(x||"").normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ")).join("|");
  const cohort=new Map();for(const q of quotes.filter(x=>x.issuedOn&&x.issuedOn<=today)){const k=key(q),g=cohort.get(k)||[];g.push(q);cohort.set(k,g)}
  const opportunities=[...cohort.values()].filter(g=>g.map(q=>q.issuedOn).sort()[0].startsWith(ys+"-"));
  const won=opportunities.filter(g=>g.some(q=>q.status==="accepted")).length;
  return {months,events:all,cash,undated,missing,groups:Object.values(groups).filter(g=>g.count),bookedTTC:sum(booked,"ttc"),bookedHT:sum(booked,"ht"),bookedUnknownTTC:sum(booked.filter(x=>x.ht===null),"ttc"),assumedBookedTTC:sum(booked.filter(x=>x.assumed),"ttc"),realized:realized.length,confirmed:booked.filter(x=>x.status==="confirmee").length,realizedHT:sum(realized,"ht"),realizedUnknownTTC:sum(realized.filter(x=>x.ht===null),"ttc"),receivedTTC:sum(cash,"ttc"),receivedHT:sum(cash,"ht"),vat:sum(cash,"vat"),unknownTTC:sum(cash.filter(x=>x.ht===null),"ttc"),levies:levy===null?null:sum(cash,"levies"),remaining:sum(booked,"remaining"),covered:covered.length,available:sum(covered,"available"),hours:sum(covered,"hours"),hourly:covered.length?sum(covered,"available")/sum(covered,"hours"):null,invoicedBookedHT:sum(booked.filter(x=>events.find(e=>e.id===x.id)?.facture_envoyee),"ht"),invoicedBookedUnknownTTC:sum(booked.filter(x=>x.ht===null&&events.find(e=>e.id===x.id)?.facture_envoyee),"ttc"),invoiceTTC:sum(cash.filter(x=>x.invoice),"ttc"),undatedTTC:sum(undated,"ttc"),assumedCashTTC:sum(cash.filter(x=>x.assumed),"ttc"),issued:yearQuotes.length,opportunities:opportunities.length,won,conversion:opportunities.length?won/opportunities.length:null};
 }
 return{split,eventAmounts,payments,empty,validate,project,analyze,categories};
})();
