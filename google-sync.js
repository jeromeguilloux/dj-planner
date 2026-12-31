(function(){
  'use strict';
  if(window.DJP_RECIPE)return; // No OAuth, remote updates or deletes in local recipe.

  const CLIENT_ID="182305051183-88hjgqp76otmefo2n5t4m88vhbq0ts13.apps.googleusercontent.com";
  const CALENDAR_ID="8cf64eee697625f5376667e566b2fd1c1cbb64d3e4520fb64db069326013c66c@group.calendar.google.com";
  const EXPECTED_ACCOUNT="edouardkinner.event@gmail.com";
  const SCOPE='https://www.googleapis.com/auth/calendar.events.owned';
  const API='https://www.googleapis.com/calendar/v3';
  const AUTH_MARKER='djPlannerGoogleEverAuthorizedV14';
  const DELETE_QUEUE_KEY='djPlannerGoogleDeleteQueueV14';
  const TZ='Europe/Paris';

  let accessToken='';
  let tokenExpiry=0;

  function todayISO(){
    const d=new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  function addDaysISO(iso,days){
    const [y,m,d]=iso.split('-').map(Number);
    const dt=new Date(y,m-1,d+days);
    return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
  }

  function isConnected(){
    return !!accessToken && Date.now() < tokenExpiry - 30000;
  }

  function wasAuthorized(){
    return localStorage.getItem(AUTH_MARKER)==='1';
  }

  function clearToken(){
    accessToken='';
    tokenExpiry=0;
  }

  function waitForGIS(timeout=8000){
    return new Promise((resolve,reject)=>{
      if(window.google?.accounts?.oauth2) return resolve();
      const started=Date.now();
      const timer=setInterval(()=>{
        if(window.google?.accounts?.oauth2){
          clearInterval(timer);resolve();
        }else if(Date.now()-started>timeout){
          clearInterval(timer);reject(new Error('Le module de connexion Google ne s’est pas chargé. Recharge DJ Planner puis réessaie.'));
        }
      },100);
    });
  }

  async function api(path,options={}){
    if(!isConnected()){
      const e=new Error('Connexion Google requise.');
      e.code='AUTH_REQUIRED';
      throw e;
    }
    const headers={...(options.headers||{}),Authorization:`Bearer ${accessToken}`};
    if(options.body && !headers['Content-Type']) headers['Content-Type']='application/json';
    const resp=await fetch(API+path,{...options,headers});
    if(resp.status===401){
      clearToken();
      const e=new Error('La session Google a expiré. Reconnecte Google Calendar.');
      e.code='AUTH_REQUIRED';
      throw e;
    }
    if(resp.status===204) return null;
    let data=null;
    try{data=await resp.json()}catch{data=null}
    if(!resp.ok){
      const msg=data?.error?.message || `Erreur Google Calendar (${resp.status})`;
      const e=new Error(msg);
      e.httpStatus=resp.status;
      throw e;
    }
    return data;
  }

  async function testCalendar(){
    const cid=encodeURIComponent(CALENDAR_ID);
    try{
      await api(`/calendars/${cid}/events?maxResults=1&singleEvents=true`);
      return true;
    }catch(err){
      if(err.httpStatus===403 || err.httpStatus===404){
        clearToken();
        throw new Error(`Cet agenda DJ Planner n’est pas accessible avec le compte Google sélectionné. Reconnecte-toi avec ${EXPECTED_ACCOUNT}.`);
      }
      throw err;
    }
  }

  async function connect(){
    await waitForGIS();
    return new Promise((resolve,reject)=>{
      const client=google.accounts.oauth2.initTokenClient({
        client_id:CLIENT_ID,
        scope:SCOPE,
        callback:async response=>{
          if(response?.error){
            reject(new Error(response.error_description||response.error));
            return;
          }
          accessToken=response.access_token||'';
          tokenExpiry=Date.now()+Number(response.expires_in||3600)*1000;
          localStorage.setItem(AUTH_MARKER,'1');
          try{
            await testCalendar();
            resolve({connected:true,expiresIn:Number(response.expires_in||3600)});
          }catch(err){
            reject(err);
          }
        }
      });
      client.requestAccessToken({prompt:wasAuthorized()?'select_account':'consent'});
    });
  }

  function getDeleteQueue(){
    try{
      const q=JSON.parse(localStorage.getItem(DELETE_QUEUE_KEY)||'[]');
      return Array.isArray(q)?q:[];
    }catch{return[]}
  }

  function saveDeleteQueue(q){
    localStorage.setItem(DELETE_QUEUE_KEY,JSON.stringify([...new Set(q.filter(Boolean))]));
  }

  function queueDelete(googleEventId){
    if(!googleEventId)return;
    const q=getDeleteQueue();
    if(!q.includes(googleEventId))q.push(googleEventId);
    saveDeleteQueue(q);
  }

  async function deleteRemoteNow(googleEventId){
    if(!googleEventId)return;
    const cid=encodeURIComponent(CALENDAR_ID),eid=encodeURIComponent(googleEventId);
    try{
      await api(`/calendars/${cid}/events/${eid}`,{method:'DELETE'});
    }catch(err){
      if(err.httpStatus===404 || err.httpStatus===410)return;
      throw err;
    }
  }

  async function flushDeleteQueue(){
    const q=getDeleteQueue();
    if(!q.length)return{deleted:0,remaining:0};
    const remaining=[];
    let deleted=0;
    for(const id of q){
      try{await deleteRemoteNow(id);deleted++;}
      catch(err){
        if(err.code==='AUTH_REQUIRED'){remaining.push(id,...q.slice(q.indexOf(id)+1));break;}
        remaining.push(id);
      }
    }
    saveDeleteQueue(remaining);
    return{deleted,remaining:remaining.length};
  }

  function isUnavailable(ev){return ev?.record_type==='unavailability'}
  function isBooking(ev){return !isUnavailable(ev)}

  function shouldUpsert(ev){
    if(!ev?.date)return false;
    if(isUnavailable(ev)){
      return !!ev.google_event_id || ev.date>=todayISO();
    }
    if(isBooking(ev) && ['option','confirmee'].includes(ev.statut)){
      return !!ev.google_event_id || ev.date>=todayISO();
    }
    return false;
  }

  function shouldDelete(ev){
    return isBooking(ev) && ev.statut==='annulee' && !!ev.google_event_id;
  }

  function needsSync(ev){
    return shouldUpsert(ev) || shouldDelete(ev);
  }

  function titleFor(ev){
    if(isUnavailable(ev))return 'INDISPONIBLE DJ';
    const place=(ev.lieu||'Prestation').trim();
    return ev.statut==='option'?`OPTION DJ • ${place}`:`DJ • ${place}`;
  }

  function descriptionFor(ev){
    if(isUnavailable(ev)){
      return [
        'DJ Planner',
        `Motif : ${ev.unavailability_reason||'Indisponible'}`,
        ev.unavailability_notes?`Note : ${ev.unavailability_notes}`:''
      ].filter(Boolean).join('\n');
    }
    return [
      'DJ Planner',
      `Statut : ${ev.statut==='option'?'Option':'Confirmée'}`,
      `Arrivée : ${ev.heure_arrivee||'—'}`,
      `Set : ${ev.heure_debut||'—'} → ${ev.heure_fin||'—'}`,
      ev.contact?`Contact : ${ev.contact}${ev.telephone?` · ${ev.telephone}`:''}`:'',
      ev.public?.length?`Public : ${ev.public.join(', ')}`:'',
      ev.styles?.length?`Styles : ${ev.styles.join(', ')}`:'',
      ev.preconisations?`Préconisations : ${ev.preconisations}`:'',
      ev.styles_a_eviter?`À éviter : ${ev.styles_a_eviter}`:'',
      ev.materiel_a_apporter?.length?`Matériel à apporter : ${ev.materiel_a_apporter.join(', ')}`:'',
      ev.notes?`Notes : ${ev.notes}`:''
    ].filter(Boolean).join('\n');
  }

  function payloadFor(ev){
    const base={
      summary:titleFor(ev),
      description:descriptionFor(ev),
      extendedProperties:{private:{djPlannerId:String(ev.id)}}
    };

    if(isUnavailable(ev)){
      return {
        ...base,
        start:{date:ev.date},
        end:{date:addDaysISO(ev.date,1)},
        transparency:'opaque'
      };
    }

    const startTime=ev.heure_arrivee||ev.heure_debut;
    const endTime=ev.heure_fin;
    if(!startTime || !endTime){
      const e=new Error('Heure d’arrivée/début ou heure de fin manquante.');
      e.code='MISSING_TIME';
      throw e;
    }

    let endDate=ev.date;
    if(endTime<=startTime)endDate=addDaysISO(ev.date,1);

    return {
      ...base,
      location:ev.adresse||'',
      start:{dateTime:`${ev.date}T${startTime}:00`,timeZone:TZ},
      end:{dateTime:`${endDate}T${endTime}:00`,timeZone:TZ},
      reminders:{
        useDefault:false,
        overrides:[
          {method:'popup',minutes:1440},
          {method:'popup',minutes:120}
        ]
      },
      transparency:'opaque'
    };
  }

  async function findExistingByLocalId(localId){
    const cid=encodeURIComponent(CALENDAR_ID);
    const prop=encodeURIComponent(`djPlannerId=${localId}`);
    const data=await api(`/calendars/${cid}/events?privateExtendedProperty=${prop}&maxResults=1&showDeleted=false&singleEvents=true`);
    return data?.items?.[0]||null;
  }

  async function syncRecord(ev,saveFn){
    let current={...ev};

    if(shouldDelete(current)){
      try{
        await deleteRemoteNow(current.google_event_id);
        current.google_event_id='';
        current.google_sync_status='deleted';
        current.google_sync_error='';
        current.google_last_sync=new Date().toISOString();
        await saveFn(current);
        return current;
      }catch(err){
        current.google_sync_status='pending_delete';
        current.google_sync_error=err.message||String(err);
        await saveFn(current);
        throw err;
      }
    }

    if(!shouldUpsert(current))return current;

    let body;
    try{body=payloadFor(current)}
    catch(err){
      current.google_sync_status='needs_data';
      current.google_sync_error=err.message||String(err);
      await saveFn(current);
      return current;
    }

    try{
      const cid=encodeURIComponent(CALENDAR_ID);
      let remoteId=current.google_event_id||'';

      if(!remoteId){
        const existing=await findExistingByLocalId(current.id);
        if(existing?.id)remoteId=existing.id;
      }

      let remote;
      if(remoteId){
        try{
          remote=await api(`/calendars/${cid}/events/${encodeURIComponent(remoteId)}`,{
            method:'PATCH',
            body:JSON.stringify(body)
          });
        }catch(err){
          if(err.httpStatus!==404 && err.httpStatus!==410)throw err;
          remote=null;
        }
      }

      if(!remote){
        remote=await api(`/calendars/${cid}/events`,{
          method:'POST',
          body:JSON.stringify(body)
        });
      }

      current.google_event_id=remote?.id||remoteId;
      current.google_sync_status='synced';
      current.google_sync_error='';
      current.google_last_sync=new Date().toISOString();
      await saveFn(current);
      return current;
    }catch(err){
      current.google_sync_status=err.code==='AUTH_REQUIRED'?'pending':'error';
      current.google_sync_error=err.message||String(err);
      await saveFn(current);
      throw err;
    }
  }

  function prepareForLocalSave(ev,previous=null){
    const out={...ev};
    if(previous){
      out.google_event_id=previous.google_event_id||'';
      out.google_last_sync=previous.google_last_sync||'';
      out.google_sync_error=previous.google_sync_error||'';
      out.google_sync_status=previous.google_sync_status||'';
    }else{
      out.google_event_id=out.google_event_id||'';
      out.google_last_sync=out.google_last_sync||'';
      out.google_sync_error=out.google_sync_error||'';
      out.google_sync_status=out.google_sync_status||'';
    }

    if(shouldDelete(out)){
      out.google_sync_status='pending_delete';
    }else if(shouldUpsert(out)){
      out.google_sync_status='pending';
    }
    return out;
  }

  function pendingCount(events){
    const pendingRecords=(events||[]).filter(ev=>{
      if(shouldDelete(ev))return true;
      if(!shouldUpsert(ev))return false;
      return !ev.google_event_id || !['synced','needs_data'].includes(ev.google_sync_status);
    }).length;
    return pendingRecords+getDeleteQueue().length;
  }

  async function syncAll(events,saveFn){
    if(!isConnected()){
      const e=new Error('Reconnecte Google Calendar avant de synchroniser.');
      e.code='AUTH_REQUIRED';
      throw e;
    }
    const deletedResult=await flushDeleteQueue();
    let synced=0,needsData=0,errors=0;

    for(const ev of events||[]){
      if(!needsSync(ev))continue;
      try{
        const result=await syncRecord(ev,saveFn);
        if(result.google_sync_status==='synced' || result.google_sync_status==='deleted')synced++;
        if(result.google_sync_status==='needs_data')needsData++;
      }catch(err){
        errors++;
        if(err.code==='AUTH_REQUIRED')break;
      }
    }
    return{synced,needsData,errors,deleted:deletedResult.deleted,remainingDeletes:deletedResult.remaining};
  }

  window.DJGoogleSync={
    connect,
    isConnected,
    wasAuthorized,
    clearToken,
    testCalendar,
    queueDelete,
    flushDeleteQueue,
    deleteRemoteNow,
    syncRecord,
    syncAll,
    prepareForLocalSave,
    pendingCount,
    needsSync,
    targetCalendarId:CALENDAR_ID,
    expectedAccount:EXPECTED_ACCOUNT
  };
})();
