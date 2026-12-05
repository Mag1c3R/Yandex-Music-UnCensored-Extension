'use strict';
importScripts('core.js');
importScripts('supplemental.js');
importScripts('selfupdate.js');
importScripts('updater.js');
const C=FKBrowserCore;
const EXTRAS=C.supplementalCatalog(FKSupplementalCatalog);
const LEGACY='https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/';
const V2='https://raw.githubusercontent.com/fcensor-data/FkCensorData/refs/heads/main/';
const OWN='https://raw.githubusercontent.com/Mag1c3R/Yandex-Music-UnCensored-Data/refs/heads/main/';
// Third source (Yandex-Music-UnCensored-Tracks): listed by the Data repo's extra.json in the list_v2 format.
const MINE='https://raw.githubusercontent.com/Mag1c3R/Yandex-Music-UnCensored-Tracks/';
const mine=url=>typeof url==='string'&&url.startsWith(MINE);
// Our own source wins over FkCensorData for a track both have (keeping FkCensorData's title):
// a file put there is usually a fix for a broken one elsewhere.
function withExtra(v2,extra){
  const out=new Map([...v2].filter(([,r])=>!mine(r.url)));
  for(const [k,r] of extra){const old=out.get(k);out.set(k,old?{...old,url:r.url,durationMs:r.durationMs||old.durationMs}:r)}
  return out;
}
const CACHE_VERSION=5;
const TTL=6*60*60*1000, PARTIAL_TTL=5*60*1000, MAX_AUDIO=24*1024*1024, MAX_CATALOG=2*1024*1024;
const AUDIO_BUDGET=6500, OWN_FIRST_BUDGET=3000;
const SITE=/^https:\/\/music\.yandex\.(ru|com|kz|by|uz)\//;
let cache=null, task=null, attempted=0, inflight=new Map();
async function settings(){const v=await chrome.storage.local.get(['enabled']);return {enabled:v.enabled===true}}
async function bounded(url, limit, timeout, cacheMode='default') {
  const valid=C.allowedUrl(url);if(!valid)throw Error('Источник не разрешён');
  const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),timeout);
  try{
    const res=await fetch(valid,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:cacheMode});
    if(!res.ok||C.allowedUrl(res.url)!==valid||!res.body)throw Error('Источник недоступен');
    if(Number(res.headers.get('content-length'))>limit)throw Error('Файл слишком большой');
    const reader=res.body.getReader(), chunks=[];let total=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error('Файл слишком большой')}chunks.push(value)}}
    finally{reader.releaseLock()}
    const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return bytes;
  }finally{clearTimeout(timer)}
}
async function text(url){return new TextDecoder().decode(await bounded(url,MAX_CATALOG,8000,'no-cache'))}
// Keep verified project records isolated from legacy manifests, including stale cache data.
function externalRecords(map){
  const valid=C.mergeCatalog(map,new Map());
  return new Map([...valid].filter(([,r])=>!r.url.startsWith(OWN)));
}
async function source(url,parse,read){
  const raw=JSON.parse(await text(url)),entries=externalRecords(parse(raw));
  if(!entries.size)throw Error('Пустой или неверный список');
  if(read)read(raw);
  return entries;
}
async function names(url){const map=C.markdownNames(await text(url));if(!map.size)throw Error('Нет названий');return map}
async function projectSource(file,parse){
  const raw=JSON.parse(await text(OWN+file)),parsed=parse(raw);
  return {raw,parsed,updated:Date.now()};
}
function restoreProject(saved,parse){
  if(!saved||!Number.isFinite(saved.updated)||saved.updated<0)return null;
  try{return {raw:saved.raw,parsed:parse(saved.raw),updated:saved.updated}}catch{return null}
}
function storedProject(project){return project?{raw:project.raw,updated:project.updated}:null}
function objectMap(value){return new Map(value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value):[])}
function mergeOwn(fallback,ownCatalog){
  const entries=new Map(fallback);
  for(const [id,record] of ownCatalog?.parsed||[])entries.set(id,record);
  return entries;
}
function restoreCache(saved){
  if(!saved||!Number.isFinite(saved.updated))return null;
  const old=externalRecords(objectMap(saved.entries)),current=saved.version===CACHE_VERSION;
  const legacy=current&&saved.legacyEntries?externalRecords(objectMap(saved.legacyEntries)):
    new Map([...old].filter(([,r])=>r.url.startsWith('https://raw.githubusercontent.com/Hazzz895/')));
  const v2=current&&saved.v2Entries?externalRecords(objectMap(saved.v2Entries)):
    new Map([...old].filter(([,r])=>r.url.startsWith('https://raw.githubusercontent.com/fcensor-data/')));
  const fallback=C.mergeCatalog(legacy,v2,old,EXTRAS);
  const ownIndex=current?restoreProject(saved.ownIndex,C.projectIndex):null;
  const ownCatalog=current?restoreProject(saved.ownCatalog,C.projectCatalog):null;
  let ownState='unavailable';
  if(ownIndex||ownCatalog)ownState=['ready','partial','cached'].includes(saved.ownState)?saved.ownState:'cached';
  if(ownState==='ready'&&(!ownIndex||!ownCatalog))ownState='partial';
  const v2Meta=current&&saved.v2Meta&&typeof saved.v2Meta==='object'?C.v2Meta({sources:[saved.v2Meta]}):null;
  const extraMeta=current&&saved.extraMeta&&typeof saved.extraMeta==='object'&&Array.isArray(saved.extraIds)?C.v2Meta({sources:[saved.extraMeta]}):null;
  const extraIds=extraMeta?saved.extraIds.map(C.id).filter(Boolean).slice(0,500):[];
  return {legacy,v2,v2Meta,extraMeta,extraIds,fallback,entries:mergeOwn(fallback,ownCatalog),ownIndex,ownCatalog,ownState,
    updated:current&&ownState!=='unavailable'?saved.updated:0,error:saved.error||'',
    partial:!current||saved.partial===true||ownState!=='ready'};
}
async function saveCache(){
  try{
    await chrome.storage.local.set({catalog:{version:CACHE_VERSION,entries:Object.fromEntries(cache.fallback),
      legacyEntries:Object.fromEntries(cache.legacy),v2Entries:Object.fromEntries(cache.v2),v2Meta:cache.v2Meta||null,extraMeta:cache.extraMeta||null,extraIds:cache.extraIds||[],
      ownIndex:storedProject(cache.ownIndex),ownCatalog:storedProject(cache.ownCatalog),ownState:cache.ownState,
      updated:cache.updated,error:cache.error,partial:cache.partial}});
  }catch{}
}
// Titles, covers and album places of the third source's tracks. Yandex refuses its API to this
// worker's origin (403) and to GitHub's servers (451), so a music.yandex.* tab of ours asks for them.
let yandexTab=null;
async function yandexGet(url){
  if(yandexTab==null||!C.yandexUrl(url))throw new Error('no-tab');
  const r=await chrome.tabs.sendMessage(yandexTab,{type:'ymuc-yandex',url});
  if(!r?.ok)throw new Error(r?.error||'yandex');return r.body;
}
async function extraMetaFor(extra,extraRaw){
  const ids=[...extra.keys()].sort(),same=cache?.extraMeta&&JSON.stringify(cache.extraIds||[])===JSON.stringify(ids);
  // extra.json normally carries the data already (the Data repo reads Yandex through its proxy);
  // Yandex is asked only for the tracks it lacks, and only when the ID list changed.
  const listed=extraRaw?C.v2Meta(extraRaw):null,missing=ids.filter(k=>!listed?.tracks?.[k]?.title);
  let meta=same?cache.extraMeta:null,complete=true;
  if(!same){
    const fetched=missing.length&&yandexTab!=null?await C.yandexMeta(missing,yandexGet).catch(()=>null):null;
    if(missing.length&&!Object.keys(fetched?.tracks||{}).length){complete=false;meta=listed&&Object.keys(listed.tracks).length?listed:null}
    else meta=C.mergeMeta(listed,fetched);
  }
  if(meta)for(const [k,r] of extra)if(meta.tracks[k]&&!meta.tracks[k].durationMs&&r.durationMs)meta.tracks[k]={...meta.tracks[k],durationMs:r.durationMs};
  return {meta:meta||(cache?.extraMeta??null),ids:meta&&complete?ids:cache?.extraIds||[]};
}
async function load(force=false){
  if(task)return task;
  task=(async()=>{
    if(!cache)cache=restoreCache((await chrome.storage.local.get('catalog')).catalog);
    if(!force&&cache&&cache.v2Meta&&Date.now()-cache.updated<(cache.partial?PARTIAL_TTL:TTL))return cache;
    if(!force&&Date.now()-attempted<60_000)return cache||{entries:new Map(EXTRAS),fallback:new Map(EXTRAS),updated:0,error:'Повторная попытка через минуту',ownState:'unavailable'};
    attempted=Date.now();
    let freshMeta=null,extraRaw=null;
    // Optional: without it (an older Data repo, no network, no own tracks yet) the other sources work as before.
    const extraTask=source(OWN+'extra.json',C.v2Catalog,raw=>{extraRaw=raw}).catch(()=>null);
    const [old,extended,oldNames,newNames,ownIndexResult,ownCatalogResult]=await Promise.allSettled([
      source(LEGACY+'list.json',C.catalog),
      source(V2+'list_v2.json',C.v2Catalog,raw=>{freshMeta=C.v2Meta(raw)}),
      names(LEGACY+'README.md'),
      names(V2+'README.md'),
      projectSource('index.json',C.projectIndex),
      projectSource('catalog.json',C.projectCatalog)
    ]);
    // Keep independently cached external sources available when a refresh fails.
    // A successful own empty catalog intentionally replaces the previously approved entries.
    const legacy=old.status==='fulfilled'?old.value:cache?.legacy||new Map();
    const v2base=extended.status==='fulfilled'?extended.value:cache?.v2||new Map();
    const extra=await extraTask,{meta:extraMeta,ids:extraIds}=extra?await extraMetaFor(extra,extraRaw):{meta:cache?.extraMeta||null,ids:cache?.extraIds||[]};
    const v2=withExtra(v2base,extra||new Map([...(cache?.v2||[])].filter(([,r])=>mine(r.url))));
    const ownIndex=ownIndexResult.status==='fulfilled'?ownIndexResult.value:cache?.ownIndex||null;
    const ownCatalog=ownCatalogResult.status==='fulfilled'?ownCatalogResult.value:cache?.ownCatalog||null;
    const ownSuccess=Number(ownIndexResult.status==='fulfilled')+Number(ownCatalogResult.status==='fulfilled');
    const ownState=ownSuccess===2?'ready':ownSuccess===1?'partial':ownIndex||ownCatalog?'cached':'unavailable';
    const allNames=new Map();
    for(const [id,r] of cache?.fallback||[])if(r.title)allNames.set(id,{title:r.title,artists:r.artists});
    if(oldNames.status==='fulfilled')for(const [id,r] of oldNames.value)allNames.set(id,r);
    if(newNames.status==='fulfilled')for(const [id,r] of newNames.value)allNames.set(id,r);
    const fallback=C.mergeCatalog(legacy,v2,allNames,EXTRAS),entries=mergeOwn(fallback,ownCatalog);
    const partial=[old,extended,oldNames,newNames,ownIndexResult,ownCatalogResult].some(x=>x.status==='rejected');
    const refreshed=[old,extended,ownCatalogResult].some(x=>x.status==='fulfilled');
    const error=ownState==='unavailable'?'Собственная база недоступна; используются резервные источники':
      ownState==='cached'?'Собственная база недоступна; используются сохранённые данные':
      ownState==='partial'?'Собственная база обновлена частично; доступные записи сохранены':
      partial?'Некоторые источники недоступны; база загружена частично':'';
    cache={legacy,v2,v2Meta:C.mergeMeta(freshMeta||cache?.v2Meta||null,extraMeta),extraMeta,extraIds,fallback,entries,ownIndex,ownCatalog,ownState,updated:refreshed?Date.now():cache?.updated||0,error,partial};
    await saveCache();
    return cache;
  })().finally(()=>task=null);return task;
}
function encode(data){let str='';for(let i=0;i<data.length;i+=0x8000)str+=String.fromCharCode(...data.subarray(i,i+0x8000));return btoa(str)}
async function audio(key){
  if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
  const cat=await load();const url=cat.entries.get(key)?.url;if(!url||!C.audioUrl(url))return {ok:false,error:'Нет в базе'};
  if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
  if(inflight.has(key))return inflight.get(key);
  if(inflight.size>=2)return {ok:false,error:'Источник занят'};
  const work=(async()=>{
    let failure;
    // Own approved audio takes priority; use an existing source if the own file cannot be loaded.
    const fallback=cat.fallback?.get(key)?.url;
    const candidates=[...new Set([url,fallback])].filter(candidate=>candidate&&C.audioUrl(candidate));
    const deadline=Date.now()+AUDIO_BUDGET;
    for(const [i,candidate] of candidates.entries()){
      try{
        if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
        const remaining=Math.min(AUDIO_BUDGET,deadline-Date.now());
        if(remaining<=0)throw Error('Время ожидания источника истекло');
        const timeout=i===0&&candidates.length>1?Math.min(OWN_FIRST_BUDGET,remaining):remaining;
        const b=await bounded(candidate,MAX_AUDIO,timeout);if(!C.audioType(b)||b.length<128)throw Error('Не MP3');
        if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
        return {ok:true,base64:encode(b),mime:'audio/mpeg'};
      }catch(e){failure=e}
    }
    return {ok:false,error:String(failure?.message||failure||'Нет в базе')};
  })().finally(()=>inflight.delete(key));inflight.set(key,work);return work;
}
// What the page needs to show restored tracks as Yandex's own: v2 display metadata plus
// the known original titles of playable tracks (used only where Yandex masked a title).
function pageMeta(cat,records){
  const names={},durations={};for(const r of records)if(!r.synthetic){if(r.title)names[r.id]=r.title;if(r.durationMs)durations[r.id]=r.durationMs}
  const m=cat?.v2Meta||{};
  return {tracks:m.tracks||{},albums:m.albums||{},artistsInsertions:m.artistsInsertions||{},names,durations};
}
async function summary(force=false){
  let cfg=await settings();const cat=cfg.enabled?await load(force):cache;cfg=await settings();
  const records=cat?[...cat.entries.values()]:[];
  const syntheticIds=records.filter(r=>r.synthetic).map(r=>r.id);
  const index=cat?.ownIndex?.parsed,approved=cat?.ownCatalog?.parsed;
  const ownMatchedCount=index?records.reduce((n,r)=>n+Number(index.ids.has(r.id)),0):0;
  return {ok:true,enabled:cfg.enabled,count:records.length,named:records.filter(r=>r.title).length,restored:syntheticIds.length,updated:cat?.updated||0,error:cat?.error||'',ids:cfg.enabled?records.map(r=>r.id):[],syntheticIds:cfg.enabled?syntheticIds:[],meta:cfg.enabled?pageMeta(cat,records):null,
    ownIndexCount:index?.count||0,ownAudioCount:approved?.size||0,ownMatchedCount,
    ownVersion:index?.version||cat?.ownCatalog?.raw?.version||'',ownUpdated:cat?.ownIndex?.updated||0,ownState:cat?.ownState||'unavailable'};
}
async function search(query){
  if(typeof query!=='string'||query.length>320)return {ok:false,results:[],total:0,error:'Некорректный запрос'};
  if(!(await settings()).enabled)return {ok:true,enabled:false,results:[],total:0};
  const cat=await load();if(!(await settings()).enabled)return {ok:true,enabled:false,results:[],total:0};
  const matches=C.searchIndex([...cat.entries.values()],query);
  return {ok:true,enabled:true,total:matches.length,results:matches.slice(0,40).map(({id,title,artists,synthetic,durationMs})=>({id,title,artists,synthetic,durationMs}))};
}
async function route(msg,sender){
  const site=!!sender?.tab&&SITE.test(sender?.url||'');
  if(site)yandexTab=sender.tab.id;
  const own=sender?.url?.startsWith(chrome.runtime.getURL(''));
  if(!msg||typeof msg.type!=='string')return {ok:false};
  if(msg.type==='catalog'&&site)return summary();
  if(msg.type==='audio'&&site){const key=C.id(msg.id);return key?audio(key):{ok:false,error:'Некорректный ID'}}
  if(msg.type==='search'&&(site||own))return search(msg.query);
  if(own&&msg.type==='status')return summary();
  if(own&&msg.type==='refresh')return summary(true);
  if(own&&msg.type==='updateStatus')return YMUCUpdater.status();
  if(own&&msg.type==='updateCheck')return YMUCUpdater.check();
  if(own&&msg.type==='updateInstall')return YMUCUpdater.installLatest(false);
  if(own&&msg.type==='toggle'){await chrome.storage.local.set({enabled:msg.enabled===true});return summary()}
  return {ok:false,error:'Недопустимый запрос'};
}
chrome.runtime.onMessage.addListener((msg,sender,send)=>{route(msg,sender).then(send,e=>send({ok:false,error:String(e.message||e)}));return true});
