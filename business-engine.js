/* DJ Planner Business Studio — moteur générique, aucune donnée privée. */
window.DJPBusinessEngine=(function buildEngine(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const amount=(v,name)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<0)throw Error(name+" : nombre positif ou nul requis");return v};
 const percent=(v,name,max=100)=>{amount(v,name);if(v>max)throw Error(name+" : maximum "+max);return v/100};
 const cents=v=>Math.round((v+Number.EPSILON)*100);
 const str=(v,name)=>{if(typeof v!=="string"||!v.trim())throw Error(name+" : obligatoire");return v.trim()};
 const sounds=["none","SON80","SON250","SONSPEC"],lights=["none","LUM01","LUM02"],options=["MOB01","MOB02","MOB03","OPT01"];
 const tiers=["residency","event","signature"],modules=["DJ01","SON80","SON250","LUM01","LUM02",...options];
 function validate(c){
  if(!c||typeof c!=="object")throw Error("Référentiel absent");
  for(const k of ["annualDates","minimumHourly","fixedAnnual","commonAnnual"])amount(c[k],k);
  if(!Number.isInteger(c.annualDates)||c.annualDates<1)throw Error("Nombre de dates annuel entier positif requis");
  const l=c.levies||{};percent(amount(l.social,"Social")+amount(l.tax,"Impôt")+amount(l.training,"Formation"),"Prélèvements",99.99);
  percent(c.vatRate,"TVA");percent(c.depositPct,"Acompte");
  for(const k of ["distanceKm","costPerKm","pricePerKm","freeKm","hours"])amount(c.travel?.[k],"Déplacement "+k);
  for(const t of tiers)for(const k of ["basePrice","baseHours","hourlyIncrement","prepHours","targetHourly"])amount(c.tiers?.[t]?.[k],t+" "+k);
  for(const k of modules){const m=c.modules?.[k];str(m?.label,k+" désignation");amount(m?.costPerUse,k+" coût");amount(m?.hours,k+" temps");if(k!=="DJ01")amount(m?.price,k+" prix");}
  return clone(c);
 }
 function calculate(c,i){
  validate(c);const t=c.tiers[i.tier];if(!tiers.includes(i.tier)||!t)throw Error("Gamme inconnue");
  const mix=amount(i.mixHours,"Mix");if(!mix)throw Error("Durée positive requise");
  const prep=amount(i.prepHours??t.prepHours,"Préparation"),target=amount(i.targetHourly??t.targetHourly,"Objectif");
  const levy=(c.levies.social+c.levies.tax+c.levies.training)/100;
  const vat=percent(i.vatRate??c.vatRate,"TVA"),dep=percent(i.depositPct??c.depositPct,"Acompte");
  const volume=amount(i.annualDates??c.annualDates,"Volume");if(!volume||!Number.isInteger(volume))throw Error("Volume entier positif requis");
  let cost=(amount(i.fixedAnnual??c.fixedAnnual,"Charges fixes")+amount(i.commonAnnual??c.commonAnnual,"Accessoires communs"))/volume,hours=mix+prep,known=true;
  const lines=[];function addLine(code,label,p,description=""){lines.push({code,label,description,amountCents:cents(amount(p,code+" prix"))})}
  function addModule(k){const m=c.modules[k];addLine(k,m.label,i.priceOverrides?.[k]??m.price,m.description||"");cost+=amount(i.costOverrides?.[k]??m.costPerUse,k+" coût");hours+=amount(i.timeOverrides?.[k]??m.hours,k+" temps")}
  const dj=amount(i.priceOverrides?.DJ01??(t.basePrice+Math.max(0,mix-t.baseHours)*t.hourlyIncrement+Math.max(0,prep-t.prepHours)*t.hourlyIncrement),"DJ01 prix");
  addLine("DJ01","Prestation DJ · "+mix+" h",dj);
  const maj=percent(i.majorationPct??0,"Majoration",1000);if(maj)addLine("MAJ","Majoration artistique",dj*maj);
  const discountCents=cents(dj*(1+maj)*percent(i.discountPct??0,"Remise"));
  cost+=amount(i.costOverrides?.DJ01??c.modules.DJ01.costPerUse,"DJ01 coût");hours+=amount(i.timeOverrides?.DJ01??c.modules.DJ01.hours,"DJ01 logistique");
  const s=i.sound??"none",l=i.light??"none";if(!sounds.includes(s)||!lights.includes(l))throw Error("Configuration inconnue");
  if(s==="SONSPEC"){const a=i.special||{};addLine(s,str(a.label,"Désignation"),a.price,a.description||"");if(a.cost==null)known=false;else cost+=amount(a.cost,"Coût spécifique");hours+=amount(a.hours??0,"Temps spécifique")}else if(s!=="none")addModule(s);
  if(l!=="none")addModule(l);
  for(const k of new Set(i.options||[])){if(!options.includes(k))throw Error("Option inconnue");if(k==="MOB02"&&l==="LUM02")continue;addModule(k)}
  const km=amount(i.distanceKm??c.travel.distanceKm,"Distance"),kc=amount(i.kmCost??c.travel.costPerKm,"Coût km"),kp=amount(i.kmPrice??c.travel.pricePerKm,"Prix km"),free=amount(i.freeKm??c.travel.freeKm,"Km offerts");
  const tr=amount(i.travelPriceOverride??Math.max(0,km-free)*kp,"Prix déplacement");if(tr)addLine("TRAVEL","Déplacement",tr);
  cost+=km*kc+amount(i.extraCost??0,"Frais supplémentaires");hours+=amount(i.driveHours??c.travel.hours,"Trajet")+amount(i.extraHours??0,"Temps supplémentaire");
  for(const x of i.extraLines||[]){addLine("EXTRA",str(x.label,"Désignation"),x.price,x.description||"");if(x.cost==null)known=false;else cost+=amount(x.cost,"Coût extra");hours+=amount(x.hours??0,"Temps extra")}
  const htCents=lines.reduce((a,x)=>a+x.amountCents,0)-discountCents,vatCents=Math.round(htCents*vat),ttcCents=htCents+vatCents,depositCents=Math.round(ttcCents*dep);
  const levies=htCents/100*levy,net=htCents/100-levies-cost,hourly=known?net/hours:null,min=c.minimumHourly;
  const minimumPrice=known?(cost+min*hours)/(1-levy):null,targetPrice=known?(cost+Math.max(min,target)*hours)/(1-levy):null;
  return {client:{lines,discountCents,htCents,vatCents,ttcCents,depositCents,balanceCents:ttcCents-depositCents,vatRate:vat*100,mixHours:mix},internal:{known,totalHours:hours,costs:known?cost:null,levies,available:known?net:null,hourly,minimumPrice,targetPrice,status:!known?"incomplete":hourly<min?"below_minimum":hourly<Math.max(min,target)?"below_target":"target_met"},snapshot:{config:clone(c),input:clone(i)}};
 }
 function clientExport(r){return clone(r.client)}
 return {validate,calculate,clientExport,clone,tiers,modules,sounds,lights,options};
})();
