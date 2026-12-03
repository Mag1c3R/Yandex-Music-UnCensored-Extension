/* MAIN world: адаптер webpack-ресурса веб-плеера. Нативные ошибки не подавляются. */
(()=>{
  'use strict';
  const C=globalThis.FKBrowserCore;if(!C||window.__fkBrowserInstalled)return;
  Object.defineProperty(window,'__fkBrowserInstalled',{value:true});
  const channel='fk-browser-v1', origin=location.origin;
  let catalog=new Set(), synthetic=new Set(), enabled=false, generation=0, seq=0, req=null, scans=0, hooked=0;
  const primary=new Map();
  const waiting=new Map(), pendingAudio=new Map(), blobs=new Map(), inspected=new WeakSet(), patched=new WeakSet();
  const LIFE=15*60*1000, MAX_BLOBS=4, HARD_BLOBS=8, BLOB_GRACE=4000;
  function post(type,data={}){window.postMessage({channel,side:'page',type,...data},origin)}
  function reset(){stopFallback();primary.clear();generation++;for(const x of waiting.values()){clearTimeout(x.timer);x.finish(null)}waiting.clear();pendingAudio.clear();
    for(const [id,x] of blobs){if(pinned(x.url)){x.time=0;continue}URL.revokeObjectURL(x.url);blobs.delete(id)}
  }
  function prune(protectedUrl=''){
    for(const [id,x] of blobs){if(x.url!==protectedUrl&&Date.now()-x.time>LIFE&&!pinned(x.url)){URL.revokeObjectURL(x.url);blobs.delete(id)}}
    for(const [id,x] of blobs){if(blobs.size<=MAX_BLOBS)break;if(x.url!==protectedUrl&&Date.now()-x.time>BLOB_GRACE&&!pinned(x.url)){URL.revokeObjectURL(x.url);blobs.delete(id)}}
    for(const [id,x] of primary){if(Date.now()-x.time>LIFE&&!pinned(x.url))primary.delete(id)}
  }
  function isSynthetic(id){return synthetic.has(id)||/^6000000\d{8}$/.test(id)}
  function nativeId(id){return !!id&&catalog.has(id)&&!isSynthetic(id)}
  function rememberPrimary(id,url,kind){primary.set(id,{url,kind,time:Date.now(),active:trackInBar()?.id===id});while(primary.size>50)primary.delete(primary.keys().next().value)}
  window.addEventListener('message',e=>{
    const d=e.data;if(e.source!==window||e.origin!==origin||d?.channel!==channel)return;
    if(d.side==='page'&&d.type==='pause-native'){pauseNative();return}
    if(d.side!=='extension')return;
    if(d.type==='catalog'){
      const was=enabled;enabled=d.enabled===true;
      const next=new Set(Array.isArray(d.ids)?d.ids.filter(x=>typeof x==='string'&&/^\d{1,20}$/.test(x)).slice(0,30000):[]);
      synthetic=new Set(Array.isArray(d.syntheticIds)?d.syntheticIds.filter(x=>typeof x==='string'&&/^\d{1,20}$/.test(x)).slice(0,30000):[]);
      if(was&&!enabled)reset();else {
        if(fallback&&!next.has(fallback.id))stopFallback();
        for(const [id,x] of blobs){if(!next.has(id)&&!pinned(x.url)){URL.revokeObjectURL(x.url);blobs.delete(id)}}
      }
      catalog=next;if(fallback&&!nativeId(fallback.id))stopFallback();scheduleFallback(0);return
    }
    if(d.type==='audio'){
      const w=waiting.get(d.token);if(!w)return;waiting.delete(d.token);clearTimeout(w.timer);
      if(!enabled||w.gen!==generation||!catalog.has(w.id)||!d.ok||d.mime!=='audio/mpeg'||typeof d.base64!=='string'||d.base64.length>34*1024*1024){w.finish(null);return}
      try{const raw=atob(d.base64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);if(!C.audioType(bytes)){w.finish(null);return}const url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));blobs.set(w.id,{url,time:Date.now()});prune(url);w.finish(url)}catch{w.finish(null)}
    }
  });
  function replacement(id){
    if(!enabled||!catalog.has(id))return Promise.resolve(null);
    const cached=blobs.get(id);if(cached){cached.time=Date.now();blobs.delete(id);blobs.set(id,cached);return Promise.resolve(cached.url)}
    if(pendingAudio.has(id))return pendingAudio.get(id);
    prune();if(waiting.size>=2||blobs.size+waiting.size>=HARD_BLOBS)return Promise.resolve(null);
    const token='fk'+Date.now()+'x'+(++seq),gen=generation;
    const job=new Promise(finish=>{const timer=setTimeout(()=>{waiting.delete(token);finish(null)},7500);waiting.set(token,{finish,timer,id,gen});post('audio',{id,token})});
    pendingAudio.set(id,job);job.finally(()=>{if(pendingAudio.get(id)===job)pendingAudio.delete(id)});return job;
  }
  function patch(proto){
    if(!proto||patched.has(proto)||typeof proto.getFileInfo!=='function')return;
    const native=proto.getFileInfo, originalBatch=proto.getFileInfoBatch;
    const single=async function(...args){
      const o=await Reflect.apply(native,this,args);const key=C.id(args[0]?.trackId);const f=C.infoField(o);
      if(!enabled||!nativeId(key)||!f||!C.isPlayable(o[f],key))return o;
      try{const url=await replacement(key);if(!enabled||!nativeId(key)||!url)return o;const result=C.replaceSingle(o,key,url);if(result!==o)rememberPrimary(key,url,'single');return result}catch{return o}
    };
    try{proto.getFileInfo=single;if(proto.getFileInfo!==single)return;patched.add(proto);hooked++}catch{return}
    if(typeof originalBatch==='function'){
      try{proto.getFileInfoBatch=async function(...args){
        const o=await Reflect.apply(originalBatch,this,args);const f=C.batchField(o);
        if(!enabled||!f)return o;
        const keys=[...new Set(o[f].map(x=>C.id(x?.trackId)).filter(nativeId))].slice(0,2);
        if(keys.length===0)return o;
        try{const pairs=await Promise.all(keys.map(async k=>[k,await replacement(k)]));const map=new Map(pairs.filter(([k,v])=>v&&enabled&&nativeId(k)));const result=C.replaceBatch(o,map);
          const outField=C.batchField(result);if(result!==o&&outField)for(const item of result[outField]||[]){
            const id=C.id(item?.trackId),url=map.get(id);if(url&&(item?.url===url||item?.urls?.includes?.(url)))rememberPrimary(id,url,'batch')
          }return result}catch{return o}
      }}catch{}
    }
  }
  function examine(value){try{if(typeof value==='function'){patch(value.prototype);return}if(value&&typeof value==='object')for(const v of Object.values(value))if(typeof v==='function')patch(v.prototype)}catch{}}
  function findRuntime(){
    const chunks=window.webpackChunk_N_E;
    if(!req&&Array.isArray(chunks)&&typeof chunks.push==='function'&&chunks.push!==Array.prototype.push){
      try{const length=chunks.length;chunks.push([[Symbol('fk-browser-runtime')],{},r=>{req=r}]);if(chunks.length>length)chunks.pop()}catch{}
    }
    if(!req?.m)return;
    for(const [key,factory] of Object.entries(req.m)){
      if(typeof factory!=='function'||inspected.has(factory))continue;
      if(!/get-file-info|resources\/v2\/file-info|getFileInfoBatch/.test(String(factory))){inspected.add(factory);continue}
      try{examine(req(key));inspected.add(factory)}catch{}
    }
  }
  // A second path for sites that no longer consume the webpack resource we patch:
  // let the native player keep its state and mirror it to a local MP3, only after an exact ID match.
  const mediaProto=globalThis.HTMLMediaElement?.prototype;
  const hasMedia=!!(mediaProto&&typeof mediaProto.play==='function'&&typeof mediaProto.pause==='function'&&globalThis.document?.querySelectorAll);
  const originalPlay=hasMedia?mediaProto.play:null,originalPause=hasMedia?mediaProto.pause:null;
  const mediaSeen=new Map(),eventSeen=new WeakSet(),ownedAudio=new WeakSet(),failed=new Map();
  let fallback=null,candidate=null,fallbackTimer=null;
  function siteMedia(m){return !!m&&String(m.tagName).toUpperCase()==='AUDIO'&&!ownedAudio.has(m)&&!m.dataset?.fkRestored}
  function sourceOf(m){try{return String(m?.currentSrc||m?.src||'')}catch{return ''}}
  function playing(m){return siteMedia(m)&&!m.paused&&!m.ended}
  function trackMedia(m){
    if(!siteMedia(m))return;
    mediaSeen.delete(m);mediaSeen.set(m,Date.now());
    if(!eventSeen.has(m)){
      eventSeen.add(m);
      try{for(const t of ['pause','playing','seeking','seeked','volumechange','ratechange','ended','emptied','error'])m.addEventListener(t,()=>{if(fallback?.native===m||enabled)scheduleFallback(0)})}catch{}
    }
    while(mediaSeen.size>16){const old=mediaSeen.keys().next().value;if(old===fallback?.native){mediaSeen.delete(old);mediaSeen.set(old,Date.now());continue}mediaSeen.delete(old)}
  }
  function discoverMedia(){
    if(!hasMedia)return;
    try{let count=0;for(const m of document.querySelectorAll('audio')){if(count++>=20)break;if(siteMedia(m)&&(!m.paused||mediaSeen.has(m)))trackMedia(m)}}catch{}
  }
  function pauseNative(){
    if(!hasMedia)return;
    stopFallback();discoverMedia();for(const m of mediaSeen.keys())if(playing(m)){try{Reflect.apply(originalPause,m,[])}catch{}}
  }
  function announceNative(m){
    if(!siteMedia(m))return;trackMedia(m);
    // Sent only when a site audio is about to play; the restore panel can pause its separate audio.
    post('native-started');scheduleFallback(0)
  }
  function installMediaWatcher(){
    if(!hasMedia)return;
    try{mediaProto.play=function(...args){
      if(!siteMedia(this))return Reflect.apply(originalPlay,this,args);
      trackMedia(this);
      const result=Reflect.apply(originalPlay,this,args);
      if(result&&typeof result.then==='function'){result.then(()=>{if(playing(this))announceNative(this)},()=>{});}
      else if(playing(this))announceNative(this);
      return result
    }}catch{}
    try{document.addEventListener('play',e=>{if(siteMedia(e.target)){trackMedia(e.target);announceNative(e.target)}},true)}catch{}
  }
  function normalized(s){return String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
  function trackInBar(){
    if(!hasMedia)return null;
    // Never use links elsewhere on the page (album lists, search results, URL etc.).
    const selector='[class*="PlayerBar"], [class*="playerBar"], [class*="PlayerControls"], [class*="player-controls"], [data-testid="player" i], [data-testid="player-bar" i], [data-testid="player-controls" i], [data-test-id="player-bar" i]';
    const identities=new Map();
    try{
      let barCount=0;for(const bar of document.querySelectorAll(selector)){
        if(barCount++>=32)break;
        if(bar.hidden||bar.isConnected===false||bar.getAttribute?.('aria-hidden')==='true')continue;
        if(typeof bar.getClientRects==='function'&&!bar.getClientRects().length)continue;
        let linkCount=0;for(const link of bar.querySelectorAll('a[href]')){
          if(linkCount++>=20)break;
          let url;try{url=new URL(link.href||link.getAttribute?.('href'),origin)}catch{continue}
          if(url.origin!==origin)continue;
          const id= /^\/(?:album\/\d+\/)?track\/(\d{1,20})\/?$/.exec(url.pathname)?.[1];if(!id)continue;
          let titles=identities.get(id);if(!titles){titles=new Set();identities.set(id,titles)}
          for(const label of [link.textContent,link.getAttribute?.('title'),link.getAttribute?.('aria-label')]){const n=normalized(label);if(n)titles.add(n)}
        }
      }
      if(identities.size!==1)return null;
      const [id,titles]=identities.entries().next().value;
      const metadata=normalized(globalThis.navigator?.mediaSession?.metadata?.title);
      if(metadata&&titles.size&&!titles.has(metadata))return null;
      return {id,title:metadata||[...titles][0]||''}
    }catch{return null}
  }
  function activeNative(){
    discoverMedia();let selected=null;
    for(const m of mediaSeen.keys())if(playing(m)&&sourceOf(m)){
      if(selected&&selected!==m)return null;selected=m
    }
    return selected
  }
  function pinned(url){
    if(fallback?.url===url)return true;
    for(const m of mediaSeen.keys())if(!m.ended&&sourceOf(m)===url)return true;
    return false
  }
  function primaryActive(id,m){
    const src=sourceOf(m),r=primary.get(id);
    // Batch results may merely have been prefetched: suppress shadow only for an exact URL.
    // A single result requested while the identified track is current also gives weak protection
    // against duplicating a just-returned replacement; the grace period is short to avoid a dead path.
    return !!(r&&(r.url===src||(r.kind==='single'&&r.active&&Date.now()-r.time<4000)))
  }
  function sameNative(s,requirePlaying=false){
    return enabled&&nativeId(s.id)&&trackInBar()?.id===s.id&&siteMedia(s.native)&&!s.native.ended&&sourceOf(s.native)===s.src&&(!requirePlaying||!s.native.paused)&&!primaryActive(s.id,s.native)
  }
  function rememberFailure(s){
    failed.set(s.id+'|'+s.src,Date.now());while(failed.size>16)failed.delete(failed.keys().next().value)
  }
  function stopFallback(s=fallback){
    if(!s||s!==fallback)return;
    fallback=null;candidate=null;
    try{if(s.audio){Reflect.apply(originalPause,s.audio,[]);s.audio.removeAttribute?.('src');s.audio.load?.()}}catch{}
    try{if(s.ownsMute)s.native.muted=s.originalMuted}catch{}
    s.ownsMute=false;
  }
  function mirrorPosition(s,force=false){
    const t=Number(s.native.currentTime),d=Number(s.audio.duration);
    if(!Number.isFinite(t)||t<0)return true;
    if(Number.isFinite(d)&&d>0&&t>=d-.06)return false;
    if(force||Math.abs(Number(s.audio.currentTime)-t)>.75){try{s.audio.currentTime=t}catch{if(force)return false}}
    return true
  }
  function mirrorControls(s){
    const v=s.native.volume,r=s.native.playbackRate;
    if(Number.isFinite(v)&&v>=0&&v<=1&&s.audio.volume!==v)s.audio.volume=v;
    if(Number.isFinite(r)&&r>0&&s.audio.playbackRate!==r){try{s.audio.playbackRate=r}catch{}}
  }
  function fail(s){if(s!==fallback)return;rememberFailure(s);stopFallback(s);scheduleFallback(500)}
  async function beginFallback(c){
    const s={id:c.id,native:c.native,src:c.src,audio:null,url:null,ownsMute:false,active:false,restarting:false};
    fallback=s;
    let url;try{url=await replacement(s.id)}catch{}
    if(s!==fallback)return;
    if(!sameNative(s,true)||activeNative()!==s.native){stopFallback(s);return}
    if(!url){fail(s);return}
    try{
      const a=document.createElement('audio');s.audio=a;s.url=url;ownedAudio.add(a);if(a.dataset)a.dataset.fkRestored='true';
      a.preload='auto';a.src=url;a.muted=true;mirrorControls(s);
      // A replacement may not seek until metadata loads. During loading it is always silent.
      try{a.addEventListener('loadedmetadata',()=>{if(s===fallback&&!mirrorPosition(s,true))fail(s)});a.addEventListener('error',()=>fail(s));a.addEventListener('ended',()=>fail(s))}catch{}
      try{mirrorPosition(s,true)}catch{}
      await Reflect.apply(originalPlay,a,[]);
      if(s!==fallback)return;
      if(a.paused||a.ended||!sameNative(s,true)||activeNative()!==s.native){stopFallback(s);return}
      if(!mirrorPosition(s,true)){fail(s);return}
      // Until play has actually resolved successfully, we never mute or pause the site's audio.
      s.originalMuted=!!s.native.muted;s.ownsMute=true;s.native.muted=true;
      a.muted=s.originalMuted;s.active=true;scheduleFallback(0)
    }catch{fail(s)}
  }
  function syncFallback(s){
    if(!sameNative(s)){stopFallback(s);return}
    const m=activeNative();
    if((!s.native.paused&&m!==s.native)||(m&&m!==s.native)){stopFallback(s);return}
    if(!s.active)return;
    try{
      mirrorControls(s);
      // While we own native.muted, a site/user unmute means the desired audio is unmuted.
      if(!s.native.muted){s.originalMuted=false;s.native.muted=true}
      s.audio.muted=s.originalMuted;
      if(!mirrorPosition(s)){fail(s);return}
      if(s.native.paused){
        if(!s.audio.paused)Reflect.apply(originalPause,s.audio,[])
      }else if(s.audio.paused&&!s.restarting){
        s.restarting=true;
        Promise.resolve(Reflect.apply(originalPlay,s.audio,[])).then(()=>{s.restarting=false;if(s===fallback&&(!sameNative(s)||s.audio.paused))fail(s)},()=>{s.restarting=false;fail(s)})
      }
    }catch{fail(s)}
  }
  function fallbackTick(){
    if(!enabled){stopFallback();candidate=null;return}
    if(fallback){syncFallback(fallback);return}
    const m=activeNative();if(!m){candidate=null;return}
    const track=trackInBar();
    if(!track||!nativeId(track.id)||primaryActive(track.id,m)){candidate=null;return}
    const src=sourceOf(m);if(!src){candidate=null;return}
    const blockedAt=failed.get(track.id+'|'+src);if(blockedAt&&Date.now()-blockedAt<30_000){candidate=null;return}
    // Avoid a track with metadata or native source still changing during a transition.
    if(!candidate||candidate.id!==track.id||candidate.native!==m||candidate.src!==src||candidate.title!==track.title){candidate={...track,native:m,src,time:Date.now()};return}
    if(Date.now()-candidate.time>=450)void beginFallback(candidate)
  }
  function scheduleFallback(delay){
    if(!hasMedia)return;
    if(fallbackTimer!==null){if(delay!==0)return;clearTimeout(fallbackTimer)}
    fallbackTimer=setTimeout(()=>{fallbackTimer=null;try{fallbackTick()}catch{stopFallback()}scheduleFallback(fallback?250:enabled?600:2000)},delay)
  }
  installMediaWatcher();scheduleFallback(600);
  function tick(){try{if(enabled) findRuntime();prune()}catch{}scans++;setTimeout(tick,scans<50?200:2500)}
  post('hello');setTimeout(()=>post('hello'),1000);tick();
  Object.defineProperty(window,'__fkBrowserStatus',{value:()=>({enabled,count:catalog.size,hooked,pending:waiting.size,cached:blobs.size,fallback:fallback?.active?'playing':fallback?'loading':'idle'}),configurable:true});
})();
