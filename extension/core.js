/* Yandex-Music-UnCensored core — pure, dependency-free utilities. */
(function(root,factory){const v=factory();if(typeof module==='object'&&module.exports)module.exports=v;else Object.defineProperty(root,'FKBrowserCore',{value:v,configurable:true});})(globalThis,()=>{
  'use strict';
  const HOSTS=new Set(['raw.githubusercontent.com']);
  const ROOT=/^\/(?:Hazzz895\/FckCensorData|fcensor-data\/FkCensorData(?:_0[1-9]|_[1-9][0-9])?)\//;
  const AUDIO=/^\/(?:Hazzz895\/FckCensorData|fcensor-data\/FkCensorData_(?:0[1-9]|[1-9][0-9]))\/(?:refs\/heads\/)?main\/tracks\/\d{1,20}$/;
  const EXTRA_AUDIO=/^\/(?:seuyh\/FckCensorDataAdditional|kotzillac\/FckCensorData|d1343243423234\/FckCensorData|S4YN3X\/FkCensorData|artikl95-source\/FckCensorData)\/(?:refs\/heads\/)?main\/tracks\/\d{1,20}$/;
  // Third source: Mag1c3R/Yandex-Music-UnCensored-Tracks, tracks/<ID>.mp3 (listed by the Data repo's extra.json).
  const MINE=/^\/Mag1c3R\/Yandex-Music-UnCensored-Tracks\/(?:refs\/heads\/)?main\/tracks\/\d{1,20}\.mp3$/;
  const PROJECT_BASE='https://raw.githubusercontent.com/Mag1c3R/Yandex-Music-UnCensored-Data/refs/heads/main/';
  const PROJECT_FILES=/^(?:index\.json|catalog\.json|extra\.json|tracks\/[0-9]{1,20}(?:\.mp3)?)$/;
  const PROJECT_AUDIO=/^tracks\/[0-9]{1,20}(?:\.mp3)?$/;
  const synthetic=id=>/^6000000\d{8}$/.test(String(id));
  const id=v=>/^(\d{1,20})(?::\d{1,20})?$/.exec(String(v??''))?.[1]||'';
  function projectUrl(value,pattern=PROJECT_FILES){
    // The own repository must use a literal, canonical URL, not a normalized alias.
    try{return typeof value==='string'&&value.startsWith(PROJECT_BASE)&&new URL(value).href===value&&pattern.test(value.slice(PROJECT_BASE.length))}catch{return false}
  }
  function allowedUrl(value){try{if(projectUrl(value))return value;const u=new URL(value);return u.protocol==='https:'&&HOSTS.has(u.hostname)&&!u.username&&!u.password&&!u.port&&(ROOT.test(u.pathname)||EXTRA_AUDIO.test(u.pathname)||MINE.test(u.pathname))?u.href:null}catch{return null}}
  function legacyAudioUrl(value){try{const u=allowedUrl(value);if(!u)return false;const p=new URL(u);return (AUDIO.test(p.pathname)||EXTRA_AUDIO.test(p.pathname)||MINE.test(p.pathname))&&!p.search&&!p.hash}catch{return false}}
  function audioUrl(value){return projectUrl(value,PROJECT_AUDIO)||legacyAudioUrl(value)}
  function catalog(value){const map=new Map();const tracks=value?.tracks;if(!tracks||typeof tracks!=='object'||Array.isArray(tracks))return map;for(const [k,v] of Object.entries(tracks)){const key=id(k),url=allowedUrl(typeof v==='string'?v:v?.url);if(key&&url&&legacyAudioUrl(url)&&map.size<30000)map.set(key,url)}return map}
  function cleanText(v){return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,320):''}
  function artists(v){return cleanText(Array.isArray(v)?v.map(x=>typeof x==='string'?x:x?.name).filter(Boolean).join(', '):v)}
  function duration(v){const n=Number(v);return Number.isFinite(n)&&n>0&&n<=24*60*60*1000?Math.round(n):0}
  function record(key,url,meta={},d){return {id:key,url,title:cleanText(meta.title),artists:artists(meta.artists),durationMs:duration(d??meta.durationMs),synthetic:synthetic(key)}}
  const PROJECT_SOURCES=new Map([
    ['legacy','https://github.com/Hazzz895/FckCensorData'],
    ['v2','https://github.com/fcensor-data/FkCensorData']
  ]);
  const PROJECT_RIGHTS=new Set(['artist_permission','rightsholder_permission','permissive_license','public_domain']);
  const MAX_TRACKS=30000;
  const numericId=v=>typeof v==='string'&&/^[0-9]{1,20}$/.test(v)&&v===v.trim();
  const version=v=>typeof v==='string'&&/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/.test(v)&&v===v.trim();
  const fields=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
  const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TRACKS;
  const requireProject=(ok,message)=>{if(!ok)throw Error('Неверные данные проекта: '+message)};
  function projectIndex(value){
    requireProject(fields(value,['project','schemaVersion','version','counts','sources','tracks'])&&value.project==='Yandex-Music-UnCensored-Data'&&value.schemaVersion===1&&version(value.version),'формат индекса');
    requireProject(Array.isArray(value.tracks)&&value.tracks.length<=MAX_TRACKS,'число ID');
    requireProject(Array.isArray(value.sources)&&value.sources.length===PROJECT_SOURCES.size,'источники');
    const sources=new Map();
    for(const s of value.sources){
      requireProject(fields(s,['key','repository','count'])&&PROJECT_SOURCES.has(s.key)&&PROJECT_SOURCES.get(s.key)===s.repository&&!sources.has(s.key)&&count(s.count)&&s.count>0,'описание источника');
      sources.set(s.key,{declared:s.count,actual:0});
    }
    const ids=new Set();let localCount=0,overlap=0;
    for(const t of value.tracks){
      requireProject(fields(t,['id','kind','status','sources'])&&numericId(t.id)&&!ids.has(t.id)&&t.status==='pending_review','ID или статус');
      const local=synthetic(t.id);
      requireProject(t.kind===(local?'local_synthetic':'yandex_candidate'),'тип ID');
      requireProject(Array.isArray(t.sources)&&t.sources.length>=1&&t.sources.length<=sources.size&&new Set(t.sources).size===t.sources.length&&t.sources.every(s=>sources.has(s)),'источники ID');
      ids.add(t.id);if(local)localCount++;if(t.sources.length>1)overlap++;
      for(const s of t.sources)sources.get(s).actual++;
    }
    for(const s of sources.values())requireProject(s.declared===s.actual,'счётчик источника');
    const expected={unique:ids.size,overlap,local_synthetic:localCount,yandex_candidates:ids.size-localCount,unverified:ids.size};
    requireProject(fields(value.counts,Object.keys(expected))&&Object.entries(expected).every(([k,n])=>value.counts[k]===n),'счётчик индекса');
    return {version:value.version,ids,count:ids.size,localCount};
  }
  const metadataText=v=>typeof v==='string'&&v.length>0&&v.length<=320&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
  function evidenceUrl(value){
    try{
      if(typeof value!=='string'||value.length>2048||/[^\x21-\x7e]|\\/.test(value)||/[?#]/.test(value))return false;
      const authority=/^https:\/\/([^/]+)/i.exec(value)?.[1];
      if(!authority||/[:@]/.test(authority))return false;
      const u=new URL(value);
      const hostname=u.hostname.replace(/\.$/,'');
      return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}$/.test(hostname)&&! /\.(?:local|internal|localhost|test|invalid)$/.test(hostname);
    }catch{return false}
  }
  function verifiedDate(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v!==v.trim()||v.startsWith('0000'))return false;
    const d=new Date(v+'T00:00:00.000Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v&&v<=new Date().toISOString().slice(0,10);
  }
  function projectCatalog(value){
    requireProject(fields(value,['schemaVersion','version','count','tracks'])&&value.schemaVersion===1&&version(value.version)&&count(value.count)&&Array.isArray(value.tracks)&&value.tracks.length===value.count,'формат каталога');
    const out=new Map();
    for(const t of value.tracks){
      requireProject(fields(t,['id','title','artists','durationMs','status','url','provenance'])&&numericId(t.id)&&!out.has(t.id)&&t.status==='verified','непроверенный или повторный ID');
      requireProject(metadataText(t.title)&&metadataText(t.artists)&&Number.isSafeInteger(t.durationMs)&&t.durationMs>0&&t.durationMs<=86400000,'метаданные');
      requireProject(projectUrl(t.url,PROJECT_AUDIO)&&(t.url===PROJECT_BASE+'tracks/'+t.id||t.url===PROJECT_BASE+'tracks/'+t.id+'.mp3'),'источник аудио');
      const p=t.provenance;
      requireProject(fields(p,['basis','evidenceUrl','verifiedAt'])&&PROJECT_RIGHTS.has(p.basis)&&evidenceUrl(p.evidenceUrl)&&verifiedDate(p.verifiedAt),'подтверждение прав');
      out.set(t.id,record(t.id,t.url,t));
    }
    return out;
  }
  function supplementalCatalog(list){
    const map=new Map();
    if(!Array.isArray(list))return map;
    for(const entry of list.slice(0,30000)){
      const key=String(entry?.id??'');
      if(!/^\d{1,20}$/.test(key)||typeof entry?.repo!=='string'||!/^[-A-Za-z0-9_]+\/[-A-Za-z0-9_]+$/.test(entry.repo))continue;
      const url='https://raw.githubusercontent.com/'+entry.repo+'/refs/heads/main/tracks/'+key;
      if(!EXTRA_AUDIO.test(new URL(url).pathname)||!audioUrl(url)||map.has(key))continue;
      map.set(key,record(key,allowedUrl(url),entry));
    }
    return map;
  }
  function v2Catalog(value){
    const map=new Map();
    if(!Array.isArray(value?.sources))return map;
    for(const src of value.sources.slice(0,200)){
      if(!src||!Array.isArray(src.tracksStorages))continue;
      const meta=src.tracks&&typeof src.tracks==='object'?src.tracks:{};
      function add(rawId,rawTarget,store,ms){
        const k=id(rawId),target=id(rawTarget);if(!k||!target||map.size>=30000&&!map.has(k))return;
        if(typeof store.urlTemplate!=='string'||(store.urlTemplate.match(/%%/g)||[]).length!==1)return;
        let url=store.urlTemplate.replace('%%',target);if(!/^https:\/\//.test(url))url='https://'+url;
        if(!legacyAudioUrl(url))return;
        const old=map.get(k), own=record(k,allowedUrl(url),meta[k]||{},ms);
        map.set(k,{...own,title:own.title||old?.title||'',artists:own.artists||old?.artists||'',durationMs:own.durationMs||old?.durationMs||0});
      }
      for(const store of src.tracksStorages.slice(0,512)){
        if(!store||typeof store!=='object')continue;
        if(Array.isArray(store.trackIds))for(const item of store.trackIds){const key=typeof item==='object'&&item?item.id:item;add(key,key,store,item?.durationMs)}
        if(store.tracks&&typeof store.tracks==='object'&&!Array.isArray(store.tracks))for(const [k,v] of Object.entries(store.tracks)){const target=typeof v==='object'&&v?v.id:v;add(k,target,store,v?.durationMs)}
      }
    }
    return map;
  }
  // Display metadata from a v2 list (FckCensor format, MIT): original titles, covers and the
  // places of tracks cut out of albums and artist pages. Only Yandex's own image CDN is kept,
  // so applying it never makes the page load images from third-party hosts.
  const COVER=/^avatars\.yandex\.net\/get-music-content\/[0-9]{1,12}\/[A-Za-z0-9._-]{1,120}\/%%$/;
  function metaArtists(v){
    if(!Array.isArray(v))return undefined;
    const out=v.slice(0,20).map(a=>({id:id(a?.id),name:cleanText(a?.name)})).filter(a=>a.id&&a.name);
    return out.length?out:undefined;
  }
  function v2Meta(value){
    const tracks={},albums={},artistsInsertions={};let nTracks=0,nAlbums=0,nIns=0;
    if(!Array.isArray(value?.sources))return {tracks,albums,artistsInsertions};
    const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    for(const src of value.sources.slice(0,200)){
      if(!plain(src))continue;
      if(plain(src.tracks))for(const [k,v] of Object.entries(src.tracks)){
        const key=id(k);if(!key||synthetic(key)||!plain(v)||nTracks>=30000)continue;
        const t={},title=cleanText(v.title),a=metaArtists(v.artists),d=duration(v.durationMs);
        if(title)t.title=title;if(a)t.artists=a;if(d)t.durationMs=d;
        if(typeof v.coverUri==='string'&&COVER.test(v.coverUri))t.coverUri=v.coverUri;
        if(!Object.keys(t).length)continue;
        if(!tracks[key])nTracks++;tracks[key]={...tracks[key],...t};
      }
      if(plain(src.albums))for(const [k,v] of Object.entries(src.albums)){
        const key=id(k);if(!key||!plain(v)||nAlbums>=2000)continue;
        const al={},title=cleanText(v.title),a=metaArtists(v.artists);
        if(title)al.title=title;if(a)al.artists=a;
        if(typeof v.coverUri==='string'&&COVER.test(v.coverUri))al.coverUri=v.coverUri;
        if(Array.isArray(v.volumes)){
          let n=0;const vols=v.volumes.slice(0,20).map(vol=>Array.isArray(vol)?vol.map(x=>id(plain(x)?x.id:x)).filter(x=>x&&!synthetic(x)&&n++<500):[]);
          if(vols.some(x=>x.length))al.volumes=vols;
        }
        if(!Object.keys(al).length)continue;
        if(!albums[key])nAlbums++;albums[key]={...albums[key],...al};
      }
      if(plain(src.artistsInsertions))for(const [k,v] of Object.entries(src.artistsInsertions)){
        const key=id(k);if(!key||!plain(v)||!Array.isArray(v.tracks)||nIns>=2000)continue;
        const list=v.tracks.slice(0,200).map(x=>({releaseId:id(x?.releaseId),index:Number.isSafeInteger(x?.index)&&Math.abs(x.index)<=1000?x.index:-1})).filter(x=>x.releaseId&&!synthetic(x.releaseId));
        if(!list.length)continue;nIns++;
        const seen=new Set((artistsInsertions[key]?.tracks||[]).map(x=>x.releaseId));
        artistsInsertions[key]={tracks:[...(artistsInsertions[key]?.tracks||[]),...list.filter(x=>!seen.has(x.releaseId)&&seen.add(x.releaseId))]};
      }
    }
    return {tracks,albums,artistsInsertions};
  }
  // Adds the third source's display metadata to FkCensorData's: titles and covers it lacks, and its
  // tracks put back into albums at their places (FkCensorData's own album lists stay as they are).
  function mergeMeta(base,extra){
    if(!extra)return base;if(!base)return extra;
    const tracks={...extra.tracks,...base.tracks},albums={...base.albums},artistsInsertions={...base.artistsInsertions};
    for(const [k,al] of Object.entries(extra.albums||{})){
      const own=albums[k];
      if(!own?.volumes||!al.volumes){albums[k]={...al,...own};continue}
      const vols=own.volumes.map(v=>v.slice()),have=new Set(vols.flat());
      al.volumes.forEach((v,vi)=>v.forEach((x,i)=>{
        if(have.has(x))return;
        const target=vols[Math.min(vi,vols.length-1)],prev=v.slice(0,i).reverse().find(y=>target.includes(y));
        target.splice(prev?target.indexOf(prev)+1:0,0,x);have.add(x);
      }));
      albums[k]={...al,...own,volumes:vols};
    }
    for(const [k,ins] of Object.entries(extra.artistsInsertions||{}))if(!artistsInsertions[k])artistsInsertions[k]=ins;
    return {tracks,albums,artistsInsertions};
  }
  // Third source's display data, asked from Yandex on the listener's side (Yandex answers foreign
  // servers with 451, so the Data repo lists only IDs). Unauthenticated GETs to a fixed set of paths.
  const YANDEX='https://api.music.yandex.net/';
  const YANDEX_PATH=/^(?:tracks\?track-ids=[0-9]{1,20}(?:,[0-9]{1,20}){0,99}|albums\/[0-9]{1,20}\/with-tracks)$/;
  function yandexUrl(value){return typeof value==='string'&&value.startsWith(YANDEX)&&YANDEX_PATH.test(value.slice(YANDEX.length))}
  // Yandex moved covers to music-avatars.music.yandex.net; avatars.yandex.net serves the same paths.
  const ymCover=uri=>{const u=typeof uri==='string'?uri.replace(/^music-avatars\.music\.yandex\.net\//,'avatars.yandex.net/'):'';return COVER.test(u)?u:undefined};
  const ymArtists=list=>(Array.isArray(list)?list:[]).filter(a=>id(a?.id)&&a?.name).map(a=>({id:id(a.id),name:a.name}));
  // get(url) resolves to Yandex's parsed JSON body; any failure of one request only drops what it was for.
  async function yandexMeta(ids,get){
    ids=[...new Set(ids.map(id).filter(Boolean))].slice(0,500);
    const ask=async path=>{const url=YANDEX+path;if(!yandexUrl(url))return null;try{return (await get(url))?.result??null}catch{return null}};
    // A batch fails as a whole when one ID is unknown, so fall back to one request per ID.
    const byId=new Map();
    for(let i=0;i<ids.length;i+=100){
      const part=ids.slice(i,i+100),list=await ask('tracks?track-ids='+part.join(','));
      if(Array.isArray(list))list.forEach(t=>id(t?.id)&&byId.set(id(t.id),t));
      else for(const k of part){const [t]=(await ask('tracks?track-ids='+k))||[];if(t)byId.set(k,t)}
    }
    const tracks={},albums={},full=new Map();
    const album=async k=>{if(!full.has(k))full.set(k,await ask(`albums/${k}/with-tracks`));return full.get(k)};
    for(const k of ids.slice().sort((a,b)=>BigInt(a)<BigInt(b)?-1:1)){
      const t=byId.get(k);if(!t?.title)continue;
      tracks[k]={title:t.version?`${t.title} (${t.version})`:t.title,artists:ymArtists(t.artists),durationMs:t.durationMs,coverUri:ymCover(t.coverUri)};
      // A track hidden in Yandex has often lost its album; its neighbours by ID come from the same upload.
      let albumId=id(t.albums?.[0]?.id);
      const mine=new Set(ymArtists(t.artists).map(a=>a.id));
      for(let d=1;!albumId&&d<=4;d++)for(const n of [BigInt(k)-BigInt(d),BigInt(k)+BigInt(d)]){
        const [x]=(await ask('tracks?track-ids='+n))||[];
        if(x&&ymArtists(x.artists).some(a=>mine.has(a.id))&&id(x.albums?.[0]?.id)){albumId=id(x.albums[0].id);break}
      }
      const al=albumId&&await album(albumId);if(!Array.isArray(al?.volumes))continue;
      if(!albums[albumId])albums[albumId]={title:al.title,artists:ymArtists(al.artists),coverUri:ymCover(al.coverUri),volumes:al.volumes.map(v=>(Array.isArray(v)?v:[]).map(x=>id(x?.id)).filter(Boolean))};
      const vols=albums[albumId].volumes;
      // Put it back by ID order: Yandex numbers an album's tracks in release order.
      if(!vols.flat().includes(k)){
        let vi=0,at=-1;
        for(const [i,v] of vols.entries()){const j=v.findIndex(x=>BigInt(x)>BigInt(k));if(j>=0){vi=i;at=j;break}vi=i;at=v.length}
        if(vols.length)vols[vi].splice(at,0,k);
      }
      tracks[k].coverUri||=albums[albumId].coverUri;
    }
    for(const al of Object.values(albums))al.volumes=al.volumes.map(v=>v.map(x=>({id:x})));
    return v2Meta({sources:[{tracks,albums}]});
  }
  function decodedText(v){return cleanText(v.replace(/\\([\\[\]()*_|`])/g,'$1').replace(/&(?:amp|lt|gt|quot|apos|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"})[x]))}
  function markdownNames(body){
    const map=new Map();if(typeof body!=='string')return map;
    for(const line of body.split('\n')){
      if(!line.startsWith('|'))continue;
      const track=/\[([^\n]*?)\]\(https:\/\/music\.yandex\.ru\/track\/(\d{1,20})\)/.exec(line);
      if(!track)continue;
      // Track link is confined to its own table cell; image markdown is not a title.
      const title=decodedText(track[1].split('|').at(-1).trim());
      const performers=[...line.slice(track.index+track[0].length).matchAll(/\[([^\n]*?)\]\(https:\/\/music\.yandex\.ru\/artist\/\d{1,20}\)/g)].map(x=>decodedText(x[1]));
      if(title)map.set(track[2],{title,artists:artists(performers)});
    }
    for(const row of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
      const track=/<a\s+href="https:\/\/music\.yandex\.ru\/track\/(\d{1,20})"[^>]*>([^<]+)<\/a>/i.exec(row[1]);if(!track)continue;
      const performers=[...row[1].matchAll(/<a\s+href="https:\/\/music\.yandex\.ru\/artist\/\d{1,20}"[^>]*>([^<]+)<\/a>/gi)].map(x=>decodedText(x[1]));
      const title=decodedText(track[2]);if(title&&!map.has(track[1]))map.set(track[1],{title,artists:artists(performers)});
    }
    return map;
  }
  function mergeCatalog(legacy,v2,names=new Map(),extras=new Map()){
    const out=new Map();
    for(const [key,value] of legacy){const data=typeof value==='string'?{url:value}:value;if(!audioUrl(data?.url))continue;out.set(key,record(key,allowedUrl(data.url),data))}
    for(const [key,value] of v2){if(!audioUrl(value?.url))continue;const prev=out.get(key)||{};out.set(key,record(key,allowedUrl(value.url),{title:value.title||prev.title,artists:value.artists||prev.artists,durationMs:value.durationMs||prev.durationMs}))}
    for(const [key,value] of extras){if(!out.has(key)&&audioUrl(value?.url))out.set(key,record(key,allowedUrl(value.url),value))}
    for(const [key,value] of out){const n=names.get(key)||extras.get(key);if(n)out.set(key,{...value,title:value.title||cleanText(n.title),artists:value.artists||artists(n.artists)})}
    return out;
  }
  function searchNorm(v){return String(v??'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,320)}
  function searchIndex(records,query){
    const q=searchNorm(query), terms=q.split(' ').filter(Boolean);
    return records.map(r=>{
      if(!q)return r.synthetic&&r.title?{r,score:1}:null;
      if(r.id===q)return {r,score:10000};
      const title=searchNorm(r.title),artist=searchNorm(r.artists),full=title+' '+artist;
      if(!terms.every(t=>full.includes(t)))return null;
      const score=(title===q?1000:title.startsWith(q)?300:title.includes(q)?100:0)+(artist===q?180:artist.includes(q)?70:0)+terms.reduce((s,t)=>s+(title.includes(t)?10:0),0)+(r.synthetic?4:0);
      return r.title?{r,score}:null;
    }).filter(Boolean).sort((a,b)=>b.score-a.score||a.r.title.localeCompare(b.r.title,'ru')||a.r.id.localeCompare(b.r.id)).map(x=>x.r);
  }
  function audioType(b){if(!b||b.length<3)return '';return (b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224&&(b[1]&6)!==0)?'audio/mpeg':''}
  function infoField(o){return o&&typeof o==='object'&&!o.error?['fileInfo','downloadInfo'].find(k=>o[k]&&typeof o[k]==='object'):undefined}
  function batchField(o){return o&&typeof o==='object'&&!o.error?['fileInfos','downloadInfos'].find(k=>Array.isArray(o[k])):undefined}
  function isPlayable(o,key){return !!(o&&typeof o==='object'&&!o.error&&(!o.trackId||id(o.trackId)===id(key))&&(typeof o.url==='string'&&o.url||Array.isArray(o.urls)&&o.urls.some(u=>typeof u==='string'&&u)))}
  function replacement(old,key,url){return {trackId:old.trackId??String(key),realId:old.realId??String(key),codec:'mp3',bitrate:320,transport:'raw',quality:old.quality||'hq',gain:false,urls:[url],url}}
  function replaceSingle(o,key,url){const k=infoField(o);return k&&id(key)&&typeof url==='string'&&url.startsWith('blob:')&&isPlayable(o[k],key)?{...o,[k]:replacement(o[k],key,url)}:o}
  // «Скачать» in the desktop app stores only encrypted files («encraw» + an AES-CTR key) and
  // refuses anything else. Same audio, encrypted by the page itself with a key it made.
  function encryptedReplacement(old,key,url,hexKey){return {...replacement(old&&typeof old==='object'?old:{},key,url),transport:'encraw',key:hexKey}}
  function replaceForDownload(o,key,url,hexKey){
    if(!id(key)||typeof url!=='string'||!url.startsWith('blob:')||typeof hexKey!=='string'||!/^[0-9a-f]{32}$/.test(hexKey))return o;
    const k=infoField(o)||'downloadInfo',base=o&&typeof o==='object'&&!o.error?o:{};
    return {...base,[k]:encryptedReplacement(base[k],key,url,hexKey)}
  }
  function replaceBatch(o,map){const k=batchField(o);if(!k)return o;let changed=false;const result=o[k].map(entry=>{const key=id(entry?.trackId),url=map.get(key);if(!url||!String(url).startsWith('blob:')||!isPlayable(entry,key))return entry;changed=true;return replacement(entry,key,url)});return changed?{...o,[k]:result}:o}
  return Object.freeze({id,synthetic,allowedUrl,audioUrl,catalog,projectIndex,projectCatalog,supplementalCatalog,v2Catalog,v2Meta,markdownNames,mergeMeta,yandexUrl,yandexMeta,mergeCatalog,searchIndex,audioType,infoField,batchField,isPlayable,replaceSingle,replaceForDownload,replaceBatch});
});
