/* Stage audio capture controller. Only the extension action popup can start a session. */
(()=>{
 'use strict';
 const START='stage-capture-start',STOP='stage-capture-stop',STATUS='stage-capture-status',FRAME='stage-offscreen-frame',END='stage-offscreen-ended',OFF='capture-offscreen.html';
 const types=new Set([START,STOP,STATUS,FRAME,END]);
 let current=null,intent=null,chain=Promise.resolve(),recovery=null;
 const api=()=>Boolean(chrome.tabCapture?.getMediaStreamId&&chrome.offscreen?.createDocument&&chrome.runtime?.getContexts&&chrome.tabs?.query);
 const idOk=id=>Number.isSafeInteger(id)&&id>=0;
 function site(raw){try{const u=new URL(raw);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/^music\.yandex\.(ru|com|kz|by|uz)$/.test(u.hostname)}catch{return false}}
 const own=s=>s?.id===chrome.runtime.id&&!s.tab;
 const fromPopup=s=>own(s)&&s.url===chrome.runtime.getURL('popup.html');
 const fromPage=s=>s?.id===chrome.runtime.id&&idOk(s.tab?.id)&&s.frameId===0&&site(s.url);
 const fromOffscreen=s=>own(s)&&s.url===chrome.runtime.getURL(OFF)&&typeof s.documentId==='string';
 const tokenOk=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(s);
 function result(ok,tabId,error){const r={ok,active:!!(current?.phase==='active'&&!current.cancelled&&current.tabId===tabId),tabId:idOk(tabId)?tabId:null};if(error)r.error=error;return r}
 function bounded(promise,ms){let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Истекло время ожидания захвата')),ms)})]).finally(()=>clearTimeout(timer))}
 function queue(fn){const job=chain.then(fn,fn);chain=job.catch(()=>{});return job}
 function request(type,extra={}){return bounded(chrome.runtime.sendMessage({type:'stage-offscreen-'+type,target:'stage-offscreen',...extra}),type==='start'?10000:2500)}
 async function context(){const list=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL(OFF)]});return list.find(c=>c.contextType==='OFFSCREEN_DOCUMENT'&&c.documentUrl===chrome.runtime.getURL(OFF)&&typeof c.documentId==='string')||null}
 async function notify(tabId,bins=[],energy=0,active=false){try{const reply=await bounded(chrome.tabs.sendMessage(tabId,{type:'stage-spectrum',bins,energy,active}),1500);return !active||reply?.ok===true}catch{return false}}
 async function closeDoc(){try{if(await context())await chrome.offscreen.closeDocument()}catch{}}
 async function dispose(record){
   if(record&&current===record)current=null;
   if(record){record.cancelled=true;try{await request('stop',{tabId:record.tabId,sessionId:record.sessionId})}catch{}}
   else{try{await request('stop')}catch{}}
   await closeDoc();if(record)await notify(record.tabId)
 }
 function recover(){
   if(recovery)return recovery;
   recovery=(async()=>{
      const ctx=await context();if(!ctx)return;
      try{
        const status=await request('status');
        if(!status?.ok||!status.active||!idOk(status.tabId)||!tokenOk(status.sessionId))throw Error('orphan');
        const tab=await chrome.tabs.get(status.tabId),captures=await chrome.tabCapture.getCapturedTabs();await validActive(status.tabId);
        if(!site(tab?.url)||tab.mutedInfo?.muted||!captures.some(c=>c.tabId===status.tabId&&c.status==='active'))throw Error('orphan');
        current={tabId:status.tabId,sessionId:status.sessionId,documentId:ctx.documentId,phase:'active',cancelled:false,lastFrame:0};
      }catch{await dispose(null)}
   })().catch(()=>{});return recovery
 }
 function cancelled(tabId){
   if(intent?.tabId===tabId)intent.cancelled=true;
   if(current?.tabId===tabId&&!current.cancelled){current.cancelled=true;const c=current;
     // Interrupt a pending getUserMedia immediately; the serialized cleanup still owns closing the document.
     if(c.documentId)request('stop',{tabId:c.tabId,sessionId:c.sessionId}).catch(()=>{})
   }
 }
 function stop(tabId){cancelled(tabId);return queue(async()=>{await recover();if(current?.tabId===tabId)await dispose(current);return result(true,tabId)})}
 async function validActive(tabId){
   const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
   if(tab?.id!==tabId||!site(tab.url))throw Error('Открой активную вкладку Яндекс Музыки');
   if(tab.mutedInfo?.muted)throw Error('Сначала включи звук вкладки');
   return tab
 }
 function start(tabId){
   if(intent)return Promise.resolve(result(false,tabId,'Захват уже запускается'));
   const job={tabId,cancelled:false};intent=job;
   return queue(async()=>{
      let record=null;
      try{
        await recover();await validActive(tabId);if(job.cancelled)throw Error('Захват отменён');
        if(current?.tabId===tabId&&current.phase==='active'&&!current.cancelled)return result(true,tabId);
        if(current)await dispose(current);if(job.cancelled)throw Error('Захват отменён');
        record={tabId,sessionId:crypto.randomUUID(),documentId:null,phase:'starting',cancelled:false,lastFrame:0};current=record;
        let ctx=await context();
        if(!ctx){await chrome.offscreen.createDocument({url:OFF,reasons:['USER_MEDIA'],justification:'Local audio spectrum analysis of the user-selected music tab; preserve audible playback'});ctx=await context()}
        if(!ctx)throw Error('Не удалось открыть аудиопроцесс');record.documentId=ctx.documentId;
        if(job.cancelled||record.cancelled)throw Error('Захват отменён');await validActive(tabId);
        const streamId=await bounded(chrome.tabCapture.getMediaStreamId({targetTabId:tabId}),5000);
        if(job.cancelled||record.cancelled)throw Error('Захват отменён');
        if(typeof streamId!=='string'||!streamId)throw Error('Нет доступа к аудио вкладки');
        const answer=await request('start',{tabId,sessionId:record.sessionId,streamId});
        if(!answer?.ok||!answer.active||answer.sessionId!==record.sessionId||answer.tabId!==tabId)throw Error(answer?.error||'Не удалось получить аудио вкладки');
        if(job.cancelled||record.cancelled)throw Error('Захват отменён');await validActive(tabId);
        if(job.cancelled||record.cancelled)throw Error('Захват отменён');record.phase='active';return result(true,tabId);
      }catch(e){if(record)await dispose(record);return result(false,tabId,String(e?.message||e).slice(0,240))}
      finally{if(intent===job)intent=null}
   })
 }
 const clamp=x=>typeof x==='number'&&Number.isFinite(x)?Math.max(0,Math.min(1,x)):0;
 async function spectrum(msg,sender){
   await recover();const c=current;
   if(!c||c.cancelled||c.tabId!==msg.tabId||c.sessionId!==msg.sessionId||c.documentId!==sender.documentId)return {ok:false};
   if(msg.type===END){stop(c.tabId).catch(()=>{});return {ok:true}}
   if(c.phase!=='active')return {ok:true};
   const now=Date.now();if(now-c.lastFrame<40)return {ok:true};c.lastFrame=now;
   const bins=Array.isArray(msg.bins)?msg.bins.slice(0,48).map(clamp):[];
   if(!await notify(c.tabId,bins,clamp(msg.energy),true)){stop(c.tabId).catch(()=>{});return {ok:false}}
   return {ok:true}
 }
 function handle(msg,sender,send){
   if(!msg||!types.has(msg.type))return false;
   if(!api()){send(result(false,msg.tabId,'Для захвата нужен Chrome 116 или новее'));return false}
   let work;
   if(msg.type===FRAME||msg.type===END){
     if(!fromOffscreen(sender)||msg.target!=='stage-worker'){send({ok:false});return false}work=spectrum(msg,sender)
   }else{
     const popup=fromPopup(sender),page=fromPage(sender),tabId=popup?msg.tabId:sender?.tab?.id;
     if(!idOk(tabId)||(!popup&&!(page&&msg.type===STOP&&(msg.tabId===undefined||msg.tabId===tabId)))){send(result(false,tabId,'Недопустимый запрос захвата'));return false}
     if(msg.type===START)work=start(tabId);
     else if(msg.type===STOP)work=stop(tabId);
     else work=queue(async()=>{await recover();return result(true,tabId)})
   }
   work.then(send,()=>send(result(false,msg.tabId,'Не удалось выполнить захват')));return true
 }
 function eventStop(tabId){if(!api()||!idOk(tabId))return;stop(tabId).catch(()=>{})}
 chrome.tabs?.onRemoved?.addListener(eventStop);
 chrome.tabs?.onUpdated?.addListener((id,changes)=>{if(changes?.status==='loading'||(typeof changes?.url==='string'&&!site(changes.url))||changes?.mutedInfo?.muted===true)eventStop(id)});
 chrome.tabCapture?.onStatusChanged?.addListener(info=>{if(info?.status==='stopped'||info?.status==='error')eventStop(info.tabId)});
 function stopAllExcept(allowedTab){
   if(!api())return;
   if(intent&&intent.tabId!==allowedTab)eventStop(intent.tabId);
   if(current&&current.tabId!==allowedTab)eventStop(current.tabId);
   // On a restarted worker the offscreen session may exist but not be in memory yet.
   if(!current&&!intent)queue(async()=>{await recover();if(current&&current.tabId!==allowedTab)await dispose(current)}).catch(()=>{})
 }
 chrome.tabs?.onActivated?.addListener(info=>{if(idOk(info?.tabId))stopAllExcept(info.tabId)});
 chrome.windows?.onFocusChanged?.addListener(windowId=>{if(idOk(windowId)&&api())chrome.tabs.query({active:true,windowId}).then(tabs=>{if(idOk(tabs?.[0]?.id))stopAllExcept(tabs[0].id)}).catch(()=>{})});
 chrome.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes?.themeEnabled&&changes.themeEnabled.newValue!==true)stopAllExcept(null)});
 globalThis.FKStageCapture=Object.freeze({handle,owns:msg=>typeof msg?.type==='string'&&msg.type.startsWith('stage-')});
})();
