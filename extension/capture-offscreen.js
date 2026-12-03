/* Hidden audio-only tab processor. No recording, raw audio storage or network output. */
(()=>{
 'use strict';
 const N=48,INTERVAL=50;
 let session=null;
 const idOk=id=>Number.isSafeInteger(id)&&id>=0;
 const tokenOk=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(s);
 const trusted=s=>s?.id===chrome.runtime.id&&!s.tab&&(!s.url||s.url===chrome.runtime.getURL('worker.js'));
 function status(ok=true,error=''){
   const r={ok,active:session?.phase==='active',tabId:session?.tabId??null,sessionId:session?.sessionId??null};if(error)r.error=error;return r
 }
 function bounded(promise,ms){let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Истекло время аудиозапуска')),ms)})]).finally(()=>clearTimeout(timer))}
 function stopTracks(stream){try{for(const t of stream?.getTracks()||[])t.stop()}catch{}}
 function release(c){
   if(!c)return;if(session===c)session=null;c.cancelled=true;
   if(c.timer!==null){clearInterval(c.timer);c.timer=null}
   for(const t of c.stream?.getTracks()||[]){try{if(c.ended)t.removeEventListener('ended',c.ended);t.stop()}catch{}}
   try{c.source?.disconnect()}catch{}try{c.analyser?.disconnect()}catch{}
   try{c.context?.close().catch(()=>{})}catch{}
 }
 function send(c,type,data={}){return chrome.runtime.sendMessage({type:'stage-offscreen-'+type,target:'stage-worker',tabId:c.tabId,sessionId:c.sessionId,...data})}
 function terminate(c){if(session!==c)return;release(c);try{send(c,'ended').catch(()=>{})}catch{}}
 function bands(c){
   const n=c.analyser.frequencyBinCount,rate=c.context.sampleRate||48000,fft=c.analyser.fftSize||1024;
   const lo=Math.max(1,Math.floor(40*fft/rate)),hi=Math.max(lo+1,Math.min(n-1,Math.floor(16000*fft/rate)));
   return Array.from({length:N},(_,i)=>{const a=Math.min(n-1,Math.floor(lo*Math.pow(hi/lo,i/N))),b=Math.min(n,Math.max(a+1,Math.ceil(lo*Math.pow(hi/lo,(i+1)/N))));return [a,b]})
 }
 function tick(c){
   if(session!==c||c.cancelled||c.phase!=='active')return;
   if(Date.now()-c.ack>5000){terminate(c);return} // fails closed if the worker/tab stops acknowledging
   if(c.sending)return;c.sending=true;
   try{
     c.analyser.getByteFrequencyData(c.values);
     let sum=0;const bins=c.bands.map(([a,b])=>{let sq=0;for(let i=a;i<b;i++){const value=(c.values[i]||0)/255;sq+=value*value}const v=Math.min(1,Math.sqrt(sq/Math.max(1,b-a)));sum+=v*v;return Math.round(v*1000)/1000});
     const energy=Math.round(Math.sqrt(sum/N)*1000)/1000;
     Promise.resolve(send(c,'frame',{bins,energy})).then(answer=>{if(session!==c)return;if(answer?.ok)c.ack=Date.now();else if(answer?.ok===false)terminate(c)},()=>{}).finally(()=>{c.sending=false});
   }catch{c.sending=false;terminate(c)}
 }
 async function start(msg){
   if(!idOk(msg.tabId)||!tokenOk(msg.sessionId)||typeof msg.streamId!=='string'||!msg.streamId||msg.streamId.length>4096)return status(false,'Некорректный запрос аудио');
   if(session)release(session);
   const c={tabId:msg.tabId,sessionId:msg.sessionId,phase:'starting',cancelled:false,stream:null,context:null,source:null,analyser:null,timer:null,ack:Date.now(),sending:false,ended:null};session=c;
   try{
     // Tab stream ID only. No default input device, screen or camera request.
     const media=navigator.mediaDevices.getUserMedia({audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:msg.streamId}},video:false});
     // Even if cancelled/timed out, a later resolved stream must be stopped immediately.
     media.then(stream=>{if(session!==c||c.cancelled)stopTracks(stream)},()=>{});
     const stream=await bounded(media,6000);if(session!==c||c.cancelled){stopTracks(stream);return status(false,'Захват отменён')}
     c.stream=stream;const tracks=stream.getAudioTracks();if(!tracks.length||tracks.some(t=>t.readyState==='ended'))throw Error('Аудиопоток недоступен');
     c.ended=()=>terminate(c);for(const t of tracks)t.addEventListener('ended',c.ended);
     const output=c.context=new AudioContext(),source=c.source=output.createMediaStreamSource(stream),analyser=c.analyser=output.createAnalyser();
     analyser.fftSize=1024;analyser.smoothingTimeConstant=.72;analyser.minDecibels=-90;analyser.maxDecibels=-15;
     // Chrome suppresses original tab audio while captured, so restore it immediately.
     source.connect(output.destination);source.connect(analyser);
     if(output.state!=='running')await bounded(output.resume(),2600);
     if(session!==c||c.cancelled)return status(false,'Захват отменён');
     if(output.state!=='running')throw Error('Не удалось включить вывод звука');
     c.values=new Uint8Array(analyser.frequencyBinCount);c.bands=bands(c);c.phase='active';c.ack=Date.now();c.timer=setInterval(()=>tick(c),INTERVAL);
     return status();
   }catch(e){if(session===c)release(c);return status(false,String(e?.message||e).slice(0,200))}
 }
 chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
   if(msg?.target!=='stage-offscreen'||!trusted(sender))return false;
   if(msg.type==='stage-offscreen-status'){respond(status());return false}
   if(msg.type==='stage-offscreen-stop'){
     if(session&&(msg.sessionId===undefined||(session.sessionId===msg.sessionId&&session.tabId===msg.tabId)))release(session);
     respond(status());return false
   }
   if(msg.type==='stage-offscreen-start'){start(msg).then(respond,()=>respond(status(false,'Ошибка захвата')));return true}
   return false
 });
 window.addEventListener('pagehide',()=>release(session));
})();
